# Re-Audit Report — Post Stage 1–5 Fixes

All issues from the original AUDIT.md have been resolved. This file captures **newly found bugs** from a full re-read of every source file. Issues already tracked in `MANUAL_ACTIONS.md` are excluded.

Legend: 🔴 Critical · 🟠 Important · 🟡 Minor

---

## 🔴 Critical

### #1 — Missing Survey model crashes server on startup
- **File:** `backend/controllers/creditController.js:3`
- **Issue:** `import Survey from '../models/Survey.js'` — no `Survey.js` exists in `backend/models/`. Node.js throws `ERR_MODULE_NOT_FOUND` at startup, crashing the server before any request is served.
- **Fix:** Create `backend/models/Survey.js` with the appropriate schema, or remove the import and the `submitSurvey` controller if the feature isn't implemented yet.

---

### #2 — Stripe webhook writes CreditLog with wrong field name (silent data corruption)
- **File:** `backend/controllers/stripeController.js:194–215`
- **Issue:** `handleCheckoutCompleted` creates CreditLog records with `{ user: userId, ... }`. The `CreditLog` schema (fixed in Stage 3) defines the field as `userId`. Mongoose silently drops the unknown `user` field — every credit purchase log record from Stripe has `userId: undefined`, breaking purchase audit trails and credit history.
- **Fix:** Change `user: userId` → `userId: userId` at both occurrences in `stripeController.js`.

---

### #3 — Brand edit always returns 404 — PUT route is missing
- **File:** `backend/routes/brandRoutes.js` (entire file), `frontend/src/pages/MyBrands.jsx:90`
- **Issue:** `MyBrands.jsx` calls `PUT /api/brand/${brandId}` in `handleEditBrand`. No `router.put('/:id', ...)` exists in `brandRoutes.js`. Every brand edit form submission returns a 404 silently.
- **Fix:** Add a `PUT /:id` route in `brandRoutes.js` and implement an `updateBrand` controller that validates ownership, updates `brandName`/`websiteUrl`/`favicon`, and saves.

---

### #4 — PromptSent.googleAiOverviews always false (field name mismatch in form payload)
- **File:** `frontend/src/pages/Reports.jsx:350`
- **Issue:** The payload sends `google_ai_overviews: formData.platforms.googleAiOverviews`. The `PromptSent` schema field is `googleAiOverviews` (camelCase, changed in Stage 3). Mongoose silently ignores the snake_case key — every saved `PromptSent` has `googleAiOverviews: false` regardless of user selection, breaking platform breakdown analytics.
- **Fix:** Change `google_ai_overviews: formData.platforms.googleAiOverviews` → `googleAiOverviews: formData.platforms.googleAiOverviews` in the payload in `Reports.jsx`.

---

## 🟠 Important

### #5 — Agency brand limit shown as 5 in upgrade modal, backend allows 20
- **File:** `frontend/src/pages/Reports.jsx:~1055`
- **Issue:** The brand-limit-exceeded modal hardcodes "5 brands" for the agency plan. Backend `BRAND_LIMITS.agency = 20`. Users see incorrect information at the point of an upgrade decision.
- **Fix:** Replace the hardcoded "5 brands" copy with "20 brands", or import the limits from a shared constants file that mirrors the backend `BRAND_LIMITS` object.

---

### #6 — Soft-deleted brand name permanently blocked from re-creation
- **File:** `backend/controllers/brandController.js:164`
- **Issue:** Duplicate check is `Brand.findOne({ userId, brandName })` with no `isActive` filter. A soft-deleted brand (`isActive: false`) still blocks the name. Users get "Brand already exists" when trying to recreate a brand they deleted, with no way to fix it from the UI.
- **Fix:** Change the query to `Brand.findOne({ userId, brandName, isActive: true })`.

---

### #7 — Credit deduction formula differs between manual and n8n-triggered reports
- **File:** `backend/controllers/analysisController.js` — `n8nSaveReport` vs `backend/controllers/reportController.js` — `saveReport`
- **Issue:** `n8nSaveReport` deducts `reportData.length × numberOfPlatforms` credits. `saveReport` (manual) deducts only `promptsCount`. A 10-prompt, 3-platform report costs 30 credits via n8n but 10 via manual — 3× difference for the same work.
- **Fix:** Pick one formula and apply it to both code paths. Update the UI credit preview to match.

---

### #8 — Google OAuth silently links account without updating googleId or authProvider
- **File:** `backend/controllers/authController.js:187–191`
- **Issue:** When a Google login matches an existing local-auth user by email, only `lastLogin` is updated. `googleId`, `avatar`, and `authProvider` are not updated. This means: `googleId` stays `null` (future lookups by googleId fail), `authProvider` stays `'local'` (password hash kept even though user now uses Google login).
- **Fix:** When Google email matches a local user, also set `googleId`, `avatar`, and `authProvider = 'google'`.

---

### #9 — `initiateAnalysis` response doubles estimated credits with unexplained `× 2`
- **File:** `backend/controllers/analysisController.js:~403`
- **Issue:** Response sends `estimatedCredits: totalCalls * 2`. `totalCalls` is already `prompts.length × platforms.length`. The `×2` doubles the displayed estimate with no rationale. Actual `deductCredits` call charges `promptsCount` (not even `totalCalls`). The UI shows an estimate that matches neither the displayed formula nor the actual charge.
- **Fix:** Remove the `× 2` multiplier and align `estimatedCredits` with whatever `deductCredits` actually charges.

---

### #10 — No `/api/auth/refresh` endpoint — refresh token is generated but never usable
- **File:** `backend/utils/jwt.js` — `sendTokenResponse`, `backend/routes/authRoutes.js`
- **Issue:** `sendTokenResponse` generates and returns a `refreshToken` in the response body. There is no `POST /api/auth/refresh` route anywhere. The frontend never uses the token. When the 7-day access token expires, users silently get 401 errors with no way to renew without re-logging in.
- **Fix:** Either implement a `/api/auth/refresh` endpoint (validate refresh token, issue new access token), or remove refresh token generation and document that sessions are fixed-duration.

---

### #11 — `updateScheduledPrompt` spreads full `req.body.promptSettings` into subdocuments
- **File:** `backend/controllers/analysisController.js` — `updateScheduledPrompt`
- **Issue:** `...base` (where `base = req.body.promptSettings`) is spread into each embedded prompt object. A client can inject arbitrary fields. Mongoose ignores unknown schema fields now, but any future schema loosening makes this an injection vector.
- **Fix:** Explicitly destructure only the allowed fields from `req.body.promptSettings` instead of spreading the whole object.

---

### #12 — `login` calls `user.save()` just to update `lastLogin`, triggering full pre-save hook
- **File:** `backend/controllers/authController.js:138–139`
- **Issue:** `user.lastLogin = Date.now(); await user.save()` runs the Mongoose pre-save hook (including the referral code uniqueness loop) on every single login. This is wasted work for a metadata update.
- **Fix:** Replace with `await User.updateOne({ _id: user._id }, { lastLogin: Date.now() })` to bypass hooks.

---

## 🟡 Minor

### #13 — `getMe` makes a redundant DB query — `req.user` is already populated
- **File:** `backend/controllers/authController.js:266`
- **Issue:** `const user = await User.findById(req.user.id)` is called inside `getMe`. The `protect` middleware already populated `req.user` from the same query. Every `/api/auth/me` call hits the DB twice for the same user document.
- **Fix:** Return `req.user` directly: `res.json({ success: true, user: req.user })`.

---

### #14 — Schedule frequency always "weekly" — no UI to change it
- **File:** `frontend/src/pages/ReportView.jsx` — schedule modal
- **Issue:** `scheduleFrequency` state is initialized to `'weekly'` and `setScheduleFrequency` is never called anywhere. The modal renders hardcoded text with no dropdown. Backend `ScheduledPrompt` schema supports `daily`, `weekly`, `monthly`. Users cannot change the frequency.
- **Fix:** Add a `<select>` dropdown in the schedule modal bound to `scheduleFrequency` / `setScheduleFrequency` with options for daily, weekly, and monthly.

---

### #15 — Active scheduled report count hardcoded as `{1}` in PerformanceSummary
- **File:** `frontend/src/components/PerformanceSummary.jsx:~977`
- **Issue:** `<span className="text-2xl font-bold text-gray-800">{1}</span>` — the literal number `1` is rendered as the scheduled report count for every brand, regardless of actual data.
- **Fix:** Use the actual `scheduledReports` state variable (already fetched in the same component) — e.g. `{scheduledReports?.length ?? 0}`.

---

### #16 — "Existing Brand Found" modal is permanently unreachable (dead UI)
- **File:** `frontend/src/pages/Reports.jsx` — `showBrandModal` section
- **Issue:** The modal renders on `showBrandModal && existingBrand`. Neither `setShowBrandModal(true)` nor `setExistingBrand(...)` is ever called anywhere in the component. The modal and its buttons (~70 lines of JSX) can never appear.
- **Fix:** Remove the dead block, or wire `setExistingBrand` / `setShowBrandModal` to the logic that detects a duplicate brand (e.g., a 409 response from the save-brand API).

---

### #17 — `ScheduledPrompt` uses `user` field; all other models use `userId`
- **File:** `backend/models/ScheduledPrompt.js`
- **Issue:** The user reference is `user` in `ScheduledPrompt`, `userId` in every other model (`Brand`, `Report`, `CreditLog`, `PromptSent`). The inconsistency will cause query bugs for any developer who follows the codebase convention.
- **Fix:** Rename field to `userId` in the schema and run a DB migration: `db.scheduledprompts.updateMany({ user: { $exists: true } }, [{ $set: { userId: "$user" } }, { $unset: "user" }])`. Update all controller queries.

---

### #18 — Referral code collision throws unhandled 500 on rare duplicate
- **File:** `backend/models/User.js` — pre-save hook, `backend/controllers/authController.js` — `register`
- **Issue:** The pre-save hook uses `while(true)` with a DB uniqueness check to find an unused referral code. Under concurrent signups, two processes can generate the same code, both pass the check, and then one throws a Mongoose duplicate key error (`code 11000`) on `save()`. The `register` controller catches the error generically and returns a misleading 500.
- **Fix:** In `register`, detect `error.code === 11000` and retry (or return a specific 409 response). Consider switching to UUID/ULID to eliminate the collision risk.

---

## Summary

| Severity | Count |
|----------|-------|
| 🔴 Critical | 4 |
| 🟠 Important | 8 |
| 🟡 Minor | 5 |
| **Total** | **17** |

### Highest priority to fix first:
1. **#1** — Missing Survey model (server won't start)
2. **#2** — CreditLog field mismatch in Stripe webhook (silent data corruption on every purchase)
3. **#3** — Missing PUT route (brand editing broken)
4. **#4** — PromptSent field name mismatch (Google AI Overviews platform always ignored)
