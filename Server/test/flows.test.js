const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, before, mock, test } = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");
const fileUpload = require("express-fileupload");
const { v2: cloudinary } = require("cloudinary");
const mongoose = require("mongoose");

Object.assign(process.env, {
  JWT_SECRET: "integration-test-only",
  RAZORPAY_KEY: "rzp_test_integration",
  RAZORPAY_SECRET: "integration-test-only",
  BREVO_API_KEY: "integration-test-only",
  CLIENT_URL: "http://localhost:3000",
  GEMINI_QUIZ_MODEL: "gemini-3.5-flash-lite",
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
const { processNextTranscript } = require("../utils/transcriptQueue");
const { transcribeLecture } = require("../utils/transcribeLecture");

const emailMessages = [];
const payments = new Map();
const lectureUrl = "https://res.cloudinary.com/codebud-test/video/upload/v1/lecture.mp4";
let nextUploadUrl = lectureUrl;
const oversizedUrl = "https://res.cloudinary.com/codebud-test/video/upload/v1/large.mp4";
const longLectureUrl = "https://res.cloudinary.com/codebud-test/video/upload/v1/long.mp4";
const geminiOrigin = "https://generativelanguage.googleapis.com";
const geminiUploadUrl = geminiOrigin + "/upload/v1beta/files";
const geminiFileUri = geminiOrigin + "/v1beta/files/test-lecture";
const fileRequests = [];
const transcriptionRequests = [];
const quizRequests = [];
const quizResponses = [];
let transcriptionStatus = 200;
const transientResponses = [];
let holdTranscription;
let orderSequence = 0;
let server;
let origin;

const localFetch = global.fetch;
mock.method(global, "fetch", (url, options) => {
  const target = String(url);
  const lectureAudio = "https://res.cloudinary.com/codebud-test/video/upload/br_64k:constant/v1/lecture.mp3";
  const oversizedAudio = "https://res.cloudinary.com/codebud-test/video/upload/br_64k:constant/v1/large.mp3";
  if (target === lectureAudio || target === oversizedAudio) {
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    const size = target.endsWith("/large.mp3") ? "64000001" : "5";
    return new Response("audio", { headers: { "Content-Length": size, "Content-Type": "audio/mpeg" } });
  }
  if (target === "https://res.cloudinary.com/codebud-test/video/upload/br_64k:constant/v1/long.mp3") {
    return new Response(new Uint8Array(14_000_001), { headers: { "Content-Type": "audio/mpeg" } });
  }
  if (target === geminiUploadUrl) {
    fileRequests.push("start");
    assert.equal(options.headers["x-goog-api-key"], "test-key-placeholder");
    assert.equal(options.headers["X-Goog-Upload-Header-Content-Length"], "14000001");
    return new Response(null, { headers: { "X-Goog-Upload-URL": geminiUploadUrl + "?upload_id=test" } });
  }
  if (target === geminiUploadUrl + "?upload_id=test") {
    fileRequests.push("upload");
    assert.equal(options.headers["x-goog-api-key"], undefined);
    assert.equal(options.headers["X-Goog-Upload-Command"], "upload, finalize");
    assert.equal(options.body.length, 14_000_001);
    return Response.json({ file: { name: "files/test-lecture", state: "PROCESSING" } });
  }
  if (target === geminiFileUri) {
    assert.equal(options.headers["x-goog-api-key"], "test-key-placeholder");
    if (options.method === "DELETE") {
      fileRequests.push("delete");
      return new Response(null, { status: 204 });
    }
    fileRequests.push("status");
    return Response.json({ name: "files/test-lecture", state: "ACTIVE" });
  }
  if (target === "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent") {
    transcriptionRequests.push(JSON.parse(options.body));
    assert.equal(options.headers["x-goog-api-key"], "test-key-placeholder");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.equal(options.redirect, "error");
    const response = Response.json({
      candidates: [{
        finishReason: "STOP",
        content: { parts: [{ audioTranscription: { text: "  A sample lecture transcript.  " } }] },
      }],
    }, transientResponses.shift() ?? { status: transcriptionStatus });
    return holdTranscription ? holdTranscription(response) : response;
  }
  if (target === "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent") {
    assert.equal(options.headers["x-goog-api-key"], "test-key-placeholder");
    quizRequests.push(JSON.parse(JSON.parse(options.body).contents[0].parts[0].text));
    assert.ok(quizResponses.length, "Unexpected quiz generation request");
    const result = quizResponses.shift();
    if (typeof result === "number") return new Response(null, { status: result });
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
  }
  assert.equal(target, "https://api.brevo.com/v3/smtp/email", "Unexpected provider request");
  emailMessages.push(JSON.parse(options.body));
  return new Response(null, { status: 201 });
});

mock.method(cloudinary.uploader, "upload", async () => ({
  secure_url: nextUploadUrl,
  duration: 10,
}));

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
  app.use(express.json(), cookieParser(), fileUpload());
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

async function request(path, { token, body, method = body === undefined ? "GET" : "POST" } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await localFetch(origin + path, {
    method,
    headers,
    body: body instanceof FormData ? body : JSON.stringify(body),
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


test("instructor courses include lecture totals and preserve section IDs", async () => {
  const owner = await register("duration-owner@example.invalid", "Instructor");
  const other = await register("duration-other@example.invalid", "Instructor");
  const lectures = await SubSection.create([
    { timeDuration: "65" },
    { timeDuration: "80" },
  ]);
  const section = await Section.create({ subSection: lectures.map(({ _id }) => _id) });
  const course = await Course.create({
    courseName: "Timed course", instructor: owner.id, courseContent: [section._id],
  });
  const emptyCourse = await Course.create({ courseName: "Empty course", instructor: owner.id });
  await Course.create({ courseName: "Other instructor's course", instructor: other.id });

  const response = await request("/course/getInstructorCourses", { token: owner.token });
  assert.equal(response.status, 200);
  const courses = new Map(response.data.data.map((item) => [item._id, item]));
  assert.equal(courses.size, 2);
  assert.equal(courses.get(course.id).totalDuration, "2m 25s");
  assert.deepEqual(courses.get(course.id).courseContent, [section.id]);
  assert.equal(courses.get(emptyCourse.id).totalDuration, "0s");
});

test("lecture uploads queue durable transcripts privately and replacement clears stale results", { timeout: 15000 }, async () => {
  const owner = await register("transcript-owner@example.invalid", "Instructor");
  const other = await register("transcript-other@example.invalid", "Instructor");
  const student = await register("transcript-student@example.invalid");
  const section = await Section.create({});
  const wrongSection = await Section.create({});
  const course = await Course.create({
    courseName: "Transcription course", instructor: owner.id,
    status: "Draft", courseContent: [section._id, wrongSection._id],
    studentsEnrolled: [student.id], tag: ["test"],
  });
  const upload = (subSectionId) => {
    const body = new FormData();
    body.set("sectionId", section.id);
    body.set("title", "Lesson video");
    body.set("description", "Saved from the course builder");
    body.set("video", new Blob(["fake MP4 fixture"], { type: "video/mp4" }), "lesson.mp4");
    if (subSectionId) body.set("subSectionId", subSectionId);
    return request(subSectionId ? "/course/updateSubSection" : "/course/addSubSection", {
      token: owner.token, body, method: subSectionId ? "PUT" : "POST",
    });
  };

  const previous = { gemini: process.env.GEMINI_API_KEY, cloud: process.env.CLOUD_NAME, model: process.env.GEMINI_TRANSCRIPTION_MODEL };
  delete process.env.GEMINI_API_KEY;
  process.env.CLOUD_NAME = "codebud-test";
  delete process.env.GEMINI_TRANSCRIPTION_MODEL;
  try {
    const uploaded = await upload();
    assert.equal(uploaded.status, 200);
    const lecture = uploaded.data.data.subSection[0];
    assert.equal(lecture.transcription, undefined);

    const status = (token, sectionId = section.id) => request("/course/getSubSectionTranscript", {
      token, body: { sectionId, subSectionId: lecture._id },
    });
    const requeue = (id = lecture._id) => request("/course/transcribeSubSection", {
      token: owner.token, body: { sectionId: section.id, subSectionId: id },
    });
    assert.equal((await status()).status, 401);
    assert.equal((await status(student.token)).status, 403);
    assert.equal((await status(other.token)).status, 403);
    assert.equal((await status(owner.token, wrongSection.id)).status, 404);
    assert.deepEqual((await status(owner.token)).data, { status: "queued", available: false });
    assert.equal((await requeue()).status, 409);
    assert.equal(await processNextTranscript(), false);
    assert.equal(transcriptionRequests.length, 0);

    process.env.GEMINI_API_KEY = "test-key-placeholder";
    transientResponses.push({ status: 503 });
    const requestCount = transcriptionRequests.length;
    assert.deepEqual((await Promise.all([processNextTranscript(), processNextTranscript()])).sort(), [false, true]);
    assert.equal(transcriptionRequests.length - requestCount, 2);
    assert.deepEqual((await status(owner.token)).data, {
      status: "ready", text: "A sample lecture transcript.", available: true,
    });
    assert.deepEqual(transcriptionRequests.at(-1), {
      contents: [{ parts: [{ inlineData: { mimeType: "audio/mp3", data: Buffer.from("audio").toString("base64") } }] }],
    });
    assert.equal(await processNextTranscript(), false);
    assert.equal((await requeue()).status, 409);

    await Course.updateOne({ _id: course._id }, { $set: { status: "Published" } });
    const publicDetails = await request("/course/getCourseDetails", { body: { courseId: course.id } });
    const publicLesson = publicDetails.data.data.courseDetails.courseContent[0].subSection[0];
    assert.equal(publicLesson.transcription, undefined);
    assert.equal(publicLesson.videoUrl, undefined);
    const studentDetails = await request("/course/getFullCourseDetails", {
      token: student.token, body: { courseId: course.id },
    });
    const studentLesson = studentDetails.data.data.courseDetails.courseContent[0].subSection[0];
    assert.equal(studentLesson.transcription, undefined);
    assert.equal(studentLesson.videoUrl, lectureUrl);

    // An expired claim can be picked up after restart, with the provider error saved for the instructor.
    nextUploadUrl = oversizedUrl;
    assert.equal((await upload(lecture._id)).status, 200);
    assert.deepEqual((await status(owner.token)).data, { status: "queued", available: true });
    await SubSection.updateOne({ _id: lecture._id }, { $set: {
      "transcription.status": "processing", "transcription.leaseUntil": new Date(0),
    } });
    assert.equal(await processNextTranscript(), true);
    const failure = (await status(owner.token)).data;
    assert.equal(failure.status, "failed");
    assert.match(failure.error, /64 MB/);
    assert.equal(failure.text, undefined);
    assert.equal((await requeue()).status, 202);

    nextUploadUrl = lectureUrl;
    assert.equal((await upload(lecture._id)).status, 200);
    const providerStarted = Promise.withResolvers();
    const providerRelease = Promise.withResolvers();
    holdTranscription = async (response) => {
      providerStarted.resolve();
      await providerRelease.promise;
      return response;
    };
    const processing = processNextTranscript();
    try {
      await Promise.race([
        providerStarted.promise,
        processing.then(() => { throw new Error("The queued job did not reach Gemini"); }),
      ]);
      assert.equal((await status(owner.token)).data.status, "processing");
      assert.equal((await upload(lecture._id)).status, 200);
    } finally {
      holdTranscription = undefined;
      providerRelease.resolve();
      await processing;
    }
    assert.deepEqual((await status(owner.token)).data, { status: "queued", available: true });

    transcriptionStatus = 429;
    assert.equal(await processNextTranscript(), true);
    assert.match((await status(owner.token)).data.error, /rate limited/);
  } finally {
    if (previous.gemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous.gemini;
    if (previous.cloud === undefined) delete process.env.CLOUD_NAME;
    else process.env.CLOUD_NAME = previous.cloud;
    if (previous.model === undefined) delete process.env.GEMINI_TRANSCRIPTION_MODEL;
    else process.env.GEMINI_TRANSCRIPTION_MODEL = previous.model;
    nextUploadUrl = lectureUrl;
    transcriptionStatus = 200;
    transientResponses.length = 0;
  }
});

test("long lectures use the Gemini Files API and clean up the audio after success or a quota error", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousCloud = process.env.CLOUD_NAME;
  const previousModel = process.env.GEMINI_TRANSCRIPTION_MODEL;
  process.env.GEMINI_API_KEY = "test-key-placeholder";
  process.env.CLOUD_NAME = "codebud-test";
  process.env.GEMINI_TRANSCRIPTION_MODEL = "gemini-3.5-transcribe";
  try {
    transcriptionStatus = 200;
    assert.equal(await transcribeLecture(longLectureUrl), "A sample lecture transcript.");
    assert.deepEqual(fileRequests, ["start", "upload", "status", "delete"]);
    assert.deepEqual(transcriptionRequests.at(-1), {
      contents: [{ parts: [{ fileData: { mimeType: "audio/mp3", fileUri: geminiFileUri } }] }],
    });
    transcriptionStatus = 429;
    await assert.rejects(transcribeLecture(longLectureUrl), /rate limited/);
    assert.deepEqual(fileRequests.slice(4), ["start", "upload", "status", "delete"]);
  } finally {
    transcriptionStatus = 200;
    for (const [name, previous] of Object.entries({
      GEMINI_API_KEY: previousKey, CLOUD_NAME: previousCloud, GEMINI_TRANSCRIPTION_MODEL: previousModel,
    })) {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    }
  }
});

test("completion quizzes use scoped transcripts, reveal answers once, and generate distinct questions on demand", async () => {
  const student = await register("quiz-student@example.invalid");
  const outsider = await register("quiz-outsider@example.invalid");
  const instructor = await register("quiz-instructor@example.invalid", "Instructor");
  const facts = [
    "The spread operator makes a shallow copy.",
    "Object.keys lists the object's own enumerable string keys.",
    "Object.assign copies enumerable properties to a target object.",
    "Map preserves key insertion order when iterated.",
  ];
  const [first, second] = await SubSection.create([
    { title: "Objects", transcription: { status: "ready", text: facts.slice(0, 3).join(" ") } },
    { title: "Maps", transcription: { status: "ready", text: facts[3] } },
  ]);
  const unrelated = await SubSection.create({ title: "Outside this course" });
  const section = await Section.create({ sectionName: "JavaScript", subSection: [first._id, second._id] });
  const course = await Course.create({
    courseName: "Quiz course", status: "Draft", courseContent: [section._id], instructor: instructor.id,
    studentsEnrolled: [student.id], tag: ["test"],
  });
  const progress = await CourseProgress.create({ courseID: course.id, userId: student.id, completedVideos: [] });
  const quiz = (action, { token = student.token, ...body } = {}) => request("/course/completionQuiz", {
    token, body: { courseId: course.id, action, ...body },
  });
  const lecture = (action, fields) => quiz(action, { subSectionId: first.id, ...fields });
  const fixture = (question, concept, evidence) => ({
    question, concept, evidence, choices: ["Expected response", "Distractor A", "Distractor B", "Distractor C"], correctIndex: 0,
  });
  const spreadQuestion = fixture("How does spread copy nested objects?", "spread shallow copy", facts[0]);
  const keysQuestion = fixture("Which keys does Object.keys include?", "enumerable own keys", facts[1]);
  const assignQuestion = fixture("What does Object.assign do to its target?", "assign target properties", facts[2]);
  const mapQuestion = fixture("How are Map entries ordered during iteration?", "map insertion order", facts[3]);
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key-placeholder";
  try {
    assert.equal((await lecture("open", { token: null })).status, 401);
    assert.equal((await lecture("open", { token: instructor.token })).status, 403);
    assert.equal((await lecture("open")).status, 404);
    await Course.updateOne({ _id: course._id }, { $set: { status: "Published" } });
    assert.equal((await lecture("open", { token: outsider.token })).status, 404);
    assert.equal((await lecture("open")).status, 403);
    await CourseProgress.updateOne({ _id: progress._id }, { $set: { completedVideos: [first._id, unrelated._id] } });
    assert.equal((await quiz("open")).status, 403);
    assert.equal((await quiz("open", { subSectionId: unrelated.id })).status, 403);
    assert.equal(quizRequests.length, 0);

    quizResponses.push(spreadQuestion);
    const opened = await lecture("open");
    assert.equal(opened.status, 200);
    const one = opened.data.question;
    assert.equal(one.number, 1);
    assert.equal(one.limit, 3);
    assert.equal(one.prompt, spreadQuestion.question);
    assert.equal(one.feedback, undefined);
    assert.deepEqual(Object.keys(one).sort(), ["choices", "id", "limit", "number", "prompt"]);
    assert.equal(quizRequests[0].transcript, facts.slice(0, 3).join(" "));
    assert.equal((await lecture("next", { questionId: one.id })).status, 409);
    assert.deepEqual(await lecture("open"), opened);
    assert.equal(quizRequests.length, 1);

    const correct = one.choices.indexOf("Expected response");
    const wrong = one.choices.indexOf("Distractor A");
    const answer = await lecture("answer", { questionId: one.id, selectedIndex: wrong });
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.data.question.feedback, {
      selectedIndex: wrong, correctIndex: correct, correct: false,
      source: { lectureTitle: "Objects", sectionTitle: "JavaScript" },
    });
    assert.deepEqual(await lecture("answer", { questionId: one.id, selectedIndex: correct }), answer);
    assert.deepEqual(await lecture("open"), answer);
    assert.equal(quizRequests.length, 1);

    quizResponses.push({ ...spreadQuestion, question: "Does spread create a shallow copy?" }, {
      ...keysQuestion, evidence: facts[1].replace("object's", "object’s").replace(/\.$/, ""),
    });
    const advances = await Promise.all([lecture("next", { questionId: one.id }), lecture("next", { questionId: one.id })]);
    const two = advances.find((result) => result.status === 200).data.question;
    assert.ok(advances.every(({ status, data }) => status === 409 || data.question.id === two.id));
    assert.equal(two.prompt, keysQuestion.question);
    assert.deepEqual(quizRequests[1].previousQuestions, [{
      prompt: spreadQuestion.question, concept: spreadQuestion.concept,
    }]);
    assert.equal(quizRequests.length, 3);

    const right = await lecture("answer", { questionId: two.id, selectedIndex: two.choices.indexOf("Expected response") });
    assert.equal(right.data.question.feedback.correct, true);
    quizResponses.push({ ...assignQuestion, evidence: "This sentence does not appear in the transcript." }, assignQuestion);
    const three = (await lecture("next", { questionId: two.id })).data.question;
    assert.equal(three.prompt, assignQuestion.question);
    assert.equal(three.number, 3);
    await lecture("answer", { questionId: three.id, selectedIndex: 0 });
    const last = await lecture("next", { questionId: three.id });
    assert.equal(last.data.question.id, three.id);
    assert.equal(quizRequests.length, 5);
    assert.deepEqual(await lecture("open"), last);

    await CourseProgress.updateOne({ _id: progress._id }, { $addToSet: { completedVideos: second._id } });
    await SubSection.updateOne({ _id: second._id }, { $set: { "transcription.status": "queued" } });
    assert.equal((await quiz("open", { subSectionId: second.id })).status, 422);
    assert.equal(quizRequests.length, 5);
    quizResponses.push(spreadQuestion);
    const courseOne = (await quiz("open")).data.question;
    assert.equal(courseOne.number, 1);
    assert.notEqual(courseOne.id, one.id);
    assert.deepEqual(quizRequests[5].previousQuestions, []);
    await quiz("answer", { questionId: courseOne.id, selectedIndex: 0 });
    await SubSection.updateOne({ _id: second._id }, { $set: { "transcription.status": "ready" } });
    quizResponses.push(503, mapQuestion);
    const courseTwo = (await quiz("next", { questionId: courseOne.id })).data.question;
    assert.equal(courseTwo.prompt, mapQuestion.question);
    assert.equal(quizRequests[6].transcript, facts[3]);
    assert.deepEqual(quizRequests[6], quizRequests[7]);
    const courseAnswer = await quiz("answer", { questionId: courseTwo.id, selectedIndex: 0 });
    quizResponses.push(429);
    const quota = await quiz("next", { questionId: courseTwo.id });
    assert.equal(quota.status, 429);
    assert.match(quota.data.message, /quota/);
    assert.deepEqual(await quiz("open"), courseAnswer);
    assert.equal(quizRequests.length, 9);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});
