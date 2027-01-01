# Deployment Guide (Render + MongoDB Atlas + Supabase Storage)

This app deploys as two Render services backed by two managed services:

| Component | Host | Notes |
| --- | --- | --- |
| API + Socket.IO | Render **Web Service** | Root directory `server`, Node 22, health check `/api/health` |
| React SPA (Vite) | Render **Static Site** | Build `npm ci && npm run build`, publish `dist`, SPA rewrite |
| Database | **MongoDB Atlas M0** (free) | App data + media metadata only (no binaries) |
| Media storage | **Supabase Storage** (free) | Private bucket, signed direct upload/download |

No Firebase project is needed. Secrets live only in Render environment variables (backend service). Never commit `.env` files.

---

## 1. MongoDB Atlas (M0)

1. Create a free account and an **M0** cluster at <https://www.mongodb.com/cloud/atlas>.
2. **Database Access** → add a database user with a strong password (role: read/write on the cluster or `dating_app` database).
3. **Network Access** → add an IP access list entry. Render's free web services do not have fixed outbound IPs, so add `0.0.0.0/0` (allow from anywhere) and rely on your strong database password, or use Render's static outbound IPs on a paid plan and allowlist those.
4. **Database** → Create Database `dating_app` (collections and indexes are created automatically by Mongoose on first use).
5. **Connect → Drivers** → copy the connection string and substitute user/password:
   ```text
   mongodb+srv://<user>:<url-encoded-password>@<cluster>.mongodb.net/dating_app?retryWrites=true&w=majority
   ```
   Use this as `MONGODB_URI` in Render. URL-encode special characters in the password.

Notes: M0 has a ~512 MB data limit (plenty for metadata; media lives in Supabase). Backups are not included on M0; export with `mongodump` if needed.

---

## 2. Supabase Storage

1. Create a free project at <https://supabase.com>. Wait for provisioning.
2. **Storage → Buckets → New bucket**:
   - Name: `dating-media` (or your own; set `SUPABASE_BUCKET_NAME` to match)
   - **Public bucket: OFF** (private)
   - No RLS policies are needed. The server uses the secret key; the browser only uses short-lived signed URLs, which bypass RLS by design. Leave default RLS enabled so direct anonymous access is denied.
3. **Project Settings → API** (or **API Keys**) and copy:
   - **Project URL** (`https://<project-ref>.supabase.co`) → `SUPABASE_URL`
   - **Secret key** (`service_role` / `sb_secret_...`) → `SUPABASE_SECRET_KEY` — server-only, never exposed to the browser
   - Optionally the **publishable/anon key** → `SUPABASE_PUBLISHABLE_KEY` (not required by the server)
4. Do **not** add any `VITE_SUPABASE_*` variables to the frontend. The frontend never holds Supabase keys; it asks the API for signed URLs.
5. Browser uploads send `PUT` requests to the signed URLs with `Content-Type` and `x-upsert` headers. Hosted Supabase Storage permits these; if you put a custom domain/proxy in front of Storage, configure CORS to allow your frontend origin, `PUT`, and those headers.

Free-tier notes: 1 GB Storage, 50 MB max object size (the app caps videos at 50 MB for this reason), 5 GB egress/month. Free projects may pause after inactivity — restore from the Supabase dashboard. The app enforces a 1 GB total quota and 512 MB per-user quota by default (override with `SUPABASE_FREE_TIER_LIMIT_BYTES` / `USER_STORAGE_LIMIT_BYTES`) and periodically deletes abandoned pending uploads.

---

## 3. Backend — Render Web Service

1. Push this repository to GitHub.
2. In Render: **New + → Web Service** and connect the repository.
3. Configure:

   | Setting | Value |
   | --- | --- |
   | Name | `mingloo-api` (or any) |
   | Environment | `Node` |
   | Root Directory | `server` |
   | Build Command | `npm ci && npm run build` |
   | Start Command | `npm start` |
   | Health Check Path | `/api/health` |
   | Instance Type | Free (or Starter) |
   | Auto-Deploy | On commit (optional) |

   `server/package.json` has `"engines": { "node": ">=22" }`; set the Node version to 22 in Render if prompted. The app binds `0.0.0.0` on Render's `PORT` automatically.

4. **Environment → Add Environment Variable**:

   | Key | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | Atlas connection string from Section 1 |
   | `JWT_SECRET` | Long random string, **at least 32 characters** (e.g. `openssl rand -hex 48`) |
   | `CLIENT_URL` | Frontend origin, e.g. `https://mingloo-web.onrender.com` (set after creating the static site in Section 4; comma-separate if you have preview/custom domains) |
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SECRET_KEY` | Supabase secret key (server-only) |
   | `SUPABASE_BUCKET_NAME` | `dating-media` |

   Optional (defaults shown in `.env.example`): `JWT_EXPIRES_IN=7d`, `BCRYPT_ROUNDS=12`, `SUPABASE_SIGNED_UPLOAD_EXPIRES_SECONDS=600`, `SUPABASE_SIGNED_DOWNLOAD_EXPIRES_SECONDS=3600`, `SUPABASE_FREE_TIER_LIMIT_BYTES=1073741824`, `USER_STORAGE_LIMIT_BYTES=536870912`, `MAX_*_MB`, `SIGNUP_BONUS_COINS=100`, `TRUST_PROXY=1`, `CORS_ORIGIN` (extra origins), `ADMIN_ID` / `ADMIN_PASSWORD` (separate admin panel login for `/admin`, server-only), `ADMIN_SESSION_HOURS=12` (admin session lifetime), `PAYMENT_ORDER_TTL_MINUTES=30` (pending UPI order lifetime).

   Payment review and chat notification emails use Brevo (free 300/day; recommended) or Resend. Add `BREVO_API_KEY`, `EMAIL_FROM` (a sender email verified in Brevo), and `ADMIN_NOTIFICATION_EMAIL` (optional when `ADMIN_ID` is an email address) to the **backend service** environment. Resend is also supported via `RESEND_API_KEY` instead of `BREVO_API_KEY`. The in-site payment and chat notifications do not depend on email configuration.

   Browser push alerts need `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in the **backend service** environment. From the `server` directory, generate one stable key pair with `npx web-push generate-vapid-keys`, use a contact such as `mailto:admin@example.com` for `VAPID_SUBJECT`, and keep the private key out of the repository. Users then enable push alerts from the notification bell on each device.

   Do **not** set `PORT` — Render injects it. Startup fails fast with a clear error if any production-required variable is missing or `JWT_SECRET` is shorter than 32 characters.

5. Deploy. Once live, verify:
   ```text
   GET https://<api-service>.onrender.com/api/health
   → { "status": "ok", "database": { "connected": true, ... }, "storage": { "configured": true, ... }, "realtime": { "connected": true } }
   ```
   The first request after 15 minutes of inactivity on the free plan may take ~30–60 seconds (cold start). Free instances also have ephemeral disks; this app keeps no local state (all data is in Atlas/Supabase).

6. Socket.IO is served from the same service and port; Render supports WebSockets on Web Services. No separate WebSocket URL or extra port is needed.

---

## 4. Frontend — Render Static Site

1. In Render: **New + → Static Site** and connect the same repository.
2. Configure:

   | Setting | Value |
   | --- | --- |
   | Name | `mingloo-web` (or any) |
   | Root Directory | *(leave empty / repository root)* |
   | Build Command | `npm ci && npm run build` |
   | Publish Directory | `dist` |
   | Environment | `Node` (Vite 8 / TypeScript 6) |

3. **Environment** (these are baked in at build time — redeploy after changing):

   | Key | Value |
   | --- | --- |
   | `VITE_API_URL` | `https://<api-service>.onrender.com/api` |

   Optional: `VITE_SOCKET_URL` — defaults to the API host without `/api` (`https://<api-service>.onrender.com`), so normally leave it unset.

   Do **not** add server secrets here. Only `VITE_*` values that are safe to ship in browser JavaScript belong in the static site.

4. **Redirects/Rewrites → Add Rule**:
   - Source: `/*`
   - Destination: `/index.html`
   - Action: **Rewrite**

   This provides the SPA fallback for `/login`, `/signup`, `/chat/:conversationId`, `/wallet`, etc. `vercel.json` in the repo does the same if you deploy on Vercel instead; `public/_redirects` is not required on Render when the rewrite rule is configured.

5. Deploy the static site, then copy its final URL (`https://<web-service>.onrender.com`) into the backend's `CLIENT_URL` environment variable in Render and let the backend redeploy. CORS and Socket.IO origins must match this origin exactly (scheme + host, no trailing slash).

6. Open the static site in a browser. Sign up, complete onboarding, open chat, and check the **Live** indicator to confirm Socket.IO connectivity. Camera/microphone features require HTTPS, which Render provides.

---

## 4A. Android app (Capacitor) and Google Play Billing

The Android wrapper lives in `android/` and is built with Capacitor 7 (`capacitor.config.ts`, app ID `com.mingloo.app` — confirm this package name before creating the Play Console app).

**Owner setup in Google Play Console / Google Cloud (required before publishing):**

1. Create the app in Play Console with the same package name (`com.mingloo.app`) and upload an Android App Bundle (`.aab`) signed with your upload/release key. Keep the keystore outside the repo.
2. Create the in-app products (one-time, consumable) and subscriptions with these exact product IDs (mapped in `server/src/services/wallet.service.ts`):
   - One-time products: `mingloo_coins_500`, `mingloo_coins_1200`, `mingloo_coins_3000`
   - Subscriptions: `mingloo_weekly_300` (weekly, auto-renewing), `mingloo_monthly_1500` (monthly, auto-renewing)
   - Set prices in Play Console to match the plan prices; the app shows the localized Play price when available.
3. Link the app to a Google Cloud project, enable the **Google Play Android Developer API**, create a service account with Play Console API access ("View financial data" / app information permissions), and download its JSON key. Set on the backend (Render):
   - `GOOGLE_PLAY_PACKAGE_NAME=com.mingloo.app`
   - `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<single-line JSON key>`
4. Set up Real-time Developer Notifications (RTDN): create a Pub/Sub topic, grant the Play Console service account publish rights, configure the topic in Play Console, and create a push subscription pointing to `https://<api-service>.onrender.com/api/billing/google/rtdn?token=<GOOGLE_PLAY_RTDN_SECRET>`. Set `GOOGLE_PLAY_RTDN_SECRET` to the same long random value on the backend. RTDN drives subscription renewals, cancellations, refunds and revocations even when the app is not open.
5. In Play Console: complete the **App content** declarations — age rating (dating app, 18+), target audience (adults only), Data safety (account creation, messages, photos/videos, audio, purchase history, account deletion via in-app Profile → Delete account), and provide the privacy policy URL (`/privacy`) and community guidelines URL (`/community-guidelines`). Restrict the app's availability to adults as required.
6. Google Play's billing requirement: inside the Play-distributed app, coin packs and subscriptions must use Google Play Billing. The backend automatically rejects website UPI order creation when the request comes from Android (`x-client-platform: android` → `403 USE_GOOGLE_PLAY_BILLING`), and the Android app hides the UPI/QR flow. The website keeps the manual UPI flow.

**Build commands (need Java 17+ and Android SDK / Gradle, not required on Render):**

```bash
npm install
npm run build                 # builds web assets into dist/
npx cap sync android          # copies web assets + plugins into android/
cd android
./gradlew assembleDebug       # local debug APK
./gradlew bundleRelease       # Play Store AAB (configure signing first)
```

Open `android/` in Android Studio if you prefer. Camera, microphone and notification permissions are declared in `android/app/src/main/AndroidManifest.xml`; cleartext HTTP is disabled and the app requires the HTTPS API URL (`VITE_API_URL=https://<api-service>.onrender.com/api`) at build time.

**Verification honestly pending owner setup:** live Google Play purchase verification, RTDN delivery and Play Console declarations cannot be tested until the package name, service account JSON, product IDs and Play Console app exist. Backend logic is covered by mocked API tests.

---

## 5. Environment Variable Summary

Backend (Render Web Service):

| Required | Example |
| --- | --- |
| `NODE_ENV=production` | |
| `MONGODB_URI` | `mongodb+srv://user:pass@cluster.mongodb.net/dating_app?retryWrites=true&w=majority` |
| `JWT_SECRET` | 32+ random chars |
| `CLIENT_URL` | `https://mingloo-web.onrender.com` |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` / `service_role` key |
| `SUPABASE_BUCKET_NAME` | `dating-media` |

Frontend (Render Static Site):

| Required | Example |
| --- | --- |
| `VITE_API_URL` | `https://mingloo-api.onrender.com/api` |

Optional for Android / Google Play (server env; see Section 4A):

| Key | Purpose |
| --- | --- |
| `GOOGLE_PLAY_PACKAGE_NAME` | Android package name (defaults to `com.mingloo.app` in code; confirm in Play Console) |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Service account JSON key with Play Developer API access |
| `GOOGLE_PLAY_RTDN_SECRET` | Shared token verified on the Pub/Sub RTDN push URL |
| `REPEAT_OFFENDER_THRESHOLD` | Upheld moderation actions before repeat-offender flag (default 3) |

Full annotated templates: [`.env.example`](.env.example) and [`server/.env.example`](server/.env.example).

See [`GOOGLE_PLAY_COMPLIANCE.md`](GOOGLE_PLAY_COMPLIANCE.md) for the full compliance audit status and remaining owner actions.

---

## 6. Post-Deploy Checklist

- [ ] `GET /api/health` returns `200` with `database.connected: true` and `storage.configured: true`.
- [ ] Register two test users (one female, one male) and complete onboarding.
- [ ] Login/logout and reload persistence work (`mingloo_jwt_token` in localStorage; `/api/auth/me` restores the session).
- [ ] Start a chat, send text; second browser session receives it live without refresh.
- [ ] Send an image/video/document/voice note: browser `PUT`s directly to Supabase (no upload request body passes through Express), then the message appears with a working signed URL.
- [ ] Gift flow: sender balance decreases, female recipient's wallet increases live; insufficient-coins error appears when balance is too low.
- [ ] Visit your own `/profile/:userId`: edit details at `/profile/edit` (display name, unique username, bio, gender, DOB, location, website, privacy switches), upload + crop an avatar and cover, and confirm they persist after reload.
- [ ] Open another member's profile: Follow/Unfollow updates both the button and the real follower/following counts and lists after refresh; self-profile shows Edit instead of Follow.
- [ ] Create a post with 1–10 images/videos, confirm square thumbnails in the responsive 3-column gallery, infinite scroll pagination, hover counts, and the post viewer modal.
- [ ] Like/unlike and comment from a second account; the post owner can delete any comment and can delete the post, which removes its Storage objects and updates the profile Posts count.
- [ ] Unauthenticated requests to `/api/profiles/me`, `/api/posts`, `/api/users/:id/followers`, etc. return `401`; public profile responses never include `email`, `passwordHash`, or `date_of_birth`, and hidden gender/age are omitted.
- [ ] Unauthenticated request to `/api/auth/me` returns `401`; a different user cannot read another chat or delete another user's media (`403`).
- [ ] Browser console shows no CORS errors; Socket.IO connects to the backend origin (not localhost).
- [ ] Camera capture and video call work over HTTPS between two logged-in users who share a chat.

---

## 7. Local Verification (before deploying)

```bash
npm install
npm --prefix server install
cp .env.example .env          # fill in values
npm run lint                  # oxlint
npm run build                 # frontend type-check + build
npm --prefix server run build # backend TypeScript build
npm --prefix server test      # integration/API suite (in-memory MongoDB; never production)
npm run dev:all               # API on :5000, Vite on :5173
```

For a production-like local run of the API:

```bash
npm --prefix server run build
$env:NODE_ENV = 'production'  # PowerShell; use export on bash
npm --prefix server run start
```

---

## 8. Operational Notes and Limitations

- **Single backend instance:** Socket.IO rooms and the rate limiter / signed-URL caches are in-memory. Render's free plan runs one instance, which is fine. If you scale to multiple instances, add a Socket.IO adapter (e.g. Redis) with sticky sessions and a shared rate-limit store.
- **Website manual UPI payments:** the website has no payment gateway. Coin plans on the website are paid by scanning a UPI QR generated from the saved UPI ID; the user submits the UTR or a payment screenshot (provisional credit pending admin review) and an admin verifies the credit against the bank statement (optionally uploading a CSV) before coins are credited. Set `ADMIN_ID` and `ADMIN_PASSWORD` before accepting real money (the `/admin` panel has its own separate login; normal user accounts cannot open it), and treat a QR code, screenshot or UTR as unverified until it appears in the statement. Do not use an unapproved personal UPI account.
- **Android / Google Play Billing:** the Play-distributed Android app must sell digital coins and subscriptions only through Google Play Billing (Google Play policy). The backend verifies purchase tokens with the Google Play Developer API, credits idempotently, acknowledges/consumes purchases and handles refunds/revocations via RTDN or restore. Website UPI order creation is blocked from the Android client. Configure `GOOGLE_PLAY_*` env vars and the Play Console items described in Section 4A before release.
- **Moderation and 18+ enforcement:** date of birth is validated server-side (18–120), and underage/incomplete accounts are excluded from discovery, matching and chat. Reports, blocks, content removal, warnings, suspension, bans, repeat-offender detection and an audit log are available in `/admin` (Trust & Safety panel). See the Community Guidelines page for the member-facing rules.
- **Password reset:** registration/login are fully backed by JWT + bcrypt, but password-reset email delivery is not configured; users see an explanatory message.
- **TURN for calls:** WebRTC uses public STUN servers. Users behind restrictive NATs may need a TURN server (add credentials to `ICE_SERVERS` in `src/call/CallProvider.tsx` and configure via Vite env if desired).
- **Secrets rotation:** if `JWT_SECRET` changes, all existing sessions are invalidated (clients are signed out). If the Supabase secret key leaks, rotate it in Supabase and update Render.
- **Free-tier cold starts:** Render free web services spin down after inactivity (~15 min) and Supabase free projects can pause after extended inactivity; both wake with a short delay.
- **Repo hygiene:** `.env` and `.env.*` are git-ignored except `.env.example`; the old tracked `.env.production` with stale Firebase values was removed. A GitHub Actions workflow (`.github/workflows/deploy.yml`) runs lint and both production builds on push/PR to `main`.
