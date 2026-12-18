# Aura Chat API Server

Express + TypeScript backend for the Aura Chat dating/chat app.

- **Auth:** email/password accounts with bcrypt hashes and HS256 JWTs (`jsonwebtoken`). No Firebase dependency.
- **Database:** MongoDB via Mongoose (MongoDB Atlas in production). Stores profiles, chats, messages, gifts, wallets, transactions, plans, purchases, subscriptions, and media metadata. Binaries are never stored in MongoDB.
- **Realtime:** Socket.IO served on the same HTTP server, authenticated with the same JWT. Chat messages, gifts, read receipts, wallet updates, notifications, and WebRTC call signaling.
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

1. `POST /api/upload/presign` with `{ scope, chatId?, category, fileName, contentType, size }`. The server validates the MIME allowlist and size limit for the category/scope, checks chat membership (for chat uploads) and quotas, creates a `pending` media record, and returns a short-lived signed Supabase `PUT` URL plus headers.
2. The browser `PUT`s the file directly to Supabase (never through Express).
3. `POST /api/upload/complete` with `{ mediaId, durationMs? }`. The server checks object metadata from Supabase (existence, size, content type), re-checks quotas, marks the media `ready`, and returns a signed download URL.
4. To send it as a chat message, `POST /api/chats/conversations/:conversationId/messages` with `{ mediaId }`. Ownership, chat scope, chat membership, and readiness are verified.

Allowed categories: `image`, `video`, `audio`, `voice`, `document`. Executables, HTML, SVG, and unknown types are rejected. Chat `document` messages are serialized to the client as type `file`.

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
- `PUT /api/profiles/me` — `{ display_name?, gender?, avatar_url?, avatarMediaId? }`
- `GET /api/profiles/users` → `{ users: PublicUser[] }` (other onboarded users)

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
- `DELETE /api/media/:mediaId` → owner-only delete from Supabase and mark record deleted

Access rules: the owner can always access/delete their media; profile and gallery media are readable by any authenticated user; chat media is readable only by chat participants.

### Wallet

- `GET /api/wallet` → `{ wallet, subscription, transactions }`
- `GET /api/wallet/gifts` → `{ gifts }`
- `GET /api/wallet/plans` → `{ plans }`
- `POST /api/wallet/purchase` — `{ planId }` (simulated checkout; credits coins immediately and creates/replaces a subscription for recurring plans)
- `POST /api/wallet/subscriptions/:subscriptionId/cancel` → cancels the active subscription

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
