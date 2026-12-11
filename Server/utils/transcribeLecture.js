const { setTimeout: delay } = require("node:timers/promises");

const INLINE_AUDIO_BYTES = 14_000_000;
const MAX_AUDIO_BYTES = 64_000_000;
const GEMINI_ORIGIN = "https://generativelanguage.googleapis.com";
const TRANSCRIPTION_TIMEOUT_MS = 5 * 60 * 1000;
const MP3_MIME_TYPE = "audio/mp3";
const RETRY_DELAYS_MS = [1000, 5000, 15000];
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

class TranscriptionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function downloadAudio(videoUrl, signal) {
  const url = URL.canParse(videoUrl) ? new URL(videoUrl) : null;
  const uploadPath = `/${encodeURIComponent(process.env.CLOUD_NAME)}/video/upload/`;
  if (
    !url ||
    url.origin !== "https://res.cloudinary.com" ||
    url.username || url.password || url.search || url.hash ||
    !url.pathname.startsWith(uploadPath) ||
    !url.pathname.toLowerCase().endsWith(".mp4")
  ) {
    throw new TranscriptionError(422, "Transcription requires an MP4 uploaded to the configured Cloudinary account.");
  }

  // Cloudinary's default MP3 bitrate can make the audio larger than the source video.
  const assetPath = url.pathname.slice(uploadPath.length, -4);
  url.pathname = `${uploadPath}br_64k:constant/${assetPath}.mp3`;
  const response = await fetch(url, { signal, redirect: "error" });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 420 || response.status === 423) {
      throw new TranscriptionError(503, "Cloudinary is preparing the lecture audio. Try again shortly.");
    }
    throw new TranscriptionError(502, "Could not open the lecture audio from Cloudinary.");
  }
  if (Number(response.headers.get("content-length")) > MAX_AUDIO_BYTES) {
    await response.body.cancel();
    throw new TranscriptionError(413, "The compressed lecture audio exceeds 64 MB. Split the recording into separate lectures.");
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_AUDIO_BYTES) {
      throw new TranscriptionError(413, "The compressed lecture audio exceeds 64 MB. Split the recording into separate lectures.");
    }
    chunks.push(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
  }
  if (!size) {
    throw new TranscriptionError(422, "The extracted lecture audio is empty.");
  }
  return Buffer.concat(chunks, size);
}

async function uploadAudioFile(audio, key, signal) {
  const start = await fetch(`${GEMINI_ORIGIN}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "Content-Type": "application/json",
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(audio.length),
      "X-Goog-Upload-Header-Content-Type": MP3_MIME_TYPE,
    },
    body: JSON.stringify({ file: { displayName: "Lecture audio" } }),
    signal,
    redirect: "error",
  });
  const uploadLocation = start.headers.get("x-goog-upload-url");
  const uploadUrl = URL.canParse(uploadLocation) ? new URL(uploadLocation) : null;
  await start.body?.cancel();
  if (start.status === 429) {
    throw new TranscriptionError(503, "Gemini file uploads are temporarily rate limited. Try again later.");
  }
  if (!start.ok || uploadUrl?.origin !== GEMINI_ORIGIN || uploadUrl.pathname !== "/upload/v1beta/files"
      || uploadUrl.username || uploadUrl.password || uploadUrl.hash) {
    throw new TranscriptionError(502, "Gemini could not start the lecture audio upload.");
  }

  const uploaded = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(audio.length),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: audio,
    signal,
    redirect: "error",
  });
  if (!uploaded.ok) {
    await uploaded.body?.cancel();
    throw new TranscriptionError(502, "Gemini could not finish the lecture audio upload.");
  }
  const { file } = await uploaded.json();
  if (!/^files\/[a-zA-Z0-9-]+$/.test(file?.name || "")) {
    throw new TranscriptionError(502, "Gemini did not return a usable lecture audio file.");
  }
  return file;
}

async function transcribeUploadedAudio(model, key, audio, signal) {
  let file = await uploadAudioFile(audio, key, signal);
  const fileUri = `${GEMINI_ORIGIN}/v1beta/${file.name}`;
  const headers = { "x-goog-api-key": key };
  try {
    while (file.state === "PROCESSING") {
      await delay(2000, undefined, { signal });
      const response = await fetch(fileUri, { headers, signal, redirect: "error" });
      if (!response.ok) {
        await response.body?.cancel();
        throw new TranscriptionError(502, "Could not check the uploaded lecture audio in Gemini.");
      }
      file = await response.json();
    }
    if (file.state !== "ACTIVE") {
      throw new TranscriptionError(502, "Gemini could not prepare the uploaded lecture audio.");
    }
    return await requestTranscript(model, key, { fileData: { mimeType: MP3_MIME_TYPE, fileUri } }, signal);
  } finally {
    // Use a separate signal so a timed-out transcription still attempts cleanup.
    try {
      const response = await fetch(fileUri, {
        method: "DELETE", headers, signal: AbortSignal.timeout(5000), redirect: "error",
      });
      await response.body?.cancel();
      if (!response.ok && response.status !== 404) {
        console.error("Gemini lecture audio cleanup returned HTTP", response.status);
      }
    } catch {
      console.error("Could not clean up Gemini lecture audio.");
    }
  }
}

async function requestTranscript(model, key, part, signal) {
  const body = JSON.stringify({
    contents: [{ parts: [part] }],
  });

  for (const retryDelay of [...RETRY_DELAYS_MS, null]) {
    const response = await fetch(`${GEMINI_ORIGIN}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body,
      signal,
      redirect: "error",
    });
    if (response.ok) return response.json();

    await response.body?.cancel();
    if (RETRYABLE_STATUSES.has(response.status)) {
      const retryAfter = response.headers.get("retry-after");
      const serverDelay = retryAfter === null
        ? 0
        : /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
      const wait = Math.max(retryDelay ?? 0, Number.isFinite(serverDelay) ? serverDelay : 0);
      if (retryDelay === null || wait > 60000) {
        console.error("Gemini transcription temporarily unavailable", { model, status: response.status });
        throw new TranscriptionError(503, "Gemini transcription is temporarily unavailable. Retry this lecture later.");
      }
      await delay(wait, undefined, { signal });
      continue;
    }

    if (response.status === 429) {
      throw new TranscriptionError(503, "Transcription is temporarily rate limited. Try again later.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new TranscriptionError(503, "Gemini transcription is unavailable. Ask the site administrator to check the API key.");
    }
    throw new TranscriptionError(502, `Gemini rejected the transcription request (HTTP ${response.status}).`);
  }
}

function isTranscriptionConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.CLOUD_NAME?.trim());
}

async function transcribeLecture(videoUrl) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!isTranscriptionConfigured()) {
    throw new TranscriptionError(503, "Lecture transcription is not configured.");
  }

  const model = process.env.GEMINI_TRANSCRIPTION_MODEL?.trim() || "gemini-3.5-transcribe";
  if (!/^gemini-[a-z0-9.-]+$/.test(model)) {
    throw new TranscriptionError(503, "The Gemini transcription model is misconfigured.");
  }
  const signal = AbortSignal.timeout(TRANSCRIPTION_TIMEOUT_MS);
  let audio;
  try {
    audio = await downloadAudio(videoUrl, signal);
  } catch (error) {
    if (error instanceof TranscriptionError) throw error;
    if (signal.aborted) {
      throw new TranscriptionError(504, "Downloading the lecture audio timed out.");
    }
    throw new TranscriptionError(502, "Could not download the lecture audio.");
  }

  let text;
  try {
    const result = audio.length > INLINE_AUDIO_BYTES
      ? await transcribeUploadedAudio(model, key, audio, signal)
      : await requestTranscript(model, key, {
          inlineData: { mimeType: MP3_MIME_TYPE, data: audio.toString("base64") },
        }, signal);
    const candidate = result?.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== "STOP") {
      throw new TranscriptionError(422, "Gemini could not complete the transcript. Try a different or shorter clip.");
    }
    text = (candidate?.content?.parts ?? [])
      .map((part) => part.audioTranscription?.text)
      .filter((part) => typeof part === "string" && part.trim())
      .map((part) => part.trim())
      .join(" ");
  } catch (error) {
    if (error instanceof TranscriptionError) throw error;
    if (signal.aborted) {
      throw new TranscriptionError(504, "Transcription timed out. Try a shorter clip.");
    }
    throw new TranscriptionError(502, "Could not read a transcript from the transcription provider.");
  }
  if (typeof text !== "string" || !text.trim()) {
    throw new TranscriptionError(422, "The transcription provider returned no speech text.");
  }
  return text.trim();
}

module.exports = { isTranscriptionConfigured, transcribeLecture, TranscriptionError };
