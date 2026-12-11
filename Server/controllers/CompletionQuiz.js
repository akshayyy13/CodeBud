const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const CompletionQuiz = require("../models/CompletionQuiz");
const Course = require("../models/Course");
const CourseProgress = require("../models/CourseProgress");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const { generateQuizQuestion } = require("../utils/generateQuizQuestion");

const QUESTION_LIMIT = 3;
const GENERATION_LEASE_MS = 60000;
const isId = (value) => typeof value === "string" && mongoose.isObjectIdOrHexString(value);

async function getEligibleLessons(course, userId, subSectionId) {
  const sections = await Section.find({ _id: { $in: course.courseContent } })
    .select("sectionName subSection")
    .populate("subSection", "title")
    .lean();
  const lessons = new Map(sections.flatMap((section) => section.subSection.map((lesson) => [
    String(lesson._id), { lectureTitle: lesson.title, sectionTitle: section.sectionName },
  ])));
  const progress = await CourseProgress.findOne({ courseID: course._id, userId })
    .select("completedVideos")
    .lean();
  const completed = new Set(progress?.completedVideos.map(String));

  if (subSectionId) {
    const id = String(new mongoose.Types.ObjectId(subSectionId));
    return lessons.has(id) && completed.has(id) ? new Map([[id, lessons.get(id)]]) : null;
  }
  return lessons.size > 0 && [...lessons.keys()].every((id) => completed.has(id)) ? lessons : null;
}

function sendQuestion(res, quiz) {
  const { questions } = quiz;
  const question = questions.at(-1);
  const { _id, prompt, choices, selectedIndex, correctIndex, lectureTitle, sectionTitle } = question;
  const feedback = selectedIndex === undefined ? undefined : {
    selectedIndex,
    correctIndex,
    correct: selectedIndex === correctIndex,
    source: { lectureTitle, sectionTitle },
  };
  return res.json({
    question: { id: _id, prompt, choices, number: questions.length, limit: QUESTION_LIMIT, feedback },
  });
}

async function pickSource(lessons, history) {
  const readyFilter = { _id: { $in: [...lessons.keys()] }, "transcription.status": "ready", "transcription.text": { $gt: "" } };
  const ready = await SubSection.find(readyFilter).select("_id").lean();
  const usage = new Map();
  for (const question of history) {
    const id = String(question.lectureId);
    usage.set(id, (usage.get(id) ?? 0) + 1);
  }
  ready.sort((first, second) => (usage.get(String(first._id)) ?? 0) - (usage.get(String(second._id)) ?? 0));
  return ready.length
    ? SubSection.findOne({ ...readyFilter, _id: ready[0]._id }).select("+transcription").lean()
    : null;
}

async function generateNext(res, quiz, lessons) {
  const generation = { token: randomUUID(), expiresAt: new Date(Date.now() + GENERATION_LEASE_MS) };
  const claimed = await CompletionQuiz.updateOne(
    {
      _id: quiz._id,
      questions: { $size: quiz.questions.length },
      $or: [{ "generation.expiresAt": { $exists: false } }, { "generation.expiresAt": { $lte: new Date() } }],
    },
    { $set: { generation } }
  );
  if (!claimed.modifiedCount) {
    const latest = await CompletionQuiz.findById(quiz._id).lean();
    if (latest?.questions.length > quiz.questions.length) return sendQuestion(res, latest);
    return res.status(409).json({ message: "The next question is being prepared. Try again in a moment." });
  }

  const claim = { _id: quiz._id, "generation.token": generation.token };
  try {
    const source = await pickSource(lessons, quiz.questions);
    if (!source) {
      return res.status(422).json({ message: "A lecture transcript needs to be ready before this quiz can generate a question." });
    }
    const question = await generateQuizQuestion(source.transcription.text, quiz.questions);
    if (!question) {
      return res.status(422).json({ message: "The available transcript could not support another distinct question." });
    }
    const saved = await CompletionQuiz.findOneAndUpdate(
      claim,
      { $push: { questions: { ...question, lectureId: source._id, ...lessons.get(String(source._id)) } }, $unset: { generation: "" } },
      { returnDocument: "after" }
    ).lean();
    if (saved) return sendQuestion(res, saved);
    return res.status(409).json({ message: "The question changed in another session. Reopen the quiz to continue." });
  } catch (error) {
    if (error.status === 429) {
      return res.status(429).json({ message: "Gemini's quiz generation quota has been reached. Your progress is saved. Try again later." });
    }
    return res.status(503).json({ message: "Quiz generation is temporarily unavailable. Try again in a moment." });
  } finally {
    await CompletionQuiz.updateOne(claim, { $unset: { generation: "" } }).catch(() => {
      // The claim expires on its own if the database cannot be reached.
    });
  }
}

exports.completionQuiz = async (req, res) => {
  const { courseId, subSectionId, action, questionId, selectedIndex } = req.body || {};
  const userId = req.user.id;
  if (!isId(courseId) || (subSectionId !== undefined && !isId(subSectionId))
      || !["open", "answer", "next"].includes(action) || (action !== "open" && !isId(questionId))
      || (action === "answer" && (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3))) {
    return res.status(400).json({ message: "Invalid quiz request." });
  }

  try {
    const course = await Course.findOne({ _id: courseId, status: "Published", studentsEnrolled: userId })
      .select("courseContent").lean();
    if (!course) return res.status(404).json({ message: "Course not available." });

    const lessons = await getEligibleLessons(course, userId, subSectionId);
    if (!lessons) {
      return res.status(403).json({ message: subSectionId ? "Complete this lecture to open its quiz." : "Complete every lecture to open the course quiz." });
    }

    const scope = subSectionId ? [...lessons.keys()][0] : "course";
    const id = `${userId}:${course._id}:${scope}`;
    const quiz = action === "open"
      ? await CompletionQuiz.findOneAndUpdate(
          { _id: id }, { $setOnInsert: { questions: [] } }, { upsert: true, returnDocument: "after" }
        ).lean()
      : await CompletionQuiz.findById(id).lean();
    const current = quiz?.questions.at(-1);
    if (action === "open") return current ? sendQuestion(res, quiz) : await generateNext(res, quiz, lessons);
    if (!current || !current._id.equals(questionId)) {
      if (action === "next" && quiz?.questions.some((question) => question._id.equals(questionId))) {
        return sendQuestion(res, quiz);
      }
      return res.status(409).json({ message: "The question changed. Reopen the quiz to continue." });
    }
    if (action === "answer" && current.selectedIndex === undefined) {
      const filter = { _id: id, questions: { $elemMatch: { _id: current._id, selectedIndex: { $exists: false } } } };
      const answered = await CompletionQuiz.findOneAndUpdate(
        filter, { $set: { "questions.$.selectedIndex": selectedIndex } }, { returnDocument: "after" }
      ).lean();
      return sendQuestion(res, answered ?? await CompletionQuiz.findById(id).lean());
    }
    if (action === "next") {
      if (current.selectedIndex === undefined) {
        return res.status(409).json({ message: "Answer this question before moving on." });
      }
      if (quiz.questions.length < QUESTION_LIMIT) return await generateNext(res, quiz, lessons);
    }
    return sendQuestion(res, quiz);
  } catch (error) {
    console.error("Could not update quiz:", error.message);
    return res.status(500).json({ message: "Could not load the quiz." });
  }
};
