const mongoose = require("mongoose");

const transcriptionSchema = new mongoose.Schema({
  status: { type: String, enum: ["queued", "processing", "ready", "failed"], required: true },
  text: String,
  error: String,
  queuedAt: Date,
  updatedAt: Date,
  leaseUntil: Date,
  claimId: String,
}, { _id: false });

const SubSectionSchema = new mongoose.Schema({
  title: { type: String },
  timeDuration: { type: String },
  description: { type: String },
  videoUrl: { type: String },
  transcription: { type: transcriptionSchema, select: false },
});

SubSectionSchema.index(
  { "transcription.status": 1, "transcription.leaseUntil": 1, "transcription.queuedAt": 1 }
);

module.exports = mongoose.model("SubSection", SubSectionSchema);
