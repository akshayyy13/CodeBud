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

The suite creates an isolated temporary database and simulates Brevo and Razorpay. GitHub Actions runs the suite against a disposable replica set and builds the frontend.

### Payments and instructor reporting

Checkout verification runs when the browser returns a Razorpay payment ID, order ID, and signature. The app has no Razorpay webhook endpoint. The instructor dashboard labels revenue as an estimate based on current course prices and enrollment counts. Deploy the updated frontend before deploying the API version that removes student IDs from public course responses.

## Project layout

```text
client/   React application
Server/   Express API, MongoDB models, authentication, and payment routes
```
