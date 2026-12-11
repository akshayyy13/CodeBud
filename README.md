# CodeBud — E-Learning Platform

CodeBud is a full-stack platform for students to discover and take courses and for instructors to create and manage course content.

## Problem

Course discovery, course authoring, enrollment, and learning progress can be spread across separate tools. CodeBud brings student and instructor workflows into one application, including course purchases and progress tracking.

## Screenshot

![CodeBud live demo home page](docs/screenshots/codebud-home.png)

[Open the live demo](https://codebud-frontend.vercel.app/)

## Features

- Student and instructor roles with account registration, login, and OTP email verification. Instructors can author and publish their own courses after signup.
- Course browsing and enrollment, with instructor course authoring and section/lecture management.
- Razorpay order creation and server-side verification of captured payments from the Checkout callback. Successful verification enrolls the student in the courses recorded on the order.
- Course progress tracking, ratings, reviews, and profile management.
- REST API built with Express and MongoDB; media uploads use Cloudinary.

## Tech stack

- **Frontend:** React 18, React Router, Redux Toolkit, Vite, Tailwind CSS
- **Backend:** Node.js, Express
- **Database:** MongoDB with Mongoose
- **Integrations:** Razorpay, Cloudinary, Brevo transactional email
- **Authentication:** JWT and OTP email verification

## Local setup

Use Node.js 22.12+ and npm for host development, or Docker Compose to run the full stack. Signup, checkout enrollment, course reviews, and account deletion use MongoDB transactions and require a replica set or sharded cluster. Use Razorpay test credentials for local development. Keep all credentials out of Git.

### Host development

1. Clone the repository and start a local MongoDB replica set, or use a development MongoDB Atlas cluster. The connection string below assumes a local replica set named `rs0` with a writable primary.

2. Create `Server/.env`:

   ```dotenv
   NODE_ENV=development
   PORT=4000
   CLIENT_URL=http://localhost:3000
   MONGODB_URL_LOCAL=mongodb://127.0.0.1:27017/codebud?replicaSet=rs0
   JWT_SECRET=replace_with_a_long_random_secret
   CLOUD_NAME=cloudinary_cloud_name
   API_KEY=cloudinary_api_key
   API_SECRET=cloudinary_api_secret
   FOLDER_NAME=codebud
   RAZORPAY_KEY=razorpay_test_key
   RAZORPAY_SECRET=razorpay_test_secret
   BREVO_API_KEY=brevo_api_key
   BREVO_SENDER_EMAIL=your_verified_sender@example.com
   ```

   Host development uses `MONGODB_URL_LOCAL`. Docker and production use `MONGODB_URL`. Environment variables supplied by the process take precedence over the files. If both the repository root and `Server/` have dotenv files, the root values are loaded first.

3. From `Server/`, run `npm ci` and `npm run dev`. To populate the initial catalog categories on an empty development database, run `node config/seed.js`.

4. Create `client/.env` with `REACT_APP_BASE_URL=http://localhost:4000/api/v1`. From `client/`, run `npm ci` and `npm start`, then open [http://localhost:3000](http://localhost:3000).

### Docker Compose

Create a root `.env` with the JWT and provider settings above, then run `docker compose up --build -d`. Compose initializes a single-node MongoDB replica set with a persistent volume and supplies the backend database URL. The frontend runs at [http://localhost:3000](http://localhost:3000) and the API at [http://localhost:5001](http://localhost:5001). Seed an empty catalog with `docker compose exec backend node config/seed.js`.

### Tests

With the Compose MongoDB service running, run the server integration tests from the repository root:

```bash
npm ci --prefix Server
TEST_MONGO_URI='mongodb://127.0.0.1:27017/?directConnection=true' npm test --prefix Server
```

The suite creates an isolated temporary database and simulates Brevo, Razorpay, Cloudinary downloads, and Gemini. GitHub Actions runs the suite against a disposable replica set and builds the frontend.

### Automatic lecture transcription

Create a key in [Google AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` in the backend environment. For local Docker, add it to the repository root `.env` and recreate the backend with `docker compose up -d --force-recreate backend`. The default model is `gemini-3.5-transcribe`. Set `GEMINI_TRANSCRIPTION_MODEL` to override it with a compatible Gemini transcription model.

Saving a newly uploaded or replacement lecture video queues transcription immediately, including for draft courses. The backend extracts 64 kbps MP3 audio from the saved Cloudinary video, sends it to Gemini, and stores the result with the lecture. The owning instructor can open the lecture in Course Builder to view the queued, processing, ready, or failed status and read the transcript. A failed job or a video uploaded before this feature can be queued from the same screen.

The queue is stored in MongoDB and resumes after restarts. Jobs wait if Gemini is unconfigured. Transcription supports up to 64 MB of compressed audio per lecture. Audio above 14 MB uses the Gemini Files API, and the worker requests deletion once the transcription finishes. Only upload recordings you have permission to process. Check [Gemini quota](https://ai.google.dev/gemini-api/docs/rate-limits) and [Google’s data terms](https://ai.google.dev/gemini-api/terms) before using the free tier.

### Completion quizzes

Marking a lecture as complete opens its quiz. Completing the final outstanding lecture opens the course quiz, with an option to switch to that lecture's quiz. Each quiz has up to three questions. The server generates them one at a time from ready transcripts, reveals the correct choice after submission, and saves progress separately for each student and quiz. Course quizzes draw from available transcripts and prioritize lectures that have contributed fewer questions.

Quizzes use the backend's existing `GEMINI_API_KEY` and default to `gemini-3.5-flash-lite`. Set `GEMINI_QUIZ_MODEL` to override the quiz model with one that supports structured output.

### Payments and instructor reporting

Checkout verification runs when the browser returns a Razorpay payment ID, order ID, and signature. The app has no Razorpay webhook endpoint. The instructor dashboard labels revenue as an estimate based on current course prices and enrollment counts. Deploy the updated frontend before deploying the API version that removes student IDs from public course responses.

## Project layout

```text
client/   React application
Server/   Express API, MongoDB models, authentication, and payment routes
```
