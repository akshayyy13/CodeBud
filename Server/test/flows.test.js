const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, before, mock, test } = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");

Object.assign(process.env, {
  JWT_SECRET: "integration-test-only",
  RAZORPAY_KEY: "rzp_test_integration",
  RAZORPAY_SECRET: "integration-test-only",
  BREVO_API_KEY: "integration-test-only",
  CLIENT_URL: "http://localhost:3000",
});

const authRoutes = require("../routes/User");
const courseRoutes = require("../routes/Course");
const paymentRoutes = require("../routes/Payments");
const profileRoutes = require("../routes/Profile");
const { instance } = require("../config/razorpay");
const Category = require("../models/Category");
const Course = require("../models/Course");
const CourseProgress = require("../models/CourseProgress");
const OTP = require("../models/OTP");
const PaymentOrder = require("../models/PaymentOrder");
const RatingAndReview = require("../models/RatingAndReview");
const SubSection = require("../models/SubSection");
const Section = require("../models/Section");
const User = require("../models/User");

const emailMessages = [];
const payments = new Map();
let orderSequence = 0;
let server;
let origin;

const localFetch = global.fetch;
mock.method(global, "fetch", (url, options) => {
  assert.equal(url, "https://api.brevo.com/v3/smtp/email", "Unexpected provider request");
  emailMessages.push(JSON.parse(options.body));
  return new Response(null, { status: 201 });
});

mock.method(instance.orders, "create", async (order) => ({
  ...order,
  id: `order_Test${++orderSequence}`,
}));

mock.method(instance.payments, "fetch", async (id) => {
  assert.ok(payments.has(id), "Test payment was not configured");
  return payments.get(id);
});

before(async () => {
  const uri = process.env.TEST_MONGO_URI;
  assert.ok(
    /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//.test(uri ?? ""),
    "Set TEST_MONGO_URI to a local MongoDB replica set"
  );
  await mongoose.connect(uri, {
    dbName: `codebud_test_${crypto.randomUUID().replaceAll("-", "")}`,
    serverSelectionTimeoutMS: 5000,
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.ok(hello.setName && hello.isWritablePrimary, "Tests require a writable replica-set primary");
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  const app = express();
  app.use(express.json(), cookieParser());
  app.use("/auth", authRoutes);
  app.use("/course", courseRoutes);
  app.use("/payment", paymentRoutes);
  app.use("/profile", profileRoutes);
  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1", resolve);
    server.once("error", reject);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
    mock.restoreAll();
  }
});

async function request(path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await localFetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

async function register(email, accountType = "Student") {
  const issue = await request("/auth/sendotp", { body: { email } });
  assert.deepEqual(issue, { status: 200, data: { success: true, message: "OTP sent successfully" } });
  const { otp } = await OTP.findOne({ email }).orFail();
  assert.match(otp, /^\d{6}$/);
  assert.ok(emailMessages.at(-1).htmlContent.includes(otp));
  const password = "integration-test-password";
  const signup = { email, password, confirmPassword: password, accountType, firstName: "Test", lastName: "User", otp };
  const registered = await request("/auth/signup", { body: signup });
  assert.equal(registered.status, 200);
  assert.equal(registered.data.user.password, undefined);
  assert.equal(registered.data.user.approved, undefined);
  assert.equal(await OTP.exists({ email }), null);
  assert.equal((await request("/auth/signup", { body: signup })).status, 409);

  const login = await request("/auth/login", { body: { email, password } });
  assert.equal(login.status, 200);
  return { id: registered.data.user._id, token: login.data.token, password };
}

test("OTP signup, role authorization, and single-use password reset", async () => {
  const email = "auth-instructor@example.invalid";
  const instructor = await register(email, "Instructor");
  assert.equal((await request("/course/getInstructorCourses", { token: instructor.token })).status, 200);
  assert.equal((await request("/course/getInstructorCourses")).status, 401);
  assert.equal((await request("/auth/login", {
    body: { email, password: "incorrect" },
  })).status, 401);

  assert.equal((await request("/auth/reset-password-token", { body: { email } })).status, 200);
  const token = emailMessages.at(-1).htmlContent.match(/\/update-password\/([\da-f]{64})/)[1];
  const password = "replacement-test-password";
  const reset = { body: { password, confirmPassword: password, token } };
  const results = await Promise.all([
    request("/auth/reset-password", reset), request("/auth/reset-password", reset),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 400]);
  assert.equal((await request("/auth/login", { body: { email, password } })).status, 200);
});

test("captured cart checkout only enrolls the order owner and commits enrollment once", async () => {
  const buyer = await register("buyer@example.invalid");
  const outsider = await register("outsider@example.invalid");
  const instructor = await register("payment-instructor@example.invalid", "Instructor");
  const lecture = await SubSection.create({ title: "First lecture", videoUrl: "https://example.invalid/lecture.mp4" });
  const section = await Section.create({ subSection: [lecture._id] });
  const [first, second, other] = await Course.create([100, 50, 99].map((price) => ({
    courseName: `Course ${price}`, price, instructor: instructor.id,
    status: "Published", courseContent: [section._id], tag: ["test"],
  })));

  const checkout = await request("/payment/capturePayment", {
    token: buyer.token, body: { courses: [first.id, second.id, first.id] },
  });
  assert.equal(checkout.status, 200);
  const { id: orderId, amount } = checkout.data.message;
  assert.equal(amount, 15000);
  const paymentId = "pay_Integration";
  const signature = crypto.createHmac("sha256", process.env.RAZORPAY_SECRET)
    .update(`${orderId}|${paymentId}`).digest("hex");
  const body = {
    razorpay_order_id: orderId, razorpay_payment_id: paymentId,
    razorpay_signature: signature, courses: [other.id],
  };
  const verify = (token = buyer.token, values = body) =>
    request("/payment/verifyPayment", { token, body: values });
  assert.equal((await verify(outsider.token)).status, 404);
  assert.equal((await verify(buyer.token, { ...body, razorpay_signature: "0".repeat(64) })).status, 400);

  const payment = { id: paymentId, order_id: orderId, currency: "INR", status: "authorized", amount };
  payments.set(paymentId, { ...payment, amount: amount - 1 });
  assert.equal((await verify()).status, 400);
  payments.set(paymentId, payment);
  assert.equal((await verify()).data.code, "PAYMENT_CAPTURE_PENDING");
  assert.equal(await CourseProgress.countDocuments({ userId: buyer.id }), 0);

  payment.status = "captured";
  const emailCount = emailMessages.length;
  const verified = await Promise.all([verify(), verify()]);
  assert.deepEqual(verified.map(({ status }) => status), [200, 200]);
  assert.equal(emailMessages.length - emailCount, 3);
  assert.equal(await CourseProgress.countDocuments({ userId: buyer.id }), 2);
  const order = await PaymentOrder.findOne({ orderId });
  assert.equal(order.status, "completed");
  assert.equal(order.paymentId, paymentId);
  const buyerRecord = await User.findById(buyer.id);
  assert.deepEqual(buyerRecord.courses.map(String).sort(), [first.id, second.id].sort());
  assert.equal(await Course.exists({ _id: other.id, studentsEnrolled: buyer.id }), null);

  const enrollment = `/course/${first.id}/enrollment`;
  assert.equal((await request(enrollment)).status, 401);
  assert.equal((await request(enrollment, { token: buyer.token })).data.enrolled, true);
  assert.equal((await request(enrollment, { token: outsider.token })).data.enrolled, false);
  const full = { body: { courseId: first.id } };
  assert.equal((await request("/course/getFullCourseDetails", { ...full, token: buyer.token })).status, 200);
  assert.equal((await request("/course/getFullCourseDetails", { ...full, token: outsider.token })).status, 404);
  const completion = { body: { courseId: first.id, subSectionId: lecture.id } };
  assert.equal((await request("/course/updateCourseProgress", { ...completion, token: outsider.token })).status, 404);
  assert.equal((await request("/course/updateCourseProgress", { ...completion, token: buyer.token })).status, 200);
  const updatedCourse = await request("/course/getFullCourseDetails", { ...full, token: buyer.token });
  assert.deepEqual(updatedCourse.data.data.completedVideos, [lecture.id]);
});

test("catalog handles a lone category and public responses hide private user fields", async () => {
  const instructor = await register("catalog-instructor@example.invalid", "Instructor");
  const student = await register("catalog-reviewer@example.invalid");
  const category = await Category.create({ name: "Only category" });
  const [popular, quiet, draft] = await Course.create([
    { courseName: "Popular", studentsEnrolled: [student.id, new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()] },
    { courseName: "Quiet" },
    { courseName: "Draft", status: "Draft" },
  ].map((data) => ({
    status: "Published", instructor: instructor.id, category: category.id, tag: ["test"], ...data,
  })));
  const review = await RatingAndReview.create({
    course: popular.id, user: student.id, rating: 5, review: "Excellent",
  });
  await Course.updateOne({ _id: popular.id }, { $addToSet: { ratingAndReviews: review.id } });

  const catalog = await request("/course/getCategoryPageDetails", { body: { categoryId: category.id } });
  assert.equal(catalog.status, 200);
  assert.equal(catalog.data.data.differentCategory, null);
  assert.deepEqual(catalog.data.data.selectedCategory.courses.map(({ _id }) => _id), [popular.id, quiet.id]);
  assert.equal(catalog.data.data.mostSellingCourses[0]._id, popular.id);
  const categories = await request("/course/showAllCategories");
  assert.deepEqual(categories.data.data[0].courses.sort(), [popular.id, quiet.id].sort());
  const emptyCategory = await Category.create({ name: "Empty category" });
  const empty = await request("/course/getCategoryPageDetails", { body: { categoryId: emptyCategory.id } });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.data.selectedCategory.courses, []);
  assert.equal(empty.data.data.differentCategory._id, category.id);

  const list = await request("/course/getAllCourses");
  assert.equal(list.status, 200);
  assert.equal(list.data.data.some(({ _id }) => _id === draft.id), false);
  const details = await request("/course/getCourseDetails", { body: { courseId: popular.id } });
  for (const item of [list.data.data.find(({ _id }) => _id === popular.id),
    details.data.data.courseDetails, catalog.data.data.selectedCategory.courses[0]]) {
    assert.equal(item.enrollmentCount, 3);
    assert.equal(item.studentsEnrolled, undefined);
    assert.equal(item.instructor.email, undefined);
    assert.equal(item.ratingAndReviews[0].user, undefined);
  }
  const reviews = await request("/course/getReviews");
  assert.deepEqual(reviews.data.data[0].user, {
    firstName: "Test", lastName: "User", image: "https://api.dicebear.com/5.x/initials/svg?seed=Test%20User",
  });
});
