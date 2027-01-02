# Google Play Compliance & Verification Status

> **Status: NOT READY FOR PLAY SUBMISSION.** The code contains the required compliance controls and the automated API/integration suite plus local browser verification pass, but several items can only be completed by the app owner in Google Play Console / Google Cloud, or require credentials and a native build environment that are not present in this repository. Do not treat this document as a legal opinion or a certification of Play approval.

Status labels used below:

- **PASS** — implemented in code and verified by automated tests and/or real browser runs in this environment.
- **FAIL** — known defect or missing implementation that blocks release.
- **NEEDS OWNER ACTION** — code is present, but live configuration, Play Console declarations, accounts, credentials, or assets must be supplied by the owner.
- **NOT TESTED** — no real-environment verification was possible here (for example native Android builds, live billing, real email delivery).

## 1. Google Play Billing

| Item | Status | Evidence / Notes |
| --- | --- | --- |
| Coins sold as one-time products in Play build | PASS (logic) + NEEDS OWNER ACTION (live) | Product mapping in `server/src/services/wallet.service.ts`: `coins-500 → mingloo_coins_500`, `coins-1200 → mingloo_coins_1200`, `coins-3000 → mingloo_coins_3000`. Live Play Console products must be created by the owner. |
| Weekly/monthly plans are auto-renewing subscriptions in Play build | PASS (logic) + NEEDS OWNER ACTION (live) | `weekly-300 → mingloo_weekly_300`, `monthly-1500 → mingloo_monthly_1500`. Play Console subscriptions and base plans must be created by the owner. |
| Server-side purchase verification against Google Play Developer API | PASS (mocked) + NEEDS OWNER ACTION (live) | `server/src/services/googlePlay.service.ts` verifies with the Play Developer API; Play Billing API returns `503` when unconfigured. Integration suite covers verification with a test API double. Real service-account JSON not present. |
| Idempotency (duplicate purchase tokens do not double-credit) | PASS | Integration test: duplicate token returns existing purchase and credits once. `GooglePlayPurchase` unique records + atomic wallet updates. |
| Acknowledge consumables / subscriptions | PASS (mocked) + NEEDS OWNER ACTION (live) | Acknowledge/consume calls are covered by the integration suite against the test double. Live acknowledgement depends on Play credentials. |
| Pending, cancelled, refunded, revoked purchase handling | PASS (mocked) + NEEDS OWNER ACTION (live) | Integration suite covers pending/cancel, subscription renewal/cancel, restore, RTDN refund/revoke paths. Real RTDN delivery requires Pub/Sub setup. |
| No external UPI/QR flow in Android Play flows | PASS | Server rejects UPI order creation from Android (`x-client-platform: android` → `403 USE_GOOGLE_PLAY_BILLING`), and the Android/Capacitor client uses the Play billing flow. Tested at API level; native UI not tested. |
| Website UPI flow kept separate | PASS | Website UPI QR flow remains available; integration suite covers order creation, screenshot provisional credit, admin verification and reversal. |
| RTDN webhook authentication | PASS (logic) + NEEDS OWNER ACTION (live) | Requires `GOOGLE_PLAY_RTDN_SECRET`; unconfigured or invalid token is rejected. Pub/Sub push subscription must be created by the owner. |
| `GOOGLE_PLAY_PACKAGE_NAME`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, `GOOGLE_PLAY_RTDN_SECRET` configured | NEEDS OWNER ACTION | Not present in this environment. |
| Real device / licence-tester purchase testing | NOT TESTED | Requires Android SDK/JDK build environment plus Play Console internal testing track and licence testers. |

## 2. User-Generated Content (UGC) Policy

| Item | Status | Evidence / Notes |
| --- | --- | --- |
| Report profiles, posts, comments, messages, media | PASS | `POST /api/reports` targets covered in integration test. Browser: seeded report against a member shown in admin queue. |
| Block members | PASS | Block/unblock cuts off profile, discovery, chat, follows; covered by integration test. `Block` model and `block.service.ts`. |
| Moderation dashboard | PASS | `/admin` Trust & Safety panel lists open/resolved/dismissed reports, warnings, content removal, suspension, ban, repeat-offender flag. Browser verified report resolution and audit log update. |
| Content removal / warning / suspension / ban | PASS | Integration tests cover remove content, warn, suspend, ban, restore and audit logs. Browser verified a warning action with audit log entry. |
| Repeat-offender detection | PASS | Strike counter and `REPEAT OFFENDER FLAG (≥ 3 strikes)` surfaced in admin dashboard; covered in integration test. |
| Automated objectionable-content filter | PASS (heuristic) | `src/../server/src/services/contentFilter.ts` blocks sexual exploitation, harassment, spam, impersonation, compensated dating/escort solicitation in tested categories. Heuristic — tune with real traffic; not a substitute for human moderation. |
| Community guidelines published in-app | PASS | `/community-guidelines` page verified publicly in browser with full footer. |
| Moderation audit log | PASS | `ModerationAction` records with admin, action, target, reason; verified via API test and browser. |
| Report/block/moderation UI reachable by members | PASS | Report/block actions on profiles/chat; admin panel reachable via separate admin login. |

## 3. Adults Only (18+)

| Item | Status | Evidence / Notes |
| --- | --- | --- |
| Server-enforced date of birth (18–120) | PASS | Age validation in registration/profile update and `age.ts`; covered by integration test (`auth, age validation, and discovery eligibility`). |
| Underage / missing-DOB accounts blocked from discovery, matching, chat, follow, posts, comments | PASS | Integration test verifies `403`/exclusion for incomplete accounts; browser verified missing-DOB user gets empty discovery and blocked chat list. |
| Signed-in missing-DOB user gets mandatory age-verification popup | PASS | Browser verified modal "Verify your age to continue" appears and blocks the app until DOB saved; under-18 date keeps the confirm button disabled. |
| In-app notification + email when age-missing run triggered | PASS (in-app) / NEEDS OWNER ACTION (email) | Admin "Notify missing age" creates idempotent in-app notification (integration test). Email requires `BREVO_API_KEY`/`RESEND_API_KEY` and verified `EMAIL_FROM`. |
| Play Console age rating / target audience declaration (18+) and content rating | NEEDS OWNER ACTION | Owner must complete Play Console App Content declarations and restrict distribution to adults. |
| Age verification (beyond self-declared DOB) | NEEDS OWNER ACTION | Current enforcement is self-declared DOB; no third-party age-verification provider is integrated. Review Play policy requirements for dating apps in target regions. |

## 4. Privacy, Data Safety, and Account Deletion

| Item | Status | Evidence / Notes |
| --- | --- | --- |
| In-app account deletion | PASS | `DELETE /api/auth/me` permanently cascades profile, posts, comments, likes, follows, chats/messages, wallet/transactions, subscriptions, purchases, payment orders, reports, blocks, moderation actions, Google Play purchase records, and media metadata; covered by integration test. |
| Admin account deletion with cascade | PASS | `/admin` member deletion; integration test covers cascade. |
| Privacy policy, terms, refunds, delivery, contact pages | PASS | Public pages verified in browser; routes live (`/privacy`, `/terms`, `/refunds`, `/delivery`, `/contact`). |
| Data safety declaration in Play Console | NEEDS OWNER ACTION | Must reflect account data, messages, media, purchase history, and deletion URL/flow. |
| Public profile avoids leaking email/password hash/exact DOB | PASS | Covered in integration tests; public profile responses omit these fields. |
| Supabase Storage configured for real uploads | NEEDS OWNER ACTION | Local environment has no Supabase credentials; media routes fail closed with `503` without configuration. Upload/replacement flows cannot be end-to-end verified locally. |
| Real email delivery | NEEDS OWNER ACTION | No Brevo/Resend key or verified sender configured; notifications are in-app only in this environment. |

## 5. Security & Safety Controls (Verified in Automated Tests)

The backend integration suite (`server/tests/integration.test.ts`) covers:

1. Health endpoint reports database and realtime status.
2. Auth, age validation, and discovery eligibility.
3. Age-verification notification run creates in-app notice and is idempotent.
4. Objectionable-content filter blocks prohibited UGC categories.
5. Realtime presence, unread counts, read receipts, and chat filtering.
6. Blocking cuts off profile, discovery, chat, follows, and can be undone.
7. UGC reports cover user, profile, post, comment, message, and media targets.
8. Admin moderation queue, content removal, warnings, repeat offenders, suspension/ban, and audit logs.
9. Gift catalog, real gift transfers, wallet rules, and insufficient balance rollback.
10. Gift box, history, and leaderboard use real data, periods, eligibility, and tie-breakers.
11. Manual website UPI flow: Android blocked, provisional screenshot credit, verify, reversal.
12. Google Play billing: product mapping, verification, idempotency, pending/cancel, subscriptions, restore, RTDN, refunds/revokes (with Google Play API test double).
13. Account deletion endpoint permanently cascades all related data.

Command: `npm --prefix server test` → 13 subtests (14 reported tests) pass, 0 fail.

Additional static/build checks:

- `npx tsc --noEmit -p tsconfig.app.json` → PASS
- `npm run lint` → PASS with pre-existing `.agents/skills/design-system/scripts/generate-tokens.cjs` warning (no new errors)
- `npm run build` → PASS
- `npm --prefix server run build` → PASS

## 6. Local Browser Verification (Real API + In-Memory MongoDB)

Performed against an isolated local harness (in-memory MongoDB, real Express/Socket.IO API on `127.0.0.1:5000`, Vite frontend on `http://localhost:5173`) with seeded accounts/data via the public API. It never touches production/Atlas.

Verified PASS in browser:

- Landing/login and real login/logout flow; session restoration hydrates the cached profile/wallet snapshot immediately and revalidates `/api/auth/me` in the background (401/403 clears the token and cache). The `/api/auth/me` handler uses a lightweight wallet/subscription summary instead of loading transaction history or seeding catalogs.
- Discover seeded deck, header, notifications popover (including white-text notification button).
- Chat: conversation list, search filtering, People tab, conversation view, text message send, gift flow.
- WhatsApp-style chat composer (light theme computed styles match the required palette): empty/whitespace draft shows mic, typed draft swaps to gradient Send, clearing restores mic; Enter sends, Shift+Enter inserts a newline, duplicate clicks produce one request; attachment sheet opens with Camera, Photos & Videos, Document and Audio and closes on selection/outside click; composer gift button opens the emoji gift picker; staged image/document previews do not upload until Send, show metadata/remove/send controls, surface progress and errors (simulated failure leaves preview staged for retry), then post real `/upload/presign` → signed PUT → `/upload/complete` → message requests; image captions render on the sent bubble; document chat bubbles render download links. Voice permission-denied error, Cancel/Stop recording layout with red dot + timer, stop-to-preview with playback, discard, and send-through-media-pipeline all verified with mocked browser `MediaRecorder`/`getUserMedia` and a local Supabase-Storage-compatible stub. Socket.IO delivered text and gifts bidirectionally in real time across two signed-in tabs; gift send and wallet credit worked.
- Mobile web layout (headless Chrome 390×844 and simulated keyboard-shrink 390×520): composer stays inside the chat panel above the bottom nav with no horizontal overflow, attachment bottom sheet stays inside the viewport, staged preview controls fit, touch controls use 44px targets where space allows, and sending still works. Native safe-area/software-keyboard behavior on a physical device remains **NOT TESTED**.
- Own and other profile pages: cover/name no overlap, three-dot profile menu with Logout and Delete account permanently, no header Logout button, no "Your profile" badge, Edit profile/New post/self actions, follow/message/send gift buttons.
- Send Gift modal: all 63 gifts (12 original + 51 new emoji gifts), emoji-only tiles with no visible text labels under emojis, selection check badge, `Send Gift · N coins` button text, insufficient-coins handling.
- My Gift Box: All Gifts cards are emoji + `×N` badge only (no text label below emoji); History and Ranking tabs load.
- Profile Gift Box preview: emoji + count badge only.
- Website UPI Pay fails closed with a clear "UPI payments are not configured yet" message when `UPI_VPA` is unset; with a configured test VPA, the QR + screenshot upload UI opens and was verified in both light and dark themes (local verification config only). Fixed light-theme contrast on the UPI ID/UTR/upload surfaces during this pass.
- Footer: compact and full footer show explicit white text and white links on dark brand-gradient background in both light and dark themes (verified computed styles and screenshots on Home, Contact, Terms, Community Guidelines, Admin).
- Admin panel: separate admin login/session, member list/search, moderation queue with seeded report, `Warn member` action applied, report resolved, audit log incremented; footer white text.
- Age gate: `newbie@mingloo.local` (missing DOB) receives mandatory "Verify your age to continue" modal; discovery/chat blocked; under-18 date keeps confirm disabled; sign out returns to login.
- Dark theme toggle: Discover, Chat, Profile, Wallet, My Gift Box render with dark surfaces and readable headings; light theme restored afterward.
- Public pages: Contact, Community Guidelines, Terms verified with full footer.

Not fully covered in this browser pass / caveats:

- The in-app browser tool could not emulate a mobile viewport, so the chat composer mobile checks were run in headless Chrome via CDP metrics override. Responsive layout outside the composer was checked by code review only (Profile avatar/name stack now uses separate flex columns and `sm:pt-[56px]` for name offset). Physical mobile device verification is **NOT TESTED**.
- Android native build (Capacitor/Gradle) was **NOT TESTED**: this environment has no Java JDK/Android SDK/Gradle. `android/` project and plug-in config exist, but no `.aab` was built and no emulator/device test ran.
- Live Google Play Billing/RTDN and real Play Console purchases: **NOT TESTED / NEEDS OWNER ACTION**.
- Real email delivery: **NOT TESTED / NEEDS OWNER ACTION**.
- Media upload (Supabase Storage) end-to-end: **NOT TESTED / NEEDS OWNER ACTION** against real Supabase credentials (fail-closed API behavior covered in server tests; the browser upload workflow was verified against a local Supabase-Storage-compatible stub only). Real microphone capture (`MediaRecorder` on a physical device) was not exercised; the composer voice flow was verified with mocked browser media APIs.
- Password reset email remains explanatory-only.
- Video calls depend on public STUN and were not exercised end-to-end in this pass.
- **Distance display:** Discover and other members' profiles show distances produced by client-side `simulatedDistanceKm()` (deterministic pseudo-distance from user ID); a member's own profile no longer shows a distance; no server geolocation is stored. This is existing demo behavior and could be considered misleading in a public dating app. Owner should either add real location handling with consent or remove/replace the distance UI before Play release. Status: **NEEDS OWNER ACTION**.

## 7. Owner Actions Required Before Play Submission

Complete every item before submitting/publishing:

1. **Google Play Console app + package confirmation:** create app with package `com.mingloo.app` (or update config if different), upload signed `.aab`, keep keystore outside repo.
2. **Play products/subscriptions:** create one-time products `mingloo_coins_500`, `mingloo_coins_1200`, `mingloo_coins_3000`; subscriptions `mingloo_weekly_300`, `mingloo_monthly_1500` with matching base plans/prices.
3. **Google Cloud / Play Developer API:** enable Google Play Android Developer API, create service account with appropriate Play Console permissions, download JSON key, set `GOOGLE_PLAY_PACKAGE_NAME` and `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` on the backend.
4. **RTDN:** create Pub/Sub topic + push subscription to `https://<api>/api/billing/google/rtdn?token=<GOOGLE_PLAY_RTDN_SECRET>`, set `GOOGLE_PLAY_RTDN_SECRET`, configure topic in Play Console.
5. **Play Console declarations:** age rating/content rating (dating, 18+), target audience adults-only, Data Safety form (account, messages, media, purchase history, deletion), privacy policy URL (`/privacy`), community guidelines URL (`/community-guidelines`), account deletion disclosure. Restrict distribution to adults as required.
6. **Store listing assets:** app title/description, screenshots, feature graphic, launcher icon rebrand (current launcher icon likely still Capacitor/default — inspect and replace), support email `mingloo143@gmail.com`.
7. **Backend production env:** `JWT_SECRET`, `CLIENT_URL`, `ADMIN_ID`, `ADMIN_PASSWORD`, MongoDB Atlas URI, Supabase URL/secret key/bucket, real `UPI_VPA` and `UPI_PAYEE_NAME` (approved business/payment account — do not use an unapproved personal UPI account), `BREVO_API_KEY`/`RESEND_API_KEY` + verified `EMAIL_FROM`, optional `ADMIN_NOTIFICATION_EMAIL`, VAPID keys for push if desired.
8. **Android build environment:** install JDK 17+ and Android SDK; run `npm run build`, `npx cap sync android`, build signed `.aab`, test on real devices including Play Billing sandbox/licence testers.
9. **Age verification decision:** confirm self-declared DOB is acceptable for target regions/Play policy, or integrate an approved age-verification provider.
10. **Distance/geolocation decision:** replace simulated distance with real consented location or remove the distance display.
11. **Admin credential rotation:** change any local/test credentials; use strong production admin password and keep it server-only.
12. **TURN server** for reliable calls behind restrictive NATs (optional but recommended).

## 8. Honest Verdict

- **Web/PWA app:** core compliance controls, API integration suite, build/lint checks, and browser flows are largely **PASS** locally with test data. Production email, storage, and real payments remain owner-configured.
- **Android / Google Play:** **NOT READY** until owner actions above are completed, native `.aab` is built and tested on device, and live Play Billing/RTDN verification passes. Do not claim "Google Play ready" before then.
