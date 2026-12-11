import { useEffect, useState } from "react";
import {
  fetchLectureTranscript,
  queueLectureTranscript,
} from "../../../../../services/operations/courseDetailsAPI";

const pending = new Set(["queued", "processing"]);

export default function LectureTranscript({ sectionId, lectureId, token }) {
  const [transcript, setTranscript] = useState(null);
  const [error, setError] = useState("");
  const [queueing, setQueueing] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    let timer;

    async function load() {
      try {
        const result = await fetchLectureTranscript(sectionId, lectureId, token);
        if (!active) return;
        setTranscript(result);
        setError("");
        if (pending.has(result.status)) timer = setTimeout(load, 3000);
      } catch (failure) {
        if (!active) return;
        setError(failure.response?.data?.message || "Could not load the transcript status.");
      }
    }

    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [sectionId, lectureId, token, refresh]);

  async function queue() {
    setQueueing(true);
    setError("");
    try {
      const queued = await queueLectureTranscript(sectionId, lectureId, token);
      setTranscript(queued);
      setRefresh((value) => value + 1);
    } catch (failure) {
      setError(failure.response?.data?.message || "Could not queue the transcript.");
    } finally {
      setQueueing(false);
    }
  }

  const { status, available, text, error: processingError } = transcript ?? {};
  return (
    <div className="space-y-3 border-t border-richblack-600 pt-5">
      <h2 className="font-semibold text-richblack-5">Lecture transcript</h2>
      <div role="status" className="text-sm text-richblack-200">
        {!status && !error && "Checking transcript status…"}
        {status === "queued" && (available ? "Transcript queued." : "Queued. Waiting for Gemini configuration.")}
        {status === "processing" && "Transcribing lecture audio…"}
        {status === "not_started" && "This lecture was uploaded before automatic transcription was enabled."}
      </div>
      {error && <p role="alert" className="text-pink-200">{error}</p>}
      {status === "failed" && <p role="alert" className="text-pink-200">{processingError}</p>}
      {(status === "not_started" || status === "failed") && (
        <>
          <p className="text-sm text-richblack-200">
            Queueing sends the lecture’s audio to Gemini. Only process recordings you have permission to use.
          </p>
          <button
            className="yellowButton disabled:opacity-60"
            type="button"
            disabled={queueing}
            onClick={queue}
          >
            {status === "failed" ? "Retry transcription" : "Queue transcription"}
          </button>
        </>
      )}
      {error && (
        <button type="button" className="text-yellow-50 underline" onClick={() => setRefresh((value) => value + 1)}>
          Refresh status
        </button>
      )}
      {status === "ready" && (
        <p className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-richblack-900 p-4 text-richblack-25">
          {text}
        </p>
      )}
    </div>
  );
}
