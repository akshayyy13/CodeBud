const { randomUUID } = require("node:crypto");
const SubSection = require("../models/SubSection");
const { isTranscriptionConfigured, transcribeLecture, TranscriptionError } = require("./transcribeLecture");

const LEASE_MS = 6 * 60 * 1000;
const POLL_MS = 3000;

function queuedTranscript() {
  return { status: "queued", queuedAt: new Date() };
}

async function processNextTranscript() {
  if (!isTranscriptionConfigured()) return false;

  const now = new Date();
  const claimId = randomUUID();
  const lecture = await SubSection.findOneAndUpdate(
    {
      $or: [
        { "transcription.status": "queued" },
        { "transcription.status": "processing", "transcription.leaseUntil": { $lte: now } },
      ],
    },
    {
      $set: {
        "transcription.status": "processing",
        "transcription.claimId": claimId,
        "transcription.leaseUntil": new Date(now.getTime() + LEASE_MS),
      },
    },
    { sort: { "transcription.queuedAt": 1, _id: 1 } }
  ).select("videoUrl").lean();
  if (!lecture) return false;

  let result;
  try {
    const text = await transcribeLecture(lecture.videoUrl);
    result = { status: "ready", text, updatedAt: new Date() };
  } catch (error) {
    if (!(error instanceof TranscriptionError)) {
      console.error("Unexpected lecture transcription error:", error.name);
    }
    result = {
      status: "failed",
      error: error instanceof TranscriptionError ? error.message : "Could not transcribe this lecture.",
      updatedAt: new Date(),
    };
  }

  // A replacement upload clears the claim. A late result cannot overwrite its new job.
  await SubSection.updateOne(
    { _id: lecture._id, "transcription.claimId": claimId },
    { $set: { transcription: result } }
  );
  return true;
}

function startTranscriptWorker() {
  async function tick() {
    try {
      await processNextTranscript();
    } catch (error) {
      console.error("Transcript queue could not be updated:", error.name);
    } finally {
      setTimeout(tick, POLL_MS).unref();
    }
  }
  void tick();
}

module.exports = { queuedTranscript, processNextTranscript, startTranscriptWorker };
