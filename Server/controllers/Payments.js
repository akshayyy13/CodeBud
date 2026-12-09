const crypto = require("crypto");
const mongoose = require("mongoose");
const { instance } = require("../config/razorpay");
const Course = require("../models/Course");
const User = require("../models/User");
const CourseProgress = require("../models/CourseProgress");
const PaymentOrder = require("../models/PaymentOrder");
const mailSender = require("../utils/mailSender");
const { courseEnrollmentEmail } = require("../mail/templates/courseEnrollmentEmail");
const { paymentSuccessEmail } = require("../mail/templates/paymentSuccessEmail");

const CURRENCY = "INR";
const verificationSuccess = {
  success: true,
  message: "Payment verified & student enrolled",
};

exports.capturePayment = async (req, res) => {
  try {
    const { courses } = req.body;
    const studentId = req.user.id;

    if (
      !Array.isArray(courses) ||
      courses.length === 0 ||
      !courses.every((id) => typeof id === "string" && mongoose.isObjectIdOrHexString(id))
    ) {
      return res.status(400).json({ success: false, message: "Please provide valid course IDs" });
    }

    const courseIds = [...new Set(courses.map((id) => id.toLowerCase()))];
    const selectedCourses = await Course.find({
      _id: { $in: courseIds },
      status: "Published",
    });
    if (selectedCourses.length !== courseIds.length) {
      return res.status(404).json({ success: false, message: "Course not found" });
    }

    let amount = 0;
    for (const course of selectedCourses) {
      if (course.studentsEnrolled.some((id) => id.equals(studentId))) {
        return res.status(400).json({ success: false, message: "Already enrolled in this course" });
      }

      const priceInPaise = Math.round(course.price * 100);
      if (!Number.isFinite(course.price) || !Number.isSafeInteger(priceInPaise) || course.price < 0) {
        return res.status(400).json({ success: false, message: "Invalid course price" });
      }
      amount += priceInPaise;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: "Invalid order amount" });
    }

    await PaymentOrder.init();
    const order = await instance.orders.create({
      amount,
      currency: CURRENCY,
      receipt: `receipt_${crypto.randomUUID()}`.replaceAll("-", ""),
    });
    await PaymentOrder.create({
      orderId: order.id,
      studentId,
      courseIds,
      amount,
      currency: CURRENCY,
    });

    return res.status(200).json({
      success: true,
      message: order,
      key: process.env.RAZORPAY_KEY,
    });
  } catch (error) {
    console.error("CAPTURE PAYMENT ERROR:", error.message);
    return res.status(500).json({ success: false, message: "Could not initiate payment" });
  }
};

exports.verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = req.body;

    if (
      typeof orderId !== "string" ||
      !/^order_[a-zA-Z0-9]+$/.test(orderId) ||
      typeof paymentId !== "string" ||
      !/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
      typeof signature !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(signature)
    ) {
      return res.status(400).json({ success: false, message: "Invalid payment details" });
    }

    const order = await PaymentOrder.findOne({ orderId, studentId: req.user.id });
    if (!order) {
      return res.status(404).json({ success: false, message: "Payment order not found" });
    }

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET)
      .update(`${order.orderId}|${paymentId}`)
      .digest();

    if (!crypto.timingSafeEqual(expectedSignature, Buffer.from(signature, "hex"))) {
      return res.status(400).json({ success: false, message: "Invalid signature" });
    }

    if (order.status === "completed") {
      return respondToCompletedOrder(res, order.paymentId === paymentId);
    }

    const payment = await instance.payments.fetch(paymentId);
    if (
      payment.id !== paymentId ||
      payment.order_id !== order.orderId ||
      payment.amount !== order.amount ||
      payment.currency !== order.currency
    ) {
      return res.status(400).json({ success: false, message: "Payment does not match the order" });
    }

    if (payment.status === "authorized" || payment.status === "created") {
      return res.status(409).json({
        success: false,
        code: "PAYMENT_CAPTURE_PENDING",
        message: "Payment capture is pending",
      });
    }
    if (payment.status !== "captured" || payment.amount_refunded > 0) {
      return res.status(400).json({ success: false, message: "Payment must be captured and unrefunded" });
    }

    const result = await mongoose.connection.transaction((session) =>
      finalizeOrder(order._id, paymentId, session)
    );
    if (result.alreadyCompleted) {
      return respondToCompletedOrder(res, result.matches);
    }

    await sendConfirmationEmails(order, paymentId, result);
    return res.status(200).json(verificationSuccess);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.paymentId) {
      return res.status(409).json({ success: false, message: "Payment has already been used" });
    }
    console.error("VERIFY PAYMENT ERROR:", error.message);
    return res.status(500).json({ success: false, message: "Payment verification failed" });
  }
};

function respondToCompletedOrder(res, matches) {
  if (matches) {
    return res.status(200).json(verificationSuccess);
  }
  return res.status(409).json({ success: false, message: "Order already has a verified payment" });
}

async function finalizeOrder(orderId, paymentId, session) {
  const order = await PaymentOrder.findById(orderId).session(session);
  if (order.status === "completed") {
    return { alreadyCompleted: true, matches: order.paymentId === paymentId };
  }

  order.paymentId = paymentId;
  order.status = "completed";
  await order.save({ session });

  const student = await User.findById(order.studentId).session(session);
  if (!student) {
    throw new Error("Student not found");
  }

  const courseNames = [];
  for (const courseId of order.courseIds) {
    const course = await Course.findByIdAndUpdate(
      courseId,
      { $addToSet: { studentsEnrolled: student._id } },
      { session }
    );
    if (!course) {
      throw new Error("Course not found");
    }

    let progress = await CourseProgress.findOne({ courseID: courseId, userId: student._id })
      .session(session);
    if (!progress) {
      [progress] = await CourseProgress.create(
        [{ courseID: courseId, userId: student._id, completedVideos: [] }],
        { session }
      );
    }

    if (!course.studentsEnrolled.some((id) => id.equals(student._id))) {
      courseNames.push(course.courseName);
    }
    student.courses.addToSet(courseId);
    student.courseProgress.addToSet(progress._id);
  }

  await student.save({ session, validateBeforeSave: false });
  return { student, courseNames };
}

async function sendConfirmationEmails(order, paymentId, { student, courseNames }) {
  const emails = [
    () => mailSender(
      student.email,
      "Payment Received",
      paymentSuccessEmail(student.firstName, order.amount / 100, order.orderId, paymentId)
    ),
    ...courseNames.map((name) => () => mailSender(
      student.email,
      `Successfully Enrolled into ${name}`,
      courseEnrollmentEmail(name, student.firstName)
    )),
  ];

  const results = await Promise.allSettled(emails.map(async (send) => send()));
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("PAYMENT CONFIRMATION EMAIL ERROR:", result.reason?.message);
    }
  }
}
