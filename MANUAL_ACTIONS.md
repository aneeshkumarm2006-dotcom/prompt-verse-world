# Manual Actions Tracker

Things that can't be fixed by code changes alone — environment variables, infrastructure
configuration, external service setup, or one-time data fixes. Updated after each stage.

Legend: ✅ Done · ⚠️ Needs action · 🔁 Ongoing / deploy-time

---

## Login Fix (Pre-Stage work)

| Status | Action |
|--------|--------|
| ✅ Done | Added `JWT_REFRESH_SECRET` to `backend/.env` |
| ✅ Done | Fixed `VITE_API_URL` in `frontend/.env` to `http://localhost:5001/api` |
| ✅ Done | Added `VITE_GOOGLE_CLIENT_ID` to `frontend/.env` |
| ✅ Done | Changed `NODE_ENV=development` in `backend/.env` for local dev |
| 🔁 Deploy | When deploying, set `NODE_ENV=production` in the server environment (not in `.env`) so the process host sets it — never commit production secrets to `.env` files |

---

## Stage 1 — Critical Fixes

| # | Status | Action |
|---|--------|--------|
| #3 | ✅ Done | `JWT_REFRESH_SECRET` already added to `backend/.env`. Make sure it is a long, random string **different** from `JWT_SECRET`. Generate one with: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| #3 | ⚠️ Needed | `JWT_SECRET` is still set to the placeholder `your_jwt_secret_key_here_change_in_production`. **Change this to a real secret before production.** Use the same `node -e` command above. |
| #5 | 🔁 Deploy | SSRF protection blocks raw IPs and internal hostnames. Confirm your brand URLs in production are all public domain names (no IP-based entries in DB). |
| #7 | 🔁 Ongoing | Background analysis failures now log to server stdout. Hook your logging pipeline (e.g. PM2 logs, Heroku log drain, Papertrail) to capture and alert on `initiateAnalysis:` error lines. |
| #8 | 🔁 Deploy | Stripe webhook rate-limit exemption relies on `req.originalUrl === '/api/stripe/webhook'`. If you add a URL prefix or reverse-proxy rewrite, update this path accordingly. |

---

## Stage 2 — Important Fixes

| # | Status | Action |
|---|--------|--------|
| #9 | ⚠️ Data | Users who already had subscriptions canceled **before** this fix may have had their credits wiped. Identify them via `CreditLog` (look for large negative `amount` entries around cancellation dates) and manually restore credits if needed. |
| #12 | ⚠️ Verify | Auth middleware now only selects these fields: `name email role credits allowedModels subscriptionTier currentPlan avatar authProvider surveyCompleted referralCode`. If any controller accesses a field NOT in this list via `req.user`, it will get `undefined`. Do a quick grep: `grep -r "req\.user\." backend/controllers` and verify all accessed fields are covered. |
| #15 | ⚠️ Needed | OpenAI model changed from `gpt-5-chat-latest` (fake) to `gpt-4o`. Confirm your OpenAI API key has GPT-4o access. Free-tier keys do not. Check at: https://platform.openai.com/account/limits |
| #16 | 🔁 Deploy | Server now exits on MongoDB failure instead of silently continuing. Ensure your process manager is configured to auto-restart: **PM2**: `pm2 start server.js --restart-delay=3000` · **Docker**: `restart: unless-stopped` · **Heroku/Railway**: auto-restarts by default. Without auto-restart, a transient DB blip will take your server down permanently. |
| #18 | 🔁 Deploy | Shared report endpoint rate-limited at 60 req / 15 min per IP. If you use a CDN or reverse proxy (Cloudflare, Nginx), make sure `X-Forwarded-For` / `trust proxy` is configured in Express so the real client IP is used, not the proxy IP. Add `app.set('trust proxy', 1)` in `server.js` if behind a proxy. |

---

## Stage 3 — Consistency & Quality

| # | Status | Action |
|---|--------|--------|
| #21 | ⚠️ Migration | `PromptSent` field renamed `google_ai_overviews` → `googleAiOverviews`. New documents use the new name; existing MongoDB documents still have the old field. Run this migration: `db.promptsents.updateMany({ google_ai_overviews: { $exists: true } }, [ { $set: { googleAiOverviews: "$google_ai_overviews" } }, { $unset: "google_ai_overviews" } ])` |
| #21 | ⚠️ Migration | Same rename applies to `ScheduledPrompt` embedded subdocuments. Run: `db.scheduledprompts.updateMany({}, [ { $set: { "promptsSent.$[].googleAiOverviews": { $ifNull: ["$promptsSent.$[].googleAiOverviews", "$promptsSent.$[].google_ai_overviews"] } } }, { $unset: "promptsSent.$[].google_ai_overviews" } ])` |
| #22 | ⚠️ Migration | `CreditLog` field renamed `user` → `userId`. Run: `db.creditlogs.updateMany({ user: { $exists: true } }, [ { $set: { userId: "$user" } }, { $unset: "user" } ])` · Also drop and recreate the index: `db.creditlogs.dropIndex("user_1_createdAt_-1")` then let Mongoose recreate it on next server start. |
| #23 | ⚠️ Migration | `subscriptionTier` removed from `User` model. Mongoose ignores unknown fields by default, so the old field stays in MongoDB but is no longer read or written. Optionally clean up: `db.users.updateMany({}, { $unset: { subscriptionTier: "" } })` |
| #27 | ✅ Done | Pricing data now lives in `frontend/src/constants/plans.js`. When changing prices or plan features, **only edit that one file** — `BuyCredits.jsx`, `Pricing.jsx` both import from it. |
| #28 | ✅ Done | Country list + languages now in `frontend/src/constants/countries.js`. |
| #30 | ⚠️ Decide | Brand name inconsistency: `Footer.jsx` and `index.html` say **"PromptVerse"**, but the project dir and some components say **"RankPrompt"**. Pick one canonical name and do a global find-and-replace. Search for: `grep -rn "PromptVerse\|RankPrompt" frontend/src` to see all occurrences. |

## Stage 4 — Performance

| # | Status | Action |
|---|--------|--------|
| #34 | ⚠️ Decide | `getReportsByBrand` returns full documents including large `reportData` field. Intentionally left in because the analytics dashboard reads this endpoint. If the dashboard is refactored to fetch `reportData` separately (e.g. via the single-report endpoint), add `.select('-reportData')` to the `Report.find()` in `reportController.js` `getReportsByBrand`. |
| #35 | ⚠️ Architectural | `getVisibilityTrend` computes platform visibility scores in JS by iterating full `reportData`. Long-term fix: store computed visibility scores in the `stats` field when saving reports so this endpoint can read from `stats` without touching `reportData`. Skip the field in the `.select()` once that migration is done. |
| #37 | ⚠️ Architectural | `PerformanceSummary.jsx` has 23+ useState hooks and ~1500 lines. Consider splitting into sub-components (e.g. `VisibilityChart`, `MentionList`, `PlatformBreakdown`) each managing their own state. This is a significant refactor — do it when you have dedicated frontend time. |

## Stage 5 — Tech Debt

| # | Status | Action |
|---|--------|--------|
| #47 | ⚠️ Decide | `Footer.jsx` social links (Twitter, LinkedIn, GitHub, Mail) all point to `href="#"`. Add real profile URLs or remove the social links section entirely. |
| #49 | ⚠️ Decide | `frontend/README.md` is the default Vite template readme. Replace with project-specific setup docs (prereqs, env vars, how to run locally) or delete it since `DOCUMENTATION.md` already exists at root. |
| #51 | ⚠️ Decide | `receiveN8nResult` endpoint (`POST /api/analysis/webhook/result`) receives data from n8n but does nothing with it. If n8n is configured to POST results here, implement the handler (save results to DB, update report status, etc.). If not used, remove the route. |
| #52 | ⚠️ Decide | `creditsUsed` field on `User` model is only reset to `0` in Stripe webhooks and never incremented. Either track credit usage by incrementing this field in `creditController.js` `deductCredits`, or remove the field from the model. |
| #54 | ⚠️ Decide | `backend/config/supabase.js` initializes a Supabase client that is never used — Google OAuth runs through `google-auth-library` directly. Remove the Supabase initialization and `@supabase/supabase-js` dependency if no Supabase features are planned. |
| #55 | ℹ️ Info | OpenAI client is instantiated at module level in `openaiController.js` even though `analyzeBrand` doesn't use it (it forwards to n8n). This is harmless but means the module will fail to load if `OPENAI_API_KEY` is unset even when only using `analyzeBrand`. No action needed unless you want to lazy-initialize. |

---

## AUDIT2 — Cross-cutting Fixes

| # | Status | Action |
|---|--------|--------|
| A2-1 | ⚠️ Migration | **ScheduledPrompt `user` → `userId` rename (DB migration required).** The schema field was renamed from `user` to `userId`. All existing documents in MongoDB still store the field as `user`. Run these two commands in order: **Step 1 — migrate documents:** `db.scheduledprompts.updateMany({ user: { $exists: true } }, [{ $set: { userId: "$user" } }, { $unset: "user" }])` · **Step 2 — drop old index:** `db.scheduledprompts.dropIndex("user_1_createdAt_-1")` · Mongoose will recreate the correct `userId_1_createdAt_-1` index on the next server start. **Do this before deploying** — the new code queries by `userId` and will return empty results against old documents. |
| A2-2 | ⚠️ Breaking change | **Credit deduction formula change for manual reports.** Previously `saveReport` deducted `promptsCount` credits (1 credit per prompt). It now deducts `promptsCount × numberOfActivePlatforms` credits — matching the n8n path. Existing users will see higher credit costs per manual report if they have multiple platforms enabled. Communicate this change if needed; no code rollback path — reversing would re-introduce the formula mismatch with n8n. |
| A2-3 | ⚠️ Migration | **CreditLog data corruption from Stripe webhook.** Every Stripe checkout event was writing `CreditLog` records with `user: userId` (wrong field name) instead of `userId: userId`. These records exist in MongoDB with the field `user` set and `userId` missing/undefined. To identify and fix them: **Find affected records:** `db.creditlogs.find({ user: { $exists: true }, userId: { $exists: false } })` · **Migrate:** `db.creditlogs.updateMany({ user: { $exists: true }, userId: { $exists: false } }, [{ $set: { userId: "$user" } }, { $unset: "user" }])` · Verify with: `db.creditlogs.find({ userId: { $exists: false } }).count()` — should return 0. |
| A2-4 | ✅ Fixed | Refresh token endpoint implemented (`POST /api/auth/refresh`). Token is now stored as an `httpOnly` cookie named `refreshToken`. No env change needed — it uses `JWT_REFRESH_SECRET` which was already required. |
| A2-5 | ⚠️ Verify | After deploying the `updateBrand` fix, verify the new `PUT /api/brands/:id` route works end-to-end. The controller enforces ownership and prevents duplicate names within the same user account. Test: (1) rename a brand to a unique name — should succeed; (2) rename to an existing brand name — should return 409; (3) send request as a different user for another user's brand — should return 403. |
| A2-6 | ⚠️ Verify | `scheduleFromReport` now passes the full scope value (`'global'`) instead of collapsing it to `'national'`. If existing scheduled prompts in the DB have `scope: 'national'` that should have been `'global'`, identify and fix them manually: `db.scheduledprompts.find({ scope: 'national' })` and cross-reference with the originating reports. |
