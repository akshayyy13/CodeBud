const mongoose = require("mongoose");

const questionSchema = new mongoose.Schema({
  prompt: { type: String, required: true },
  choices: { type: [String], required: true },
  correctIndex: { type: Number, required: true },
  selectedIndex: Number,
  concept: { type: String, required: true },
  evidence: { type: String, required: true },
  lectureId: { type: mongoose.Schema.Types.ObjectId, required: true },
  lectureTitle: String,
  sectionTitle: String,
});

const completionQuizSchema = new mongoose.Schema({
  // The key combines the student, course, and either the lecture ID or the course scope.
  _id: String,
  questions: { type: [questionSchema], default: [] },
  generation: {
    token: String,
    expiresAt: Date,
  },
});

module.exports = mongoose.model("CompletionQuiz", completionQuizSchema);
