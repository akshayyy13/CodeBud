const SubSection = require("../models/SubSection");
const { isTranscriptionConfigured } = require("../utils/transcribeLecture");
const { queuedTranscript } = require("../utils/transcriptQueue");

exports.getTranscript = async (req, res) => {
  try {
    const lecture = await SubSection.findById(req.body.subSectionId)
      .select("+transcription")
      .lean();
    if (!lecture?.videoUrl) {
      return res.status(404).json({ success: false, message: "No saved video was found for this lecture." });
    }

    const { status = "not_started", text, error } = lecture.transcription ?? {};
    return res.set("Cache-Control", "no-store").json({
      status,
      text,
      error,
      available: isTranscriptionConfigured(),
    });
  } catch (error) {
    console.error("Could not load lecture transcript:", error.name);
    return res.status(500).json({ success: false, message: "Could not load the lecture transcript." });
  }
};

exports.queueTranscript = async (req, res) => {
  try {
    const lecture = await SubSection.findOneAndUpdate(
      {
        _id: req.body.subSectionId,
        videoUrl: { $exists: true, $ne: "" },
        $or: [
          { transcription: { $exists: false } },
          { "transcription.status": "failed" },
        ],
      },
      { $set: { transcription: queuedTranscript() } }
    );
    if (!lecture) {
      return res.status(409).json({
        success: false,
        message: "This lecture has no saved video or already has a transcript job.",
      });
    }

    return res.status(202).json({ status: "queued", available: isTranscriptionConfigured() });
  } catch (error) {
    console.error("Could not queue lecture transcript:", error.name);
    return res.status(500).json({ success: false, message: "Could not queue the lecture transcript." });
  }
};
