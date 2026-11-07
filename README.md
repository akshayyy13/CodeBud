# CodeBud — E-Learning Platform

CodeBud is a full-stack platform for students to discover and take courses and for instructors to create and manage course content.

## Problem

Course discovery, course authoring, enrollment, and learning progress can be spread across separate tools. CodeBud brings student and instructor workflows into one application, including course purchases and progress tracking.

## Screenshot

![CodeBud live demo home page](docs/screenshots/codebud-home.png)

[Open the live demo](https://codebud-frontend.vercel.app/)

## Features

- Student and instructor roles with account registration, login, and OTP email verification.
- Course browsing and enrollment, with instructor course authoring and section/lecture management.
- Razorpay order creation, webhook/payment verification, and transaction status handling.
- Course progress tracking, ratings, reviews, and profile management.
- REST API built with Express and MongoDB; media uploads use Cloudinary.

## Tech stack

- **Frontend:** React 18, React Router, Redux Toolkit, Tailwind CSS
- **Backend:** Node.js, Express
- **Database:** MongoDB with Mongoose
- **Integrations:** Razorpay, Cloudinary, Brevo transactional email
- **Authentication:** JWT and OTP email verification

## Local setup

Prerequisites: Node.js and npm, a MongoDB database, and accounts/credentials for Cloudinary, Razorpay, and Brevo. Use test credentials for payment development. Never commit secrets.

1. Clone the repository and install backend dependencies:

   ```bash
   git clone https://github.com/akshayyy13/CodeBud.git
   cd CodeBud/Server
   npm install
   ```

2. Create `Server/.env` with the backend configuration:

   ```dotenv
   PORT=4000
   MONGODB_URL=mongodb_connection_string
   JWT_SECRET=replace_with_a_long_random_secret
   CLOUD_NAME=cloudinary_cloud_name
   API_KEY=cloudinary_api_key
   API_SECRET=cloudinary_api_secret
   FOLDER_NAME=codebud
   RAZORPAY_KEY=razorpay_test_key
   RAZORPAY_SECRET=razorpay_test_secret
   BREVO_API_KEY=brevo_api_key
   ```

3. Start the API:

   ```bash
   npm run dev
   ```

   The server defaults to `http://localhost:4000`.

4. In a second terminal, install and start the frontend:

   ```bash
   cd CodeBud/client
   npm install
   ```

   Create `client/.env`:

   ```dotenv
   REACT_APP_BASE_URL=http://localhost:4000/api/v1
   ```

   Then run:

   ```bash
   npm start
   ```

   The Create React App development server opens at `http://localhost:3000`.

## Project layout

```text
client/   React application
Server/   Express API, MongoDB models, authentication, and payment routes
```
