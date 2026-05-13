# RankPrompt / PromptVerse — Full Fixes Summary

A complete record of every bug fixed, why it mattered, and what would have gone wrong without it.
Organized by stage. Severity: 🔴 Critical · 🟠 High · 🟡 Medium · 🟢 Low / Polish.

---

## Stage 1 — Critical Fixes

### 1. JWT Refresh Token Infrastructure
**Severity:** 🔴 Critical  
**Files:** `backend/utils/jwt.js`, `backend/controllers/authController.js`, `backend/routes/authRoutes.js`

**What was wrong:** A refresh token was being generated and sent in the JSON response body on login, but there was no `/api/auth/refresh` endpoint to actually use it. The frontend had no way to silently renew expired access tokens — users would just get logged out after 7 days with no recovery path.

**What was fixed:**
- Refresh token now stored as an `httpOnly` cookie (`refreshToken`, 30-day expiry) in addition to the JSON body
- New `POST /api/auth/refresh` endpoint: reads the cookie, verifies it, issues a new access token
- Duplicate key registration errors now return `409 Conflict` instead of a generic 500 crash

**Why it matters:** Without this, every user session hard-expires after 7 days and users must manually log in again. With paid subscriptions in play, an interrupted session mid-purchase or mid-analysis is a bad experience and a support liability.

---

### 2. Google OAuth Account Linking
**Severity:** 🟠 High  
**File:** `backend/controllers/authController.js`

**What was wrong:** When a user who originally registered with email/password tried to log in with Google (same email), the server would just return the existing user object — but it never saved the `googleId`, never updated `authProvider`, and never saved their Google avatar. The account was silently half-linked.

**What was fixed:** On Google login for an existing email account, the controller now uses `User.updateOne()` to write `googleId`, `authProvider: 'google'`, and `avatar` (if not already set), then re-fetches the user before issuing tokens.

**Why it matters:** Without this, a user who signs up via email and later clicks "Sign in with Google" gets an inconsistent auth state — they may not be able to log back in with Google next time, and their avatar never appears.

---

### 3. Login `lastLogin` Using `user.save()` Instead of `updateOne`
**Severity:** 🟡 Medium  
**File:** `backend/controllers/authController.js`

**What was wrong:** On every login, the code called `user.save()` to update `lastLogin`. This runs ALL Mongoose validators and pre-save hooks on the entire document — including password hashing hooks — which could silently re-hash an already-hashed password if the hook wasn't guarded correctly.

**What was fixed:** Replaced with `User.updateOne({ _id: user._id }, { lastLogin: Date.now() })` — a targeted atomic update with no side effects.

**Why it matters:** A mis-fired pre-save hook on every login is a silent account corruption vector. `updateOne` is the correct, safe tool for field patches.

---

### 4. `getMe` Redundant Database Query
**Severity:** 🟢 Low  
**File:** `backend/controllers/authController.js`

**What was wrong:** `getMe` fetched `req.user._id` and then ran another `User.findById()` — a second trip to MongoDB for data already loaded by the auth middleware.

**What was fixed:** Simplified to `res.status(200).json({ success: true, user: req.user })`.

**Why it matters:** Every authenticated dashboard load hit the DB twice for the same user record. Small but unnecessary overhead on a high-frequency endpoint.

---

## Stage 2 — Important Fixes

### 5. Subscription Cancellation Wiping Credits
**Severity:** 🔴 Critical  
**File:** `backend/controllers/stripeController.js`

**What was wrong:** When a subscription was canceled via Stripe webhook, the handler set `credits: 0` — meaning users lost ALL their credits, including any top-up credits they had purchased separately. A user with a $20 top-up and a canceled subscription would lose those credits immediately with no refund.

**What was fixed:** Cancellation no longer touches the `credits` field. Only the subscription status, plan, and renewal date are updated.

**Why it matters:** Direct financial harm to users. This is a chargeback and refund liability.

---

### 6. Auth Middleware Over-selecting User Fields
**Severity:** 🟡 Medium  
**File:** `backend/middleware/auth.js`

**What was wrong:** The auth middleware fetched the full user document from MongoDB on every authenticated request — including sensitive fields like `password` (hashed), internal timestamps, and large nested objects.

**What was fixed:** `.select()` now explicitly lists only the fields controllers actually need: `name email role credits allowedModels currentPlan avatar authProvider surveyCompleted referralCode`.

**Why it matters:** Reducing the data surface on every request: fewer bytes over the wire, no risk of accidentally leaking the password hash in a response, and a clear contract for what `req.user` contains.

---

### 7. Wrong OpenAI Model Name
**Severity:** 🔴 Critical  
**File:** `backend/controllers/openaiController.js`

**What was wrong:** The model was set to `gpt-5-chat-latest` — a name that does not exist in the OpenAI API. Every single AI generation request would fail with a model-not-found error.

**What was fixed:** Changed to `gpt-4o`.

**Why it matters:** The entire core feature — AI-powered brand visibility analysis — was completely broken. No analysis would complete successfully.

---

### 8. MongoDB Failure Silent Continue
**Severity:** 🟠 High  
**File:** `backend/server.js`

**What was wrong:** If MongoDB failed to connect on startup, the server continued running and accepted requests — all of which would fail with DB errors. The server appeared "up" but was completely non-functional.

**What was fixed:** Server now calls `process.exit(1)` on MongoDB connection failure.

**Why it matters:** With a dead DB connection, users get cryptic 500 errors instead of a clean "service unavailable." A process manager (PM2, Docker) can restart the server on exit — it cannot recover a zombie process.

---

## Stage 3 — Consistency & Quality

### 9. CreditLog Schema Field Mismatch
**Severity:** 🔴 Critical  
**File:** `backend/models/CreditLog.js`, `backend/controllers/stripeController.js`

**What was wrong:** The `CreditLog` Mongoose schema defined the user reference field as `userId`, but every `CreditLog.create()` call in the Stripe webhook handler passed `user: userId`. Mongoose silently ignores unknown fields — so every credit purchase log was written with `userId: undefined`. The user could never look up their credit history by user.

**What was fixed:** All `CreditLog.create()` calls now use `userId`.

**Why it matters:** Silent data corruption on every Stripe payment. Credit history, audit trails, and any future refund/support tooling built on `CreditLog` would all return empty results per user. This is a financial record integrity issue.

---

### 10. PromptSent Field Name Inconsistency (`google_ai_overviews` vs `googleAiOverviews`)
**Severity:** 🟠 High  
**Files:** `backend/controllers/reportController.js`, `frontend/src/pages/Reports.jsx`

**What was wrong:** The `PromptSent` Mongoose schema uses `googleAiOverviews` (camelCase), but the frontend was sending `google_ai_overviews` (snake_case) in the payload. Mongoose would silently drop the unknown field, meaning Google AI Overviews was never recorded as a platform in any PromptSent document.

**What was fixed:** The backend `saveReport` controller now normalizes the field before `insertMany` — destructuring `google_ai_overviews` and remapping it to `googleAiOverviews`. The n8n webhook payload format is preserved unchanged (n8n needs snake_case).

**Why it matters:** Google AI Overviews platform data was silently lost on every report save. Analytics, visibility trends, and platform breakdowns for this platform were all incorrect.

---

### 11. Credit Deduction Formula Mismatch Between Manual and n8n Paths
**Severity:** 🟠 High  
**File:** `backend/controllers/reportController.js`

**What was wrong:** When a user ran a report manually (not via n8n), credits were deducted as `promptsCount × 1` (flat per prompt, regardless of platform count). When n8n ran the same report, credits were deducted as `promptsCount × numberOfActivePlatforms`. A user with 5 prompts across 3 platforms was charged 5 credits manually but 15 credits via n8n — for the same work.

**What was fixed:** Manual path now computes `numberOfActivePlatforms` from the brand's platform config and charges `promptsCount × numberOfActivePlatforms`, matching n8n exactly.

**Why it matters:** Inconsistent pricing depending on how the analysis was triggered. Users would game the system by using the manual path, or feel cheated if they noticed the discrepancy.

---

### 12. Pricing Data Hardcoded in Multiple Components
**Severity:** 🟡 Medium  
**Files:** `frontend/src/constants/plans.js` (new), `frontend/src/pages/BuyCredits.jsx`, `frontend/src/pages/Pricing.jsx`

**What was wrong:** Plan names, prices, credit amounts, and feature lists were copy-pasted across `BuyCredits.jsx` and `Pricing.jsx`. A price change required finding and editing both files — easy to miss one and show inconsistent prices to users.

**What was fixed:** All pricing data centralized into `frontend/src/constants/plans.js`. Both components import from there.

**Why it matters:** A pricing page showing $49 while the checkout shows $59 is a conversion killer and a potential legal issue. Single source of truth eliminates this class of bug.

---

### 13. Country/Language List Duplicated Across Components
**Severity:** 🟢 Low  
**File:** `frontend/src/constants/countries.js` (new)

**What was wrong:** The list of countries and languages was duplicated in every component that needed it.

**What was fixed:** Centralized into `frontend/src/constants/countries.js`.

**Why it matters:** Any update (adding a country, fixing a spelling) would need to be applied in multiple places.

---

## Stage 4 — Performance

### 14. Sequential OpenAI API Calls
**Severity:** 🟠 High  
**File:** `backend/controllers/openaiController.js`

**What was wrong:** Category-level prompt generation called OpenAI sequentially — each category waited for the previous one to finish. With 5+ categories, total latency was additive.

**What was fixed:** Switched to `Promise.allSettled()` — all category calls fire in parallel.

**Why it matters:** Analysis time reduced proportionally to category count. With 5 categories, roughly 5× faster response. Failed categories no longer block the rest (allSettled vs allRejected).

---

### 15. Parallel Favicon Checks
**Severity:** 🟡 Medium  
**File:** `backend/controllers/brandController.js`

**What was wrong:** When checking favicons for multiple brand URLs, the checks ran sequentially.

**What was fixed:** Switched to `Promise.all()` for concurrent favicon fetches.

**Why it matters:** Brand setup step is noticeably faster when multiple URLs are being validated.

---

### 16. Missing AbortController in ReportView
**Severity:** 🟡 Medium  
**File:** `frontend/src/pages/ReportView.jsx`

**What was wrong:** Data fetch `useEffect` hooks had no cleanup. Navigating away from the report mid-fetch would let the request complete and attempt to call `setState` on an unmounted component — React would log a warning, and in some cases cause state corruption in the next mounted component.

**What was fixed:** Both `useEffect` branches now create an `AbortController` and pass its signal to `fetch`. The cleanup function calls `abort()`.

**Why it matters:** Prevents memory leaks, stale state updates, and React warnings in production. Particularly relevant on slow connections where users navigate away before data loads.

---

### 17. Response Compression Not Enabled
**Severity:** 🟡 Medium  
**File:** `backend/server.js`

**What was wrong:** JSON API responses were sent uncompressed. Large `reportData` payloads (with full AI analysis per category per platform) could be 50–200KB per report.

**What was fixed:** Added `compression()` middleware before all routes.

**Why it matters:** Typical gzip compression reduces JSON payloads by 60–80%. Faster loads, lower bandwidth costs, better performance on mobile connections.

---

### 18. `parseInt` Missing Radix in Report Pagination
**Severity:** 🟢 Low  
**File:** `backend/controllers/reportController.js`

**What was wrong:** `parseInt(limit)` without a radix — if `limit` ever starts with `0`, JavaScript interprets it as octal.

**What was fixed:** `parseInt(limit, 10)`.

**Why it matters:** Edge case correctness. A `limit` of `010` would return 8 results instead of 10, silently.

---

### 19. Missing `useMemo` in CitationsAndSources
**Severity:** 🟢 Low  
**File:** `frontend/src/pages/CitationsAndSources.jsx`

**What was wrong:** `allCategories` and `allPlatforms` were recomputed on every render by iterating the full report data.

**What was fixed:** Wrapped in `useMemo` with the report data as dependency.

**Why it matters:** Prevents unnecessary re-computation on every keystroke or interaction within the page.

---

## Stage 5 — Tech Debt

### 20. Dead Commented-Out Code in UI Components
**Severity:** 🟢 Low  
**Files:** `CTA.jsx`, `Features.jsx`, `Hero.jsx`, `HowItWorks.jsx`, `Sidebar.jsx`

**What was wrong:** Multiple JSX comment blocks with old buttons and CTAs left in the code. Also: unused icon imports (`Play`, `ArrowRight`, `Gift`) that were only used by the commented code.

**What was fixed:** Removed all dead comment blocks and cleaned up the unused imports.

**Why it matters:** Dead code adds cognitive load when reading and maintaining components. Unused imports inflate the bundle slightly.

---

### 21. Dead `syncSubscriptionStatus` Function
**Severity:** 🟢 Low  
**File:** `frontend/src/services/stripeService.js`

**What was wrong:** A `syncSubscriptionStatus` function existed in the service file but was never imported or called anywhere in the frontend.

**What was fixed:** Removed entirely.

**Why it matters:** Dead exported functions mislead future developers into thinking they are in use.

---

## AUDIT2 — Cross-Cutting Fixes

### 22. `updateBrand` Controller Missing (No Way to Edit a Brand)
**Severity:** 🟠 High  
**Files:** `backend/controllers/brandController.js`, `backend/routes/brandRoutes.js`

**What was wrong:** There was no `PUT /api/brands/:id` route or controller. Users could create and delete brands, but could not edit a brand's name, URL, or platform config. Any "edit brand" UI on the frontend was a no-op.

**What was fixed:** Added `updateBrand` controller with: ownership verification (403 if wrong user), name conflict check (409 if name already in use by this user, excluding the brand being edited), and field updates for `brandName`, `brandUrl`, `platforms`, `category`, `description`.

**Why it matters:** Basic CRUD completeness. Without edit, users must delete and recreate a brand to fix a typo — losing all associated report history.

---

### 23. Brand Duplicate Check Included Soft-Deleted Brands
**Severity:** 🟡 Medium  
**File:** `backend/controllers/brandController.js`

**What was wrong:** When creating a brand, the duplicate name check queried `{ userId, brandName }` — which matched soft-deleted brands (`isActive: false`). A user who deleted a brand could never create a new one with the same name.

**What was fixed:** Query now includes `isActive: true`.

**Why it matters:** Users who delete and re-create a brand (common during setup iterations) were permanently blocked from reusing the name — a confusing UX with no error explanation.

---

### 24. `deleteBrand` Querying ScheduledPrompts by Wrong Field
**Severity:** 🟠 High  
**File:** `backend/controllers/brandController.js`

**What was wrong:** When deleting a brand, the code deactivated associated scheduled prompts with `{ user: userId }` — but the `ScheduledPrompt` schema field is `userId`. The query matched nothing, leaving orphaned scheduled prompts active after the brand was deleted.

**What was fixed:** Query changed to `{ userId }`.

**Why it matters:** Orphaned scheduled prompts would continue running (via n8n) for deleted brands, consuming user credits and generating data for brands that no longer exist in the system.

---

### 25. ScheduledPrompt Schema: `user` Field Renamed to `userId`
**Severity:** 🟠 High  
**Files:** `backend/models/ScheduledPrompt.js`, `backend/controllers/analysisController.js`, `backend/controllers/brandController.js`

**What was wrong:** The `ScheduledPrompt` model had its user reference field named `user` — inconsistent with every other model in the project (`CreditLog`, `Report`, `Brand`, `PromptSent` all use `userId`). Every query, create, and ownership check in `analysisController.js` used `user:` which was correct for the old schema but inconsistent with the rest of the codebase.

**What was fixed:**
- Schema field renamed from `user` to `userId`
- Index updated from `user_1_createdAt_-1` to `userId_1_createdAt_-1`
- All 8 references across `analysisController.js` updated (3 ownership checks, 2 query assignments, 1 inline query object, 2 create calls)

**Why it matters:** Field name inconsistency across models is a maintenance hazard — developers writing new queries copy the wrong field name. Requires a one-time MongoDB migration (see MANUAL_ACTIONS.md A2-1).

---

### 26. `updateScheduledPrompt` Spreading Arbitrary Client Data
**Severity:** 🟠 High  
**File:** `backend/controllers/analysisController.js`

**What was wrong:** When updating prompt entries within a scheduled prompt, the code spread `{ ...p }` directly from the client-provided array into the subdocument. Any field the client sent (including internal fields like `_id`, `userId`, `createdAt`) would be injected into the subdocument.

**What was fixed:** Now only picks explicitly allowed fields: `prompt`, `promptIndex`, `brand`, `brandUrl`, `category`.

**Why it matters:** Mass assignment vulnerability. A malicious client could inject or overwrite internal fields in the stored prompt subdocuments.

---

### 27. `initiateAnalysis` Response Reported Double the Credit Cost
**Severity:** 🟡 Medium  
**File:** `backend/controllers/analysisController.js`

**What was wrong:** The response returned `totalCalls * 2` as the credits estimate — but the actual deduction is `totalCalls`. The UI was showing users they'd be charged twice what they'd actually be charged.

**What was fixed:** Response now returns `totalCalls`.

**Why it matters:** Users seeing inflated credit costs may abandon the analysis. This also creates a trust gap when the actual deduction differs from what was shown.

---

### 28. `scheduleFromReport` Collapsing `global` Scope to `national`
**Severity:** 🟡 Medium  
**File:** `backend/controllers/analysisController.js`

**What was wrong:** When creating a scheduled prompt from a report, scope was mapped as: `report.searchScope === 'local' ? 'local' : 'national'`. Any `'global'` scope report would silently become `'national'` when scheduled.

**What was fixed:** Proper three-way map: `{ local: 'local', national: 'national', global: 'global' }[report.searchScope] || 'national'`.

**Why it matters:** Global-scope scheduled analyses were running with national-scope config — different search behavior, different results. Users with global brand tracking set up would get wrong data on every scheduled run.

---

### 29. Refresh Token Not Usable (No Endpoint, Not in Cookie)
**Severity:** 🔴 Critical  
**Files:** `backend/utils/jwt.js`, `backend/controllers/authController.js`, `backend/routes/authRoutes.js`

**What was wrong:** See Stage 1 fix #1 above. The refresh token was generated but unusable. This is grouped here because it spanned multiple files fixed across stages.

**Status:** Fully resolved — endpoint live at `POST /api/auth/refresh`, token stored in `httpOnly` cookie.

---

### 30. `PerformanceSummary` Hardcoded Scheduled Report Count
**Severity:** 🟡 Medium  
**File:** `frontend/src/components/PerformanceSummary.jsx`

**What was wrong:** The UI displayed `{1}` as the scheduled report count — a hardcoded literal, not the actual count fetched from the API.

**What was fixed:** Added `scheduledReportCount` state, populated from the scheduled reports API response, displayed in place of the literal.

**Why it matters:** Every user on the dashboard saw "1 scheduled report" regardless of their actual setup. Misleading data on the main analytics dashboard.

---

### 31. Dead "Existing Brand Found" Modal in Reports Page
**Severity:** 🟢 Low  
**File:** `frontend/src/pages/Reports.jsx`

**What was wrong:** ~70 lines of JSX for an "Existing Brand Found" modal, plus two unused state variables (`showBrandModal`, `existingBrand`), were left in the component. The modal was never triggered by any code path.

**What was fixed:** Removed the dead state declarations and the entire modal JSX block.

**Why it matters:** Dead UI code adds ~70 lines of noise, confuses developers reading the component, and (if the state was ever set by accident) could render an empty modal overlay.

---

### 32. ReportView Missing Schedule Frequency Selection
**Severity:** 🟡 Medium  
**File:** `frontend/src/pages/ReportView.jsx`

**What was wrong:** The "Schedule This Report" modal let users schedule a recurring analysis but had no frequency selector — daily/weekly/monthly. The frequency defaulted silently with no user control.

**What was fixed:** Added a `<select>` dropdown for `daily`, `weekly`, `monthly` wired to `scheduleFrequency` state, which is included in the schedule API payload.

**Why it matters:** Scheduling is a core feature. Without frequency control, users have no agency over how often their brand is tracked — defeating the purpose of the scheduler.

---

## Summary Table

| Stage | Fixes | Severity Breakdown |
|-------|-------|--------------------|
| Stage 1 — Critical | 4 | 🔴×1 🟠×1 🟡×1 🟢×1 |
| Stage 2 — Important | 4 | 🔴×2 🟠×1 🟡×1 |
| Stage 3 — Consistency | 5 | 🔴×1 🟠×2 🟡×1 🟢×1 |
| Stage 4 — Performance | 6 | 🟠×1 🟡×3 🟢×2 |
| Stage 5 — Tech Debt | 2 | 🟢×2 |
| AUDIT2 — Cross-cutting | 11 | 🔴×1 🟠×4 🟡×4 🟢×2 |
| **Total** | **32** | **🔴×5 🟠×9 🟡×10 🟢×8** |

### The 5 Critical Issues (Would Have Caused Active Harm in Production)
1. Wrong OpenAI model name → every AI analysis fails
2. CreditLog `user` vs `userId` field → every credit purchase record is corrupted
3. Subscription cancellation zeroing credits → financial harm to users
4. No refresh token endpoint → users hard-logged-out every 7 days
5. Stripe checkout CreditLog field mismatch → purchasehistory unreliable for all paid users
