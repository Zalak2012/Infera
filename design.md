# SOLID Principles in Smart Interview Preparation Platform (Infera)

## Quick Summary Table

| Principle | Where Used (Key Files) | What It Does | Why It Is Used |
| :--- | :--- | :--- | :--- |
| **S — Single Responsibility (SRP)** | `backend/config/db.js`, `backend/middleware/authMiddleware.js`, `backend/utils/mailer.js`, `backend/utils/srsAlgorithm.js`, `backend/models/*.js`, `backend/routes/*.js`, `frontend/src/config.js`, `frontend/src/App.jsx`, `frontend/src/components/Navbar.jsx`, `frontend/src/pages/ForgotPassword.jsx`, `frontend/src/pages/Profile.jsx`, `frontend/src/components/SRS/SRSPractice.jsx`, `SRSStats.jsx` | Splits DB connection, auth verification, email sending, SM-2 math, schemas, routes, routing, and UI subcomponents into separate focused units. | Changes to one concern (e.g., changing email provider or UI styling) don't risk breaking unrelated logic (like SM-2 math or auth). |
| **O — Open/Closed (OCP)** | `backend/server.js`, `backend/routes/mcqRoutes.js`, `profileRoutes.js`, `srs.js`, `questionRoutes.js`, `dsaRoutes.js`, `backend/utils/mailer.js`, `frontend/src/pages/Profile.jsx`, `DSA.jsx`, `ForgotPassword.jsx` | Extends routes via Express middleware & router mounting; extends filters, colors, and email transports via configuration maps and modular handlers. | New features (like adding a route, category, topic color, or mail transport) can be added without rewriting existing core code. |
| **L — Liskov Substitution (LSP)** | `backend/models/*.js`, `backend/middleware/authMiddleware.js`, `questionRoutes.js`, `dsaRoutes.js`, `backend/utils/mailer.js` | All Mongoose models share the same `Model` interface; middlewares share `(req, res, next)`; mailers (`sendViaGmailApi` / `sendViaGmailSmtp`) share the same async contract. | Any Mongoose model, Express middleware, or mail transport can be swapped or invoked uniformly without breaking callers. |
| **I — Interface Segregation (ISP)** | `backend/routes/srs.js`, `mcqRoutes.js`, `profileRoutes.js`, `questionRoutes.js`, `dsaRoutes.js`, `frontend/src/pages/ForgotPassword.jsx`, `Profile.jsx` | Exposes small focused endpoints, projects only needed DB fields via `.select(...)`, separates strict vs optional auth guards, and passes minimal props to UI subcomponents. | Avoids over-fetching heavy fields (answers, solutions, password hashes) and keeps components/endpoints decoupled from data they don't use. |
| **D — Dependency Inversion (DIP)** | `backend/routes/authRoutes.js` → `utils/mailer.js`, `backend/routes/srs.js` → `utils/srsAlgorithm.js`, `backend/config/db.js`, `frontend/src/config.js` → all pages | High-level routes and UI pages depend on small abstractions (`sendOTPEmail`, `calculateNextReview`, `API_BASE`, `process.env`) instead of hardcoded implementations or URLs. | Allows swapping SendGrid for Gmail API, local MongoDB for Atlas, or `localhost` for Render without modifying business logic across files. |

---

## Detailed Explanation of Each Principle

---

### 1. Single Responsibility Principle (SRP)
> *"A module, component, or function should have one, and only one, reason to change."*

#### Where & How It Is Used

1. **Backend Infrastructure & Utilities:**
   * **`backend/config/db.js`**: Handles **only** MongoDB connection logic (`connectDB`) and local fallback when Atlas is unreachable.
   * **`backend/server.js`**: Acts **only** as the Express bootstrapper — loads `dotenv`, enables `cors` and `express.json()`, connects the DB, and mounts the 6 route groups (`/api/auth`, `/api/questions`, `/api/dsa`, `/api/profile`, `/api/mcq`, `/api/srs`).
   * **`backend/middleware/authMiddleware.js`**: Handles **only** JWT extraction from `Authorization: Bearer <token>` and token verification.
   * **`backend/utils/mailer.js`**: Handles **only** email delivery (`getGmailAccessToken`, `sendViaGmailApi`, `sendViaGmailSmtp`, `sendMail`, `sendOTPEmail`). It knows nothing about users, OTP database storage, or HTTP responses.
   * **`backend/utils/srsAlgorithm.js`**: Contains **only** pure SuperMemo SM-2 math (`calculateNextReview`, `getCardStatus`). It does not touch MongoDB or Express `req`/`res`.

2. **Backend Models, Data & Seeders:**
   * Each file in `backend/models/` defines a single entity schema:
     * `User.js` (user credentials + progress arrays + SRS summary)
     * `OtpToken.js` (temporary 10-minute OTP token with TTL index)
     * `InterviewQuestion.js` (Q&A entity)
     * `DSAQuestion.js` (DSA problem + solution + complexity entity)
     * `MCQQuestion.js` (MCQ options + explanation entity)
     * `SRSCard.js` (user-question flashcard scheduling + review history)
   * Static datasets (`backend/data/questionsData.js`, `dsaData.js`, `mcqData.js`) are separated from seeding scripts (`seedQuestions.js`, `seedDSA.js`, `seedMCQ.js`) and from runtime routes.

3. **Backend Routes:**
   * Each route file in `backend/routes/` owns a single domain:
     * `authRoutes.js` (register, login, OTP password reset)
     * `questionRoutes.js` (interview Q&A + seen tracking)
     * `dsaRoutes.js` (DSA problems + seen/solved tracking)
     * `mcqRoutes.js` (MCQ fetching + answer evaluation)
     * `profileRoutes.js` (cross-module analytics aggregation)
     * `srs.js` (flashcard creation, review submission, due queue, SRS stats)

4. **Frontend Modules & Subcomponents:**
   * **`frontend/src/config.js`**: Isolates `API_BASE` configuration in one file.
   * **`frontend/src/App.jsx`**: Handles only client-side route mapping (`BrowserRouter`, `Routes`, `Route`).
   * **`frontend/src/components/Navbar.jsx`**: Handles only top navigation links and logout cleanup.
   * **`frontend/src/pages/ForgotPassword.jsx`**: Splits the 3-step recovery flow into four focused subcomponents: `StepEmail`, `StepOTP`, `StepNewPassword`, and `StepIndicator`, coordinated by `ForgotPassword`.
   * **`frontend/src/pages/Profile.jsx`**: Extracts `ProgressBar` (and `StatCard`) as dedicated display components instead of repeating progress-bar JSX inline across Questions, DSA, and MCQs.
   * **`frontend/src/components/SRS/`**: Separates interactive flashcard practice (`SRSPractice.jsx`) from retention analytics (`SRSStats.jsx`).

#### Why It Is Used
* Prevents "God files" where database queries, SM-2 formulas, email formatting, and UI markup are tangled together.
* Made it possible to switch `backend/utils/mailer.js` from SendGrid to Gmail API without touching `authRoutes.js` or `ForgotPassword.jsx`.
* Allows multiple team members (Aayushi, Zalak, Khushi) to work on separate modules in parallel with minimal merge conflicts.

---

### 2. Open/Closed Principle (OCP)
> *"Software entities should be open for extension, but closed for modification."*

#### Where & How It Is Used

1. **Middleware & Router Composition (`backend/server.js`, `mcqRoutes.js`, `profileRoutes.js`, `srs.js`):**
   * `server.js` mounts feature routers with `app.use("/api/...", router)`. Adding a new feature module only requires creating a new router file and mounting it—existing routes remain untouched.
   * Protected routes attach `authMiddleware` directly in the route signature (`router.post("/submit-answer/:questionId", authMiddleware, ...)`, `router.get("/", authMiddleware, ...)`). Authentication behavior is plugged in around handlers without modifying handler internals.

2. **Dynamic Query Filtering (`backend/routes/questionRoutes.js`, `dsaRoutes.js`):**
   * Both `GET /api/questions` and `GET /api/dsa` build a `filter` object dynamically from `req.query` (`category`, `difficulty`, `tags`, `topic`). Adding a new filterable field requires adding a property check rather than duplicating routes.

3. **Data-Driven Configuration Maps (`frontend/src/pages/Profile.jsx`, `DSA.jsx`):**
   * `CATEGORY_COLORS`, `MCQ_COLORS`, `TOPIC_COLORS`, and `DIFFICULTY_COLORS` map category/topic/difficulty names to colors. Adding a new topic or category extends the UI automatically without modifying rendering conditionals (`if/else`).

4. **Extensible Mail Transport (`backend/utils/mailer.js`):**
   * `sendMail` checks environment configuration and routes to either `sendViaGmailApi` (OAuth2 HTTPS) or `sendViaGmailSmtp` (Nodemailer fallback). Extending `mailer.js` with another provider only adds a transport helper inside `mailer.js` while `sendOTPEmail` and `authRoutes.js` remain closed to modification.

#### Why It Is Used
* Keeps existing tested code stable while supporting new features, categories, security guards, or email transports.

---

### 3. Liskov Substitution Principle (LSP)
> *"Objects or modules adhering to a common contract should be replaceable with one another without breaking the program."*

#### Where & How It Is Used

*(Note: Because this codebase uses functional JS/React instead of custom class inheritance, LSP applies to **shared behavioral contracts** rather than `class B extends A`.)*

1. **Mongoose Model Contract (`backend/models/*.js`):**
   * All six models (`User`, `InterviewQuestion`, `DSAQuestion`, `MCQQuestion`, `SRSCard`, `OtpToken`) conform to the Mongoose `Model` contract. Database scripts and routes interact with all of them uniformly using `.find()`, `.findOne()`, `.findById()`, `.deleteMany()`, `.insertMany()`, and `.countDocuments()`.

2. **Express Middleware Contract (`backend/middleware/authMiddleware.js`, `questionRoutes.js`, `dsaRoutes.js`):**
   * Both `authMiddleware` and `getUser` implement Express's `(req, res, next)` middleware contract. Any route can plug in either middleware seamlessly depending on whether login is mandatory or optional.

3. **Interchangeable Mail Transports (`backend/utils/mailer.js`):**
   * Both `sendViaGmailApi({ to, subject, html })` and `sendViaGmailSmtp({ to, subject, html, text })` fulfill the same async Promise contract expected by `sendMail`. `sendOTPEmail` behaves identically regardless of which transport runs underneath.

#### Why It Is Used
* Ensures uniform behavior when swapping implementations (e.g., local SMTP vs Render HTTPS Gmail API) or querying different MongoDB collections.

---

### 4. Interface Segregation Principle (ISP)
> *"Clients should not be forced to depend on interfaces or data they do not use."*

#### Where & How It Is Used

1. **Granular, Purpose-Specific API Endpoints:**
   * **`backend/routes/srs.js`**: Splits SRS access into focused endpoints instead of one giant payload:
     * `GET /api/srs/due-cards` — returns only cards due for practice (`nextReviewDate <= now`).
     * `GET /api/srs/stats` — returns only aggregate counts & average easiness factor for `SRSStats.jsx`.
     * `GET /api/srs/stats/:cardId` — returns review history for a single card.
   * **`backend/routes/mcqRoutes.js`**: Separates `GET /meta/categories` (just category counts for dropdowns) from `GET /all`, `/category/:category`, and `/difficulty/:difficulty`.

2. **Selective Database Projections with `.select(...)`:**
   * **`backend/routes/profileRoutes.js`**:
     * `User.findById(userId).select("-password")` — strips the sensitive password hash before building the profile response.
     * `InterviewQuestion.find().select("questionNumber category")`, `DSAQuestion.find().select("dsaNumber topic")`, and `MCQQuestion.find().select("questionId category")` — fetches only the two fields needed to compute analytics, avoiding large `answer`, `solution`, and `explanation` text fields.

3. **Segregated Auth Guards (`authMiddleware` vs `getUser`):**
   * Public/browse endpoints (`GET /api/questions`, `GET /api/dsa`) use lightweight `getUser`, which does not block unauthenticated requests.
   * Write/personal endpoints (`/api/srs/*`, `/api/profile`, `/api/mcq/submit-answer/:questionId`) use strict `authMiddleware`, which rejects missing/invalid tokens with `401`.

4. **Minimal Component Props on the Frontend:**
   * In `frontend/src/pages/ForgotPassword.jsx`, `StepEmail` only receives `{ onNext }`, `StepOTP` only receives `{ email, onNext }`, `StepNewPassword` only receives `{ email, otp, onDone }`, and `StepIndicator` only receives `{ current }`.
   * In `frontend/src/pages/Profile.jsx`, `ProgressBar` only receives `{ seen, solved, total, color }`.

#### Why It Is Used
* Reduces network payload size and MongoDB memory overhead (especially important for DSA solutions and Interview Q&A answers).
* Protects sensitive fields like `password` hashes and keeps React components decoupled and easy to reuse.

---

### 5. Dependency Inversion Principle (DIP)
> *"High-level modules should not depend on low-level implementation details; both should depend on abstractions."*

#### Where & How It Is Used

1. **Auth Business Logic Decoupled from Email Provider (`authRoutes.js` → `utils/mailer.js`):**
   * `authRoutes.js` (high-level forgot-password flow) calls `await sendOTPEmail(cleanEmail, otp)` — an abstract function signature.
   * It does **not** import `nodemailer`, SendGrid, or `oauth2.googleapis.com` directly. Because of this, migrating from SendGrid to Gmail OAuth2 API happened entirely inside `utils/mailer.js` without changing the auth flow logic.

2. **SRS Route Handlers Decoupled from SM-2 Math (`routes/srs.js` → `utils/srsAlgorithm.js`):**
   * `srs.js` (HTTP & persistence layer) calls `calculateNextReview(srsCard, quality)` instead of embedding SM-2 equations inside Express routes.
   * The algorithm can be tuned or replaced (e.g., SM-2 → FSRS) behind the `calculateNextReview` contract without rewriting Express routes or Mongoose persistence.

3. **Environment-Injected Infrastructure (`process.env` & `frontend/src/config.js`):**
   * **Backend:** `db.js` depends on `process.env.MONGO_URI`, `authMiddleware.js` / `authRoutes.js` depend on `process.env.JWT_SECRET`, and `mailer.js` depends on `process.env.GMAIL_*` / `MAIL_*`. The code does not hardcode production credentials or local DB instances.
   * **Frontend:** Every page (`Login.jsx`, `Register.jsx`, `ForgotPassword.jsx`, `Questions.jsx`, `DSA.jsx`, `QuizPage.jsx`, `Dashboard.jsx`, `Profile.jsx`, `SRSPractice.jsx`, `SRSStats.jsx`) imports `API_BASE` from `frontend/src/config.js` (`process.env.REACT_APP_API_URL || "http://localhost:5000"`), inverting URL dependency so the exact same frontend code runs locally and on Vercel + Render.

#### Why It Is Used
* Makes deployment across environments (local machine → Render + Vercel + MongoDB Atlas) possible via environment variables alone.
* Keeps business workflows resilient when low-level services (email provider, database host, scheduling formula) change.

