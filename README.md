# Mingloo

A dating and real-time chat app with a coin economy: email/password sign-in, swipe-to-discover profiles, social profiles with posts/followers/comments, live 1:1 messaging, emoji gifts, a coin wallet, weekly/monthly/top-up coin plans, media messages, and WebRTC video calls.

- **Frontend:** React 19, TypeScript, Vite, React Router, Tailwind CSS v4, Lucide icons, Socket.IO client
- **Android app:** Capacitor 7 wrapper (`android/`, package `com.mingloo.app`) with Google Play Billing via `capacitor-plugin-cdv-purchase`
- **Backend:** Node.js 22+, Express, TypeScript, Socket.IO, JWT (`jsonwebtoken`) + `bcrypt`, Zod validation, Google Play Developer API purchase verification
- **Database:** MongoDB (MongoDB Atlas in production) via Mongoose — profiles, follows, posts, likes, comments, chats, messages, gifts, wallets, plans, subscriptions, reports, blocks, moderation actions, Google Play purchases, and media metadata
- **Media storage:** Supabase Storage — private bucket, short-lived signed direct uploads/downloads. Only metadata lives in MongoDB; binaries never touch the app server or database.
- **Deployment:** Render (Web Service + Static Site), MongoDB Atlas M0, Supabase Storage. Step-by-step instructions are in [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Features

- **Email authentication** backed by the Express API: `POST /api/auth/register` and `POST /api/auth/login` issue a signed JWT stored in `localStorage` and sent as `Authorization: Bearer <token>`. Passwords are hashed with bcrypt. No Firebase project is required. Session restoration caches the last verified profile/wallet snapshot (cleared on logout, account deletion or auth expiry) so returning members open immediately while `/api/auth/me` revalidates in the background; the server verifies the JWT on every request and `/api/auth/me` now returns only the profile/wallet/subscription summary without loading wallet transaction history or seeding catalogs.
- **Free welcome coins** granted once at registration (default `100`, configurable with `SIGNUP_BONUS_COINS`).
- **Real-time 1:1 chat** over Socket.IO, authenticated with the same JWT. Messages, gifts, read receipts, wallet updates, and call signaling are pushed live.
- **Media messages:** images up to 10 MB, videos up to 50 MB, audio/voice up to 10 MB, documents up to 10 MB. The browser uploads directly to Supabase with a signed URL and reports progress; the backend verifies the object metadata before the message is accepted.
- **Camera capture:** take a photo or record a video (up to 1 minute, 50 MB) from the chat composer with live preview and Retake/Send.
- **WhatsApp-style chat composer:** rounded composer with paperclip, gift button and dynamic microphone/Send button; the attachment sheet includes camera, photos/videos, documents and audio; the gift button opens the emoji gift picker; staged previews upload only on send with progress and retryable errors; voice recording shows Cancel/Stop and creates a playable preview before sending; Enter sends and Shift+Enter adds a newline; responsive mobile bottom sheet and safe-area padding.
- **Paid emoji gifts:** sending a gift atomically debits the sender's coins. If the recipient's gender is `female`, the full gift value is credited to her wallet in real time; other genders receive the gift message without coins.
- **Coin wallet** with live balance and transaction history.
- **Top-up plans (website):** one-time packs plus weekly and monthly plans. Paid manually by UPI QR: the backend creates a payment order with a unique reference, the user pays in their own UPI app and submits the UTR or a payment screenshot (provisional credit pending review), and an admin verifies the credit against the bank statement before coins are confirmed. Website plans do not auto-renew.
- **Top-up plans (Android / Google Play):** in the Play-distributed Android app, coin packs are one-time in-app products and weekly/monthly plans are auto-renewing subscriptions billed through Google Play Billing. The backend verifies purchase tokens with the Google Play Developer API, credits idempotently, acknowledges/consumes purchases, syncs renewals/refunds/revocations via restore and RTDN, and blocks the UPI flow from Android (`403 USE_GOOGLE_PLAY_BILLING`). The website UPI flow stays separate.
- **Adults only (18+):** date of birth is required and validated server-side (18–120). Underage or incomplete accounts are blocked from discovery, profiles, follow, likes, posts, comments and chat; the Play Console age-rating/audience declaration is an owner action.
- **Safety & moderation:** report profiles, posts, comments, messages and media; block members; automated objectionable-content filtering (sexual exploitation, harassment, spam, impersonation, compensated dating/escort solicitation); server-side account status (active/suspended/banned) with session token revocation; admin Trust & Safety panel with a report queue, content removal, warnings, suspension, bans, repeat-offender detection and moderation audit log. Member-facing rules are published at `/community-guidelines`.
- **Real-time video calls:** WebRTC peer-to-peer audio/video, with signaling relayed over authenticated Socket.IO. Calls are only allowed between users who share a chat.
- **Social profiles (`/profile/:userId`):** cover photo + avatar rounded header, display name, unique `@username`, verified badge, bio (150 chars), optional location/website, member-since date, and real Posts / Followers / Following counts from MongoDB. Members control whether their gender and age are shown; email, password hashes and exact birth dates are never exposed publicly.
- **Edit profile (`/profile/edit`):** update display name, unique username (live availability check), bio, gender, date of birth, location, website, and privacy toggles. Avatar and cover images are picked, cropped/positioned in-browser with a canvas crop modal (drag, zoom, reset), and uploaded straight to Supabase Storage when saving. Invalid files are rejected before uploading.
- **Posts & gallery:** create posts with up to 10 photos/videos (images up to 10 MB, videos up to 50 MB) and a caption (2200 chars). Posts render in a responsive 2/3-column square-thumbnail gallery with hover like/comment counts, infinite scroll pagination, and a post viewer modal with media carousel, likes, comments and owner-only deletion. Deleting a post also removes its Storage objects (metadata marked `deleted`).
- **Follow graph:** follow/unfollow other members (no self-follow, no duplicates thanks to a unique compound index) with persistent follower/following counts and paginated follower/following lists. Profile links are used from discovery, chat headers and message sender avatars, and connection lists.
- **Admin member management (`/admin`):** signed-in admins can search members by name, username, email or ID, view account status/age/open reports, then permanently delete an account with a typed `DELETE` confirmation. Deletion removes the profile, uploaded media objects, posts and their comments/likes, the member's comments/likes/follows, direct chats/messages, wallet/transactions, subscriptions, purchases, payment orders, reports, blocks, moderation actions and Google Play purchase records. Deleted accounts lose API access immediately even if an old JWT is still unexpired. The admin panel also includes the Trust & Safety moderation queue (reports, resolve actions, restore account, audit log).
- **Likes & comments:** per-user idempotent likes/unlikes and comments (500 chars) on posts; the comment author and the post owner can delete a comment.

## Project Structure

```text
.
├── src/                       # React frontend (web + Capacitor WebView content)
├── server/                    # Express + Socket.IO backend (own package.json)
├── android/                   # Capacitor Android project (Gradle)
├── capacitor.config.ts        # Capacitor config (appId com.mingloo.app)
├── DEPLOYMENT.md              # Render + MongoDB Atlas + Supabase + Play setup guide
├── GOOGLE_PLAY_COMPLIANCE.md  # Compliance audit status, fixes and owner actions
├── .env.example               # Environment template (copy to .env for local dev)
├── docker-compose.yml         # Optional self-hosted API + MongoDB stack
└── vercel.json                # Optional static deployment config for Vercel
```

## Local Development

### Prerequisites

- Node.js **22 or newer** (required by the backend and `engines` field)
- MongoDB 7+ running locally (or a MongoDB Atlas connection string)
- A Supabase project with a private bucket (only needed for uploads/media; the API still starts without it in development, and media routes return `503`)

### 1. Install

```bash
npm install
npm --prefix server install
```

### 2. Configure environment

Copy the template and fill in your values:

```bash
cp .env.example .env
# optional: copy server/.env.example server/.env (overrides the root .env)
```

Root `.env` is loaded by both Vite (`VITE_*` variables) and the backend (server variables). Key variables:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB / Atlas connection string (required) |
| `JWT_SECRET` | JWT signing secret (required; 32+ chars in production) |
| `CLIENT_URL` | Frontend origin(s) allowed by CORS/Socket.IO, comma-separated |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase server-only secret key (never expose to the browser) |
| `SUPABASE_BUCKET_NAME` | Private bucket name (default `dating-media`) |
| `VITE_API_URL` | Frontend API base, e.g. `https://your-api.onrender.com/api` |
| `VITE_SOCKET_URL` | Optional; defaults to the API host without `/api` |

See [`.env.example`](.env.example) and [`server/.env.example`](server/.env.example) for the full list with defaults and comments. Real `.env` files are git-ignored — never commit secrets.

### 3. Run

```bash
# Frontend (http://localhost:5173) + backend (http://localhost:5000) together
npm run dev:all

# Or individually
npm run server:dev
npm run dev
```

Other scripts:

```bash
npm run build            # type-check + build frontend into dist/
npm run server:build     # compile backend TypeScript into server/dist/
npm run server:start     # run compiled backend (node dist/server.js)
npm run lint             # oxlint
npm run restart          # Windows helper that frees ports 5000/5173 and restarts both
```

## API Overview

All endpoints are prefixed with `/api`. Everything except `/api/health`, `/api/auth/register`, and `/api/auth/login` requires `Authorization: Bearer <jwt>`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check (database, storage, realtime status) |
| `POST` | `/api/auth/register` | Create account `{ email, password, name? }` → JWT + profile + wallet |
| `POST` | `/api/auth/login` | Sign in `{ email, password }` → JWT + profile + wallet |
| `GET` | `/api/auth/me` | Current profile, wallet, active subscription |
| `DELETE` | `/api/auth/me` | Delete own account (cascades profile, content, chats, wallet, purchases, safety records) and revoke the session |
| `GET` | `/api/profiles/me` | Same as `/api/auth/me` |
| `PUT` | `/api/profiles/me` | Update own profile: `display_name`, `username`, `bio`, `gender`, `date_of_birth` (`YYYY-MM-DD`), `location`, `website`, `show_gender`, `show_age`, `avatar_url`, `avatarMediaId`, `coverMediaId` |
| `GET` | `/api/profiles/username-available?username=...` | Check username availability (excludes own account) |
| `GET` | `/api/profiles/users` | List other onboarded users |
| `GET` | `/api/profiles/users/:userId` | Public profile with stats, `is_following`, `is_self`, privacy-filtered gender/age |
| `POST` | `/api/users/:userId/follow` | Follow a member (idempotent; self-follow rejected) → `{ following, followers_count }` |
| `DELETE` | `/api/users/:userId/follow` | Unfollow a member (idempotent) → `{ following, followers_count }` |
| `GET` | `/api/users/:userId/followers?page=&limit=` | Paginated follower cards |
| `GET` | `/api/users/:userId/following?page=&limit=` | Paginated following cards |
| `POST` | `/api/posts` | Create a post `{ caption?, mediaIds[] }` using owned, ready `post`-scope media (1–10 items) |
| `GET` | `/api/posts/user/:userId?page=&limit=` | Paginated posts for a profile, newest first |
| `GET` | `/api/posts/:postId` | Single post with viewer-specific `liked_by_me` / `is_owner` |
| `DELETE` | `/api/posts/:postId` | Owner-only delete; cascades likes/comments and marks post media deleted |
| `POST` | `/api/posts/:postId/like` | Like a post (idempotent) → `{ liked, likes_count }` |
| `DELETE` | `/api/posts/:postId/like` | Unlike a post (idempotent) → `{ liked, likes_count }` |
| `GET` | `/api/posts/:postId/comments?page=&limit=` | Paginated comments oldest first, with `can_delete` |
| `POST` | `/api/posts/:postId/comments` | Add a comment `{ text }` (1–500 chars) |
| `DELETE` | `/api/posts/:postId/comments/:commentId` | Delete a comment (author or post owner only) |
| `POST` | `/api/upload/presign` | Create pending media record + signed Supabase upload URL |
| `POST` | `/api/upload/complete` | Verify uploaded object metadata and mark media `ready` |
| `GET` | `/api/media/:mediaId` | Media metadata (owner, or participant for chat media) |
| `GET` | `/api/media/:mediaId/url` | Fresh signed download URL |
| `DELETE` | `/api/media/:mediaId` | Owner-only delete from Supabase + mark deleted; rejects media still attached to a post (`409 MEDIA_IN_USE`) |
| `GET` | `/api/chats/conversations` | List own conversations (alias: `GET /api/chats`) |
| `POST` | `/api/chats/conversations` | Start/get direct chat `{ userId }` |
| `GET` | `/api/chats/conversations/:id/messages` | Message history |
| `POST` | `/api/chats/conversations/:id/messages` | Send text `{ content }` or media message `{ mediaId }` |
| `POST` | `/api/chats/conversations/:id/gifts` | Send gift `{ giftId }` |
| `GET` | `/api/wallet` | Wallet balance, active subscription, transaction history |
| `GET` | `/api/wallet/gifts` | Gift catalog |
| `GET` | `/api/wallet/plans` | Coin plans (includes `google_play_product_id` mapping) |
| `POST` | `/api/wallet/purchase` | Always `409 UPI_PAYMENT_REQUIRED` — plans are bought through the UPI order flow on the website or Google Play Billing in the Android app |
| `POST` | `/api/wallet/subscriptions/:id/cancel` | Cancel a website subscription (Google Play subscriptions are cancelled in Google Play; returns `409 GOOGLE_PLAY_SUBSCRIPTION_MANAGEMENT`) |
| `POST` | `/api/payments/orders` | Create/reuse a pending UPI payment order `{ planId }` (price read from the plan, QR + UPI URI generated); Android clients (`x-client-platform: android`) receive `403 USE_GOOGLE_PLAY_BILLING` |
| `GET` | `/api/payments/orders` | Own payment history (last 30) |
| `GET` | `/api/payments/orders/:id` | One own order (QR details only while pending) |
| `POST` | `/api/payments/orders/:id/utr` | Submit UTR `{ utr }` — keeps the order `pending`; not proof of payment |
| `GET` | `/api/billing/config` | Google Play Billing config: enabled flag + mapped product IDs (`inapp` coin packs, `subs` subscriptions) |
| `POST` | `/api/billing/google/verify` | Verify a Google Play purchase token server-side and credit coins/subscription idempotently |
| `POST` | `/api/billing/google/restore` | Re-sync own Google Play purchases/subscriptions (restores missing credit, renewals, refunds/revocations) |
| `GET` | `/api/billing/google/purchases` | Own Google Play purchase history |
| `POST` | `/api/billing/google/rtdn` | Google Play Real-time Developer Notifications webhook (Pub/Sub push, protected by `?token=GOOGLE_PLAY_RTDN_SECRET`) |
| `POST` | `/api/reports` | Report a user, post, comment, message or media item `{ targetType, targetId, reason, details? }` |
| `GET` | `/api/reports/mine` | Reports submitted by the current user |
| `GET` | `/api/users/blocked` | Members blocked by the current user |
| `POST` | `/api/users/:userId/block` | Block a member (idempotent) |
| `DELETE` | `/api/users/:userId/block` | Unblock a member |
| `GET` | `/api/admin/users` | Admin: list/search members `?search=&page=&limit=` (sanitized, no password hash; includes account status, age, open reports, strikes) |
| `DELETE` | `/api/admin/users/:id` | Admin: permanently delete a member and all related data (full cascade) |
| `GET` | `/api/admin/moderation/reports` | Admin: moderation report queue `?status=&page=&limit=` with stats and repeat-offender flags |
| `POST` | `/api/admin/moderation/reports/:reportId/resolve` | Admin: resolve a report `{ action: dismiss\|remove_content\|warn\|suspend\|ban, note?, suspendDays? }` |
| `GET` | `/api/admin/moderation/actions` | Admin: moderation audit log |
| `POST` | `/api/admin/moderation/users/:userId/status` | Admin: set a member's account status `{ status: active\|suspended\|banned, reason?, suspendDays? }` (revokes sessions) |
| `GET` | `/api/admin/payments/config` | Admin: UPI configuration |
| `PUT` | `/api/admin/payments/config` | Admin: save UPI ID, payee name, optional reference QR image |
| `GET` | `/api/admin/payments/orders` | Admin: order queue `?status=&page=&limit=` |
| `POST` | `/api/admin/payments/orders/:id/verify` | Admin: verify bank credit and credit coins exactly once |
| `POST` | `/api/admin/payments/orders/:id/reject` | Admin: reject `{ reason }` (keeps the UTR for audit) |
| `POST` | `/api/admin/payments/orders/:id/retry-credit` | Admin: recover a credit that failed mid-way |
| `POST` | `/api/admin/payments/reconcile` | Admin: bank-statement CSV reconciliation `{ csv }` |

### Realtime (Socket.IO)

Connect with `io(socketBaseUrl, { auth: { token: jwt } })`. Unauthenticated sockets are rejected with `UNAUTHORIZED`.

- **Server → client events:** `connected`, `message:new` (`{ conversationId, message }`), `message:read`, `notification:new`, `wallet:updated`, `subscription:updated`, `call:signal`, `call:unavailable`, `pong`.
- **Client → server:** `message:send`, `chat:join`, `chat:leave`, `message:read`, and `realtime:message` envelopes (`ping`, `message:read`, call signaling `call:invite | call:accept | call:reject | call:offer | call:answer | call:ice | call:end`).
- Call signaling is only relayed between users who share a chat, and the server stamps the sender ID.

## Security Notes

- CORS and Socket.IO origins come from `CLIENT_URL` / `CORS_ORIGIN` (comma-separated allowlist); production refuses to start without `CLIENT_URL`, `JWT_SECRET` (32+ chars), and Supabase settings.
- Helmet security headers, `x-powered-by` disabled, JSON body limit `2mb` (large enough for a bank-statement CSV upload), rate limiting on all API routes plus stricter limits on auth, social actions (follows, posts, likes, comments) and payment endpoints, and `trust proxy` set for a single Render proxy hop.
- Public profiles never include email, password hash, exact date of birth, or internal fields. Gender and age are only exposed to other members when the owner opts in (`show_gender`, `show_age`).
- Upload scopes are restricted per use: `profile` and `cover` accept images up to 5 MB, `gallery` and `post` accept images up to 10 MB or videos up to 50 MB, and `chat` accepts chat media. A post can only reference ready media that the same user uploaded with the `post` scope.
- Follow pairs and post likes are unique per pair/user at the database level (compound unique indexes), and all mutations re-check ownership/permissions on the server.
- Passwords are bcrypt-hashed (cost 12 by default); login uses a constant-time dummy hash check for unknown emails.
- Uploads use a MIME/extension allowlist and per-category size limits; object metadata is verified against the declared type/size on completion. No local disk or server-memory upload buffering is used.
- Storage quotas are enforced before upload and on completion: default 1 GB total bucket quota and 512 MB per user, with stale pending uploads cleaned up periodically.
- Supabase secret key and JWT secret are server-only; no server secret is ever exposed as a `VITE_*` variable.

## Notes and Limitations

- Website payments are manual UPI QR transfers with admin verification — there is no payment gateway on the website. A QR code, screenshot or UTR is never treated as proof of payment; provisional credit from a screenshot still needs admin review against the bank statement, and crediting is atomic/exactly-once. Admin panel access uses a separate login (`ADMIN_ID` / `ADMIN_PASSWORD` server env vars, short-lived admin token); normal user accounts cannot open `/admin`. Set those before accepting real money.
- The Play-distributed Android app uses Google Play Billing exclusively for digital purchases (no external UPI links); purchase tokens are verified server-side with the Google Play Developer API. Live purchase testing requires the Play Console app, product IDs, service account JSON and RTDN setup (owner actions — see [`GOOGLE_PLAY_COMPLIANCE.md`](GOOGLE_PLAY_COMPLIANCE.md)). The website UPI flow continues to work separately.
- Android native builds require Java 17+ and the Android SDK/Gradle (not installed in every dev environment); the `android/` project is scaffolded and synced, but a compiled release `.aab` and on-device Play Billing testing are owner actions.
- **Distance labels:** Discover and other members' profiles show deterministic simulated distances from `src/lib/discovery.ts` (`simulatedDistanceKm`) because no geolocation is stored; your own profile omits the distance. This is demo behavior; add real consented location or remove the distance display before a public/Play release (tracked in [`GOOGLE_PLAY_COMPLIANCE.md`](GOOGLE_PLAY_COMPLIANCE.md)).
- Backend integration tests: `npm --prefix server test` runs the real Express/Socket.IO app against an in-memory MongoDB (never production data). Current compliance and verification status, including owner-blocked items, is documented in [`GOOGLE_PLAY_COMPLIANCE.md`](GOOGLE_PLAY_COMPLIANCE.md).
- Reports, blocks, content removal, warnings, suspensions, bans, repeat-offender detection and the moderation audit log are available in `/admin` → Trust & Safety. Automated content filtering is a heuristic and may require tuning.
- Password reset isn't wired to an email provider; users see an explanatory message.
- Video calls use public STUN servers and peer-to-peer media; add a TURN server for restrictive NATs. Camera/microphone require HTTPS (or localhost).
- Single-instance realtime: if you scale the backend beyond one instance, add a Socket.IO adapter (e.g. Redis) and sticky sessions, and move rate-limit/signed-URL caches to shared storage.
- See [`DEPLOYMENT.md`](DEPLOYMENT.md) for production setup, and [`server/README.md`](server/README.md) for backend details.

## Operator & Contact

- **Mingloo** is operated by **YOGENDRA**.
- For business and payment-related queries: [mingloo143@gmail.com](mailto:mingloo143@gmail.com).
- © Mingloo. All rights reserved.
