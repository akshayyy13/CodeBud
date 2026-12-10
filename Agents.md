# CodeBud Issue Register

This register records the findings from the 2026-12-09 review, their implementation status, and the checks still needed for production rollout.

## Confirmed Issues

| Priority | Area | Status | Issue | Location |
|---|---|---|---|---|
| Critical | Payments | Implemented, rollout pending | Verification now binds each Razorpay order to its student, courses, and amount. Captured payments finalize enrollment in a MongoDB transaction, and retries of a completed payment return the same result. | `Server/controllers/Payments.js`, `Server/models/PaymentOrder.js` |
| Critical | Course management | Implemented, rollout pending | Course edits and deletion require the owning instructor. Edits are limited to fields supported by the instructor form. | `Server/routes/Course.js`, `Server/controllers/Course.js` |
| Critical | Reviews | Implemented, rollout pending | Review creation requires an enrolled student and uses the authenticated identity. The review and its course reference are committed together. | `Server/controllers/RatingAndReview.js` |
| High | Course ownership | Implemented, rollout pending | Section and subsection mutations require the owning instructor and validate that each child belongs to its parent. | `Server/routes/Course.js`, `Server/middlewares/courseOwnership.js` |
| High | Course progress | Implemented, rollout pending | Progress updates require enrollment and verify that the subsection belongs to the course. Concurrent requests record each completion once. | `Server/controllers/courseProgress.js` |
| High | Full-course access | Implemented, rollout pending | Lesson URLs are available to enrolled students of published courses and to the owning instructor. Public course details and enrolled-course summaries omit lesson URLs. | `Server/controllers/Course.js`, `Server/controllers/Profile.js` |
| High | Password reset | Implemented, rollout pending | Reset links use the configured frontend origin. Tokens are stored as hashes, expire after 15 minutes, and are consumed atomically on use. | `Server/controllers/ResetPassword.js` |
| High | Signup | Implemented, rollout pending | Signup accepts Student and Instructor accounts. Instructor authoring uses the instructor role and course ownership; there is no approval workflow. | `Server/controllers/Auth.js` |
| High | OTP | Implemented, rollout pending | OTPs are delivered by email, expire after five minutes, and are consumed by a successful signup. | `Server/controllers/Auth.js` |
| High | Live OTP delivery | Production configuration pending | Production previously returned `Unauthorized` on the Brevo send. Brevo accepted the workspace credential on the account endpoint. Set a valid `BREVO_API_KEY` on Render and verify email delivery there. | `Server/utils/mailSender.js` |
| Medium | Client routing | Implemented, rollout pending | Private routes check the auth token, and session restoration reads its stored value correctly. | `client/src/components/core/Auth/PrivateRoute.jsx`, `client/src/slices/authSlice.js` |
| Medium | Account deletion | Implemented, rollout pending | Deletion removes the account, profile, enrollments, and course progress in one transaction. The API rejects further requests from a deleted account. | `Server/controllers/Profile.js`, `Server/middlewares/auth.js` |
| Medium | Enrollment progress | Implemented, rollout pending | Courses with no recorded completions show zero percent. Progress counts distinct lecture IDs that belong to the current course. | `Server/controllers/Profile.js` |

## Mobile Header

| Priority | Area | Status | Issue | Fix |
|---|---|---|---|---|
| Medium | Responsive navigation | Fixed | On mobile, the menu button did nothing and login/signup plus navigation were hidden. | Added a functional mobile menu containing navigation, catalog links, cart/dashboard, and login/signup actions. |

The mobile fix is in `client/src/components/common/NavBar.jsx`.

## Configuration and Dependencies

- Production CORS allows the configured frontend origin. Authentication validates Bearer headers and uses the account and role stored in MongoDB. OTP, password, and raw request logging were removed from the affected flows.
- Compose uses a single-node MongoDB replica set and waits for an elected primary and a healthy backend. Nginx serves direct SPA routes.
- Both apps use Node.js 22.12 or later. Vite replaces Create React App while retaining `npm start`, `npm run build`, the `build/` output directory, and the `REACT_APP_BASE_URL` setting. The runtime dependency upgrades include Mongoose 9 and React Router 7.
- Both clean npm audits report zero advisories, including development dependencies.

## Production rollout

- Set `NODE_ENV=production`, `CLIENT_URL=https://codebud-frontend.vercel.app`, `MONGODB_URL`, the Brevo API key, and the Razorpay credentials on Render. Set `BREVO_SENDER_EMAIL` if the account uses a different verified sender. On Vercel, keep `REACT_APP_BASE_URL` pointed at the deployed API and use the `client` project root.
- Verify MongoDB transaction support and the unique email, order ID, and payment ID indexes. Resolve any existing duplicate user emails before creating the unique email index.
- Reconcile orders started by the old checkout before switching verification. Reset links issued by the old code must be requested again.
- Run a Razorpay test-mode checkout and verify signup and password reset with a controlled inbox after deployment.

## Validation Status

- Course access HTTP checks passed against local MongoDB, covering public catalog details, enrolled playback, owner draft access, denied access, and draft checkout rejection. Checkout used a simulated Razorpay client.
- Review and course-progress HTTP checks passed against a disposable MongoDB replica set. They covered identity binding, enrollment, cross-course lecture IDs, and concurrent submissions. Review creation requires a transaction-capable deployment database.
- Course mutation HTTP checks passed with two instructors, a student, and anonymous requests against local MongoDB. The checks covered cross-course IDs, allowed edits and deletions, and multipart uploads with simulated Cloudinary responses.
- Payment verification passed against a disposable MongoDB replica set with simulated Razorpay and email responses. Checks covered order binding, concurrent retries, rollback, preserved progress, unique indexes, and email failure after commit.
- Local HTTP checks passed for OTP delivery and replay protection, signup roles, password-reset expiry and single use, account deletion, and production CORS. Brevo send responses were simulated.
- Frontend production build, server syntax checks, and an isolated Docker Compose smoke test passed. The Docker check covered a healthy replica set and backend, plus a direct password-reset URL through Nginx.
- Production checkout and email delivery still need verification after rollout.
