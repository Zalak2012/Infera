# TESTING.md

Terms are defined in [`UBIQUITOUS_LANGUAGE.md`](UBIQUITOUS_LANGUAGE.md). The five rules are the ones in [`DESIGN.md`](DESIGN.md).

**Run:** `cd backend && npm install && npm test` (Jest + Supertest, 56 tests in 5 files, no database or internet needed).

**How the tests work:** the real Express routers, the real auth middleware and the real SM-2 code run. The Mongoose models and the email sender are replaced by mocks. This makes the tests fast and repeatable, but it also means **no test talks to a real MongoDB** (see "What the tests cannot see").

## Rule table

| Rule | Test file:line | If untested, what stops you |
|---|---|---|
| **1. Reviews follow SM-2** | `backend/__tests__/srsAlgorithm.test.js:12` (first pass = 1 day), `:18` (second = 3 days), `:25` (third = round(3 × Easiness Factor)), `:33` (fail resets), `:40` (Easiness Factor floor 1.3), `:57` (invalid Quality throws); route level `backend/__tests__/srsRoutes.test.js:87` (bad Quality gives 400), `:93`, `:105` (Card fields and Card Status after a Review) | Tested. Nothing is untested here except the exact Next Review Date across daylight-saving changes (`setDate` is used; the test at `srsAlgorithm.test.js:49` allows ±1% of a day). |
| **2. A User can only see or change their own Cards** | `backend/__tests__/srsRoutes.test.js:45` (Review by path), `:52` (Review by body), `:59` (Card stats), `:65` (suspend), `:73` (owner is allowed) | Tested for the four routes that take a Card id. **Not covered:** `POST /create-card` and `GET /due-cards` take no Card id; they scope by `req.user.id`, and only `due-cards` has a test (`srsRoutes.test.js:125`). Nothing stops a future Card route from skipping `findOwnedCard`; only code review does. |
| **3. Writing progress needs a valid Token** | `backend/__tests__/authMiddleware.test.js:18` (none), `:24` (garbage), `:30` (wrong secret), `:36` (old fallback secret), `:42` (expired), `:47` (valid), `:54` (no secret configured); `backend/__tests__/protectedRoutes.test.js:27` (six routes with no Token), `:40` (forged Token), `:47` (valid Token writes only for that User) | Mostly tested. **Not covered:** the 401 for `POST /srs/create-card`, `GET /srs/stats`, `GET /srs/cards-by-status` and `GET /srs/due-cards` (they share the same `auth` middleware that is tested directly, so a missing `auth` argument on one of those routes would not be caught). Also not covered: `routes/questionRoutes.js` and `routes/dsaRoutes.js` read the Token with their own copy of the check (`getUser`), not `authMiddleware`; only the "no Token" case is tested there. |
| **4. Passwords never stored or returned in plain text** | `backend/__tests__/authRoutes.test.js:27` (register stores a bcrypt hash), `:89` (reset stores a hash); `backend/__tests__/protectedRoutes.test.js:56` (Profile excludes password, **weak, see below**) | Partly tested. The write side is tested properly. The "never returned" side is only tested for the Profile query, and weakly. Login and register responses are built field by field (`authRoutes.js:27`, `:51`), which is what actually stops a leak; no test would fail if someone changed that to return the whole user. |
| **5. Password reset needs a valid, unexpired, single-use OTP** | `backend/__tests__/authRoutes.test.js:64` (new OTP replaces old, is 6 digits, is emailed), `:75` (wrong OTP changes nothing), `:82` (no OTP / expired gives 400), `:89` (right OTP changes password and deletes the OTP), `:101` (expiry setting, **weak**) | Partly tested. **Not tested:** that MongoDB really deletes the OTP after 10 minutes (needs a real database and a clock); `POST /verify-otp` (`authRoutes.js:85`) has no test. **Known gaps in the rule itself, not just the tests:** there is no limit on wrong guesses (a 6-digit OTP can be brute-forced), the OTP is made with `Math.random`, and `forgot-password` answers "No account found" (`authRoutes.js:65`), which reveals whether an email is registered. |

## One line each

- **How many of the five rules are tested:** 5 of 5 have at least one test, but only Rules 1 and 2 are covered all the way through; Rules 3, 4 and 5 are covered partly, and the gaps are listed above.
- **One test I would call weak:** `backend/__tests__/authRoutes.test.js:101`, "OtpToken schema is configured to expire after 600 seconds". It only reads a configuration value from the Mongoose schema (`models/OtpToken.js:6`). It would pass even if MongoDB's expiry index was never created, and it would fail if someone changed the value for a good reason. It does not prove that an expired OTP stops working; the test at `:82` only proves that a **missing** OTP is refused. A similar, smaller weakness is `backend/__tests__/protectedRoutes.test.js:56`: the mocked User has no password, so it can only check that the query asks for `-password`, not that a password is absent from the response.

## How I know the tests assert something

For the three rules a mistake would hurt most, I broke the code on purpose and ran the tests:

| Deliberate break | Result |
|---|---|
| `findOwnedCard` returned the Card without the owner check (`routes/srs.js:283`) | 4 tests in `srsRoutes.test.js` failed |
| Easiness Factor floor lowered from 1.3 to 1.0 (`utils/srsAlgorithm.js:20`) | `srsAlgorithm.test.js:40` failed |
| OTP not deleted after a successful reset (`routes/authRoutes.js:115`) | `authRoutes.test.js:89` failed |

## What the tests cannot see

- **No real database.** Queries such as `$addToSet`, `$pull`, `populate`, the unique indexes and the TTL expiry are never executed. A typo in a query would pass these tests.
- **No frontend tests.** React pages (`frontend/src`) have none. Rules are enforced by the backend, so this does not affect the five rules, but it does mean the UI can break unnoticed.
- **No test of the SendGrid call** (`backend/utils/mailer.js`); it is mocked everywhere.
- **No test of MCQ answer checking** (`routes/mcqRoutes.js:98`). It is not one of the five rules, but it is core behaviour. (There is also a likely bug at `mcqRoutes.js:109` and `:114`: `questionId` comes from the URL as a string, and is compared with `includes` against a list of numbers, so the "already attempted" check may never match.)
- **No test of the seed scripts.**

A low count costs less than tests that assert nothing, so this file lists what is not covered rather than padding the number.
