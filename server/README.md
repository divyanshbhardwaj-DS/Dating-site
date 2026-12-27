# Mingloo API Server

Express + TypeScript backend for the Mingloo dating/chat app.

- **Auth:** email/password accounts with bcrypt hashes and HS256 JWTs (`jsonwebtoken`). No Firebase dependency.
- **Database:** MongoDB via Mongoose (MongoDB Atlas in production). Stores profiles, follows, posts, likes, comments, chats, messages, gifts, wallets, transactions, plans, purchases, subscriptions, and media metadata. Binaries are never stored in MongoDB.
- **Realtime:** Socket.IO served on the same HTTP server, authenticated with the same JWT. Chat messages, gifts, read receipts, wallet updates, notifications, and WebRTC call signaling.
- **Browser push:** Web Push subscriptions are stored per user/device and chat messages are sent through the service worker. Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in the server environment; users opt in from the notification bell.
- **Storage:** Supabase Storage private bucket. The browser uploads directly to Supabase using short-lived signed upload URLs; the server verifies object metadata on completion, issues signed download URLs, and deletes objects on request.
- **Security:** CORS allowlist, Helmet, per-route rate limiting, Zod request validation, MIME/size validation, quota enforcement, owner/participant authorization.

## Requirements

- Node.js **22 or newer**
- MongoDB 7+ (local) or a MongoDB Atlas cluster
- A Supabase project with a **private** Storage bucket (required in production; media routes return `503` if unconfigured in development)

## Install

From the repository root:

```bash
npm --prefix server install
```

## Environment

The server loads the repository-root `.env` first, then `server/.env` (if present) with override. In production (Render), set variables directly in the service's Environment tab.

### Required

| Variable | Notes |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string, e.g. `mongodb+srv://user:pass@cluster.mongodb.net/dating_app?retryWrites=true&w=majority` |
| `JWT_SECRET` | Random secret; must be at least 32 characters when `NODE_ENV=production` |
| `CLIENT_URL` | Allowed frontend origin(s), comma-separated. Required in production |
| `SUPABASE_URL` | Supabase project URL, e.g. `https://<ref>.supabase.co`. Required in production |
| `SUPABASE_SECRET_KEY` | Supabase **secret** API key (server-only). Required in production |
| `SUPABASE_BUCKET_NAME` | Private bucket name, e.g. `dating-media`. Required in production |

### Optional

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `5000` | Render sets this automatically |
| `HOST` | `0.0.0.0` | Bind host; keep default for Render/containers |
| `NODE_ENV` | `development` | Use `production` on Render |
| `TRUST_PROXY` | `1` | Number of reverse-proxy hops; `1` is correct for Render. Set `false` to disable |
| `CORS_ORIGIN` | — | Extra allowed origins (comma-separated), merged with `CLIENT_URL` |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `BCRYPT_ROUNDS` | `12` | bcrypt cost (4–15) |
| `SUPABASE_PUBLISHABLE_KEY` | — | Optional publishable/anon key (not needed for server operations; never use the secret key in the browser) |
| `SUPABASE_SIGNED_UPLOAD_EXPIRES_SECONDS` | `600` | Clamped 60–3600 |
| `SUPABASE_SIGNED_DOWNLOAD_EXPIRES_SECONDS` | `3600` | Clamped 60–604800 |
| `SUPABASE_FREE_TIER_LIMIT_BYTES` | `1073741824` (1 GB) | Total bucket quota enforced by the app |
| `USER_STORAGE_LIMIT_BYTES` | `536870912` (512 MB) | Per-user quota |
| `MAX_PROFILE_IMAGE_MB` | `5` | Profile image max |
| `MAX_GALLERY_IMAGE_MB` | `10` | Gallery image max |
| `MAX_IMAGE_MB` | `10` | Chat image max |
| `MAX_VIDEO_MB` | `50` | Video max (matches Supabase free-tier per-file limit) |
| `MAX_AUDIO_MB` | `10` | Audio max |
| `MAX_VOICE_MB` | `10` | Voice note max |
| `MAX_DOCUMENT_MB` | `10` | Document max |
| `SIGNUP_BONUS_COINS` | `100` | One-time welcome coins |
| `ADMIN_ID` | — | Admin panel login ID for `/admin` (server-only, never stored in the database) |
| `ADMIN_PASSWORD` | — | Admin panel password paired with `ADMIN_ID` (server-only; use a long random value) |
| `ADMIN_SESSION_HOURS` | `12` | Admin panel session lifetime in hours (clamped 1–72) |
| `PAYMENT_ORDER_TTL_MINUTES` | `30` | How long a pending UPI payment order stays payable (clamped 5–1440) |
| `UPI_VPA` | — | First-run seed for the collection UPI ID; applied only until a config is saved from `/admin` |
| `UPI_PAYEE_NAME` | — | First-run seed for the account holder / merchant name shown under the QR (set both together) |

Startup fails fast with a clear message if `MONGODB_URI` or `JWT_SECRET` is missing, or if production-required variables are absent. See [`.env.example`](.env.example).

## Running

```bash
# From repo root
npm run server:dev     # tsx watch src/server.ts
npm run server:build   # tsc -> server/dist
npm run server:start   # node dist/server.js
```

The server binds `HOST` (default `0.0.0.0`) on `PORT` (default `5000`) and serves both REST (`/api/*`) and Socket.IO on the same port. It logs the health URL and storage status at startup, and handles `SIGINT`/`SIGTERM` gracefully.

## Supabase Storage Setup

1. Create a Supabase project, then go to **Storage** and create a bucket named `dating-media` (or your chosen `SUPABASE_BUCKET_NAME`).
2. Leave the bucket **private** (Public bucket disabled). Keep default RLS: the browser never accesses the bucket directly with these credentials; direct uploads use short-lived signed URLs and downloads use short-lived signed URLs. All SDK calls from the server use the secret key.
3. Go to **Project Settings → API** and copy:
   - Project URL → `SUPABASE_URL`
   - `service_role` secret (or `sb_secret_...`) → `SUPABASE_SECRET_KEY`
   - publishable/anon key → optionally `SUPABASE_PUBLISHABLE_KEY` (not required)
4. Never put the secret key in any `VITE_*` variable or commit it.
5. Confirm the browser can `PUT` to the signed upload URL. Hosted Supabase Storage allows the required `Content-Type` and `x-upsert` headers from browsers; if you front Storage with a custom domain/proxy, allow those headers and your frontend origin.

The app enforces a default 1 GB total quota and 512 MB per-user quota (both configurable) and periodically removes abandoned `pending` uploads so they don't count against the free tier.

## Media Flow

1. `POST /api/upload/presign` with `{ scope, chatId?, category, fileName, contentType, size }`. `scope` must be one of `profile`, `cover`, `gallery`, `post` or `chat`. The server validates the MIME allowlist and size limit for the category/scope, checks chat membership (for chat uploads) and quotas, creates a `pending` media record, and returns a short-lived signed Supabase `PUT` URL plus headers.
2. The browser `PUT`s the file directly to Supabase (never through Express).
3. `POST /api/upload/complete` with `{ mediaId, durationMs? }`. The server checks object metadata from Supabase (existence, size, content type), re-checks quotas, marks the media `ready`, and returns a signed download URL.
4. Attach the ready media with `PUT /api/profiles/me` (`avatarMediaId` for `profile`/`gallery` images, `coverMediaId` for `cover`/`profile`/`gallery` images), `POST /api/posts` (`mediaIds` for 1–10 `post`-scope images/videos), or `POST /api/chats/conversations/:conversationId/messages` (`mediaId` for `chat` media). Ownership, scope, and readiness are verified.

Allowed scopes and categories: `profile`/`cover` → `image` (max 5 MB); `gallery`/`post` → `image` (max 10 MB) or `video` (max 50 MB); `chat` → `image`, `video`, `audio`, `voice`, `document` (chat image 10 MB, video 50 MB, audio/voice/document 10 MB). Executables, HTML, SVG, and unknown types are rejected. Chat `document` messages are serialized to the client as type `file`. Post media storage keys live under `users/{userId}/posts/`; cover images under `users/{userId}/cover/`.

## API

Base path: `/api`. All endpoints except `/api/health`, `/api/auth/register`, and `/api/auth/login` require `Authorization: Bearer <jwt>`.

### Health

- `GET /api/health` → `{ status, environment, uptimeSeconds, time, database: { connected, state }, storage: {...}, realtime: { provider, connected } }`

### Auth

- `POST /api/auth/register` — `{ email, password, name? }` → `201 { token, user, profile, wallet, subscription, isNewUser, bonusAwarded, signupBonusCoins }`
- `POST /api/auth/login` — `{ email, password }` → `{ token, user, profile, wallet, subscription, ... }`
- `GET /api/auth/me` → `{ user, profile, wallet, subscription }`

### Profiles

- `GET /api/profiles/me` → same profile payload
- `PUT /api/profiles/me` — `{ display_name?, username?, bio?, gender?, date_of_birth?, location?, website?, show_gender?, show_age?, avatar_url?, avatarMediaId?, coverMediaId? }`. Username is 3–24 lowercase `[a-z0-9._]` characters (unique); bio max 150; location max 80; website is an http(s) URL (scheme optional on input); `date_of_birth` is `YYYY-MM-DD` for ages 13–120; `avatarMediaId`/`coverMediaId` must reference owned, ready images in an allowed scope and pass `null` to clear.
- `GET /api/profiles/username-available?username=...` → `{ username, available }` (excludes the caller's own username)
- `GET /api/profiles/users` → `{ users: PublicUser[] }` (other onboarded users)
- `GET /api/profiles/users/:userId` → `{ user: PublicUser }` with `stats: { posts, followers, following }`, `is_following`, `is_self`, and privacy-filtered `gender`/`age`. Never returns email, password hash, exact DOB, or internal fields.

### Social graph

- `POST /api/users/:userId/follow` → `{ following: true, followers_count }` (idempotent; `400 CANNOT_FOLLOW_SELF` for self-follow)
- `DELETE /api/users/:userId/follow` → `{ following: false, followers_count }` (idempotent)
- `GET /api/users/:userId/followers?page=&limit=` → `{ users: UserCard[], pagination }` (newest first, default limit 20, max 50)
- `GET /api/users/:userId/following?page=&limit=` → `{ users: UserCard[], pagination }`
- `UserCard` fields: `id`, `username`, `display_name`, `avatar_url`, `verified`, `is_following` (viewer → card), `is_self`. Unique compound index `{ followerId, followingId }` prevents duplicate follow edges.

### Posts, likes and comments

- `POST /api/posts` — `{ caption?, mediaIds }` → `201 { post }`. Requires 1–10 distinct, ready, owned `post`-scope image/video media ids; caption max 2200. Reusing media already attached to a post → `409 MEDIA_ALREADY_USED`.
- `GET /api/posts/user/:userId?page=&limit=` → `{ posts, pagination }` newest first (default limit 12, max 48)
- `GET /api/posts/:postId` → `{ post }` with `author`, ordered `media[]` (signed URLs when Supabase is configured, otherwise `null`), `likes_count`, `comments_count`, `liked_by_me`, `is_owner`.
- `DELETE /api/posts/:postId` → owner-only; deletes the post, its likes and comments, removes Storage objects and marks media `deleted` (best-effort if Storage is unavailable).
- `POST /api/posts/:postId/like` → `{ liked: true, likes_count }` (idempotent; unique `{ postId, userId }` index)
- `DELETE /api/posts/:postId/like` → `{ liked: false, likes_count }` (idempotent)
- `GET /api/posts/:postId/comments?page=&limit=` → `{ comments, pagination }` oldest first; each comment has `id`, `post_id`, `text`, `created_at`, `can_delete` (comment author or post owner), `author`.
- `POST /api/posts/:postId/comments` — `{ text }` (1–500 chars) → `201 { comment, comments_count }`
- `DELETE /api/posts/:postId/comments/:commentId` → `{ success, commentId, comments_count }`; only the comment author or post owner may delete, and the comment must belong to the post in the URL.

### Chats

Canonical routes and frontend-compatible aliases:

| Method | Route | Notes |
| --- | --- | --- |
| `GET` | `/api/chats` or `/api/chats/conversations` | `{ conversations }` / `{ chats }` |
| `POST` | `/api/chats` or `/api/chats/conversations` | `{ userId }` (alias `participantId`) → chat + other user |
| `GET` | `/api/chats/:chatId/messages` or `/api/chats/conversations/:conversationId/messages` | `{ messages, chat }` |
| `POST` | `/api/chats/:chatId/messages` or `/api/chats/conversations/:conversationId/messages` | `{ content }` or `{ mediaId }` |
| `POST` | `/api/chats/conversations/:conversationId/gifts` | `{ giftId }` |

Multipart uploads are intentionally not accepted by the API; use the signed direct-upload flow above.

### Media

- `GET /api/media/:mediaId` → `{ media }`
- `GET /api/media/:mediaId/url` → `{ media, url, expiresIn }`
- `DELETE /api/media/:mediaId` → owner-only delete from Supabase and mark record deleted; returns `409 MEDIA_IN_USE` while a `post`-scope media item is still attached to a post. Deleting profile/cover media detaches it from the user record.

Access rules: the owner can always access/delete their media; `profile`, `cover`, `gallery` and `post` media are readable by any authenticated user; chat media is readable only by chat participants.

### Wallet

- `GET /api/wallet` → `{ wallet, subscription, transactions }`
- `GET /api/wallet/gifts` → `{ gifts }`
- `GET /api/wallet/plans` → `{ plans }`
- `POST /api/wallet/purchase` — always `409 UPI_PAYMENT_REQUIRED`: plans are bought through the UPI order flow below
- `POST /api/wallet/subscriptions/:subscriptionId/cancel` → cancels the active subscription

### Payments (manual UPI QR — no payment gateway)

- `POST /api/payments/orders` — `{ planId }`; price is read from the plan (never from the client), a unique `orderRef` is generated, and a UPI URI + QR data URL are built from the saved UPI configuration. Reuses an unexpired pending order for the same plan/price.
- `GET /api/payments/orders` → own payment history (last 30, stale pending orders lazily expired)
- `GET /api/payments/orders/:orderId` → one own order; QR/UPI details are only returned while the order is pending
- `POST /api/payments/orders/:orderId/utr` — `{ utr }`; validated (`^[A-Z0-9]{10,30}$`), unique across open orders (DB partial unique index). The order stays `pending`: a UTR is never treated as proof of payment.

Order lifecycle: `pending → verified | rejected | expired`. Coins are credited only from the admin endpoints below, exactly once: a conditional update claims `creditedAt` (null → date) before the wallet `$inc`, guarded by a partial unique index on `utr` and a wallet transaction keyed by `orderRef`. On MongoDB Atlas (replica set) the claim, wallet increment, purchase record and transaction commit in one transaction; on a standalone dev `mongod` the same atomic operations run sequentially.

### Admin payments (separate admin login: `ADMIN_ID` / `ADMIN_PASSWORD`)

The admin panel has its own login, independent of normal user accounts: `POST /api/admin/login` with `{ adminId, password }` checks the server-only `ADMIN_ID` / `ADMIN_PASSWORD` environment pair and returns a short-lived admin token (`ADMIN_SESSION_HOURS`, default 12h). Every route below requires `Authorization: Bearer <admin-token>`; regular user JWTs are rejected with `401`.

- `POST /api/admin/login` — `{ adminId, password }` → `{ token, expiresAt, admin: { id } }` (rate-limited to 10 attempts / 15 min)
- `GET|PUT /api/admin/payments/config` — UPI VPA, account holder name and optional reference QR image (data URL). No admin credentials are stored or returned.
- `GET /api/admin/payments/orders?status=&page=&limit=` — review queue with customer emails
- `POST /api/admin/payments/orders/:orderId/verify` — confirms the bank credit and credits coins exactly once
- `POST /api/admin/payments/orders/:orderId/reject` — `{ reason }`; moves the UTR to `rejectedUtr` so it can be resubmitted
- `POST /api/admin/payments/orders/:orderId/retry-credit` — recovers a credit that failed between the atomic claim and the wallet write
- `POST /api/admin/payments/reconcile` — `{ csv }`; parses a bank-statement CSV (quoted fields supported), matches rows by UTR, verifies amount matches, rejects mismatches, and skips duplicates/unknown UTRs. Returns `{ summary, results }`.

## Realtime (Socket.IO)

Connect with `io('https://api.example.com', { auth: { token: jwt } })`. Invalid/missing tokens are rejected with `UNAUTHORIZED`. On connect, sockets join a personal room and all chat rooms they participate in.

Server → client events:

- `connected` — `{ userId, time }`
- `message:new` — `{ conversationId, message }`
- `message:read` — `{ chatId, conversationId, userId, messageId, readAt, count }`
- `notification:new` — `{ conversationId, message }` (sent to the other participant)
- `wallet:updated` — `{ balance, reason }`
- `subscription:updated` — `{ subscription }`
- `call:signal` — `{ from, kind, data }`
- `call:unavailable` — `{ to }`
- `pong` — `{ time }`

Client → server:

- `message:send` — `{ chatId | conversationId, text }` (or `{ to, text }`) with optional ack
- `chat:join` / `chat:leave` — `{ chatId }`
- `message:read` — `{ chatId, messageId? }`
- `realtime:message` — legacy envelope `{ type, ... }` supporting `ping`, `message:read`, and WebRTC call signaling (`call:invite`, `call:accept`, `call:reject`, `call:offer`, `call:answer`, `call:ice`, `call:end` with `to` and `data`). The server stamps the sender ID and only relays calls between users who share a chat.

## Error Format

Errors are JSON with `{ error: CODE, message: '...' }` and appropriate HTTP status (400 validation, 401 auth, 402 insufficient coins, 403 forbidden, 404 not found, 409 conflict, 413 too large, 429 rate limited, 503 unavailable / storage not configured, 507 quota exceeded). Stack traces are never returned in production.

## Deployment

See the repository root [`DEPLOYMENT.md`](../DEPLOYMENT.md) for Render configuration, MongoDB Atlas setup, Supabase setup, and environment variables.
