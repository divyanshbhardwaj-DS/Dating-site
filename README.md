# Mingloo

A dating and real-time chat app with a coin economy: email/password sign-in, swipe-to-discover profiles, live 1:1 messaging, emoji gifts, a coin wallet, weekly/monthly/top-up coin plans, media messages, and WebRTC video calls.

- **Frontend:** React 19, TypeScript, Vite, React Router, Tailwind CSS v4, Lucide icons, Socket.IO client
- **Backend:** Node.js 22+, Express, TypeScript, Socket.IO, JWT (`jsonwebtoken`) + `bcrypt`, Zod validation
- **Database:** MongoDB (MongoDB Atlas in production) via Mongoose — profiles, chats, messages, gifts, wallets, plans, subscriptions, and media metadata
- **Media storage:** Supabase Storage — private bucket, short-lived signed direct uploads/downloads. Only metadata lives in MongoDB; binaries never touch the app server or database.
- **Deployment:** Render (Web Service + Static Site), MongoDB Atlas M0, Supabase Storage. Step-by-step instructions are in [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Features

- **Email authentication** backed by the Express API: `POST /api/auth/register` and `POST /api/auth/login` issue a signed JWT stored in `localStorage` and sent as `Authorization: Bearer <token>`. Passwords are hashed with bcrypt. No Firebase project is required.
- **Free welcome coins** granted once at registration (default `100`, configurable with `SIGNUP_BONUS_COINS`).
- **Real-time 1:1 chat** over Socket.IO, authenticated with the same JWT. Messages, gifts, read receipts, wallet updates, and call signaling are pushed live.
- **Media messages:** images up to 10 MB, videos up to 50 MB, audio/voice up to 10 MB, documents up to 10 MB. The browser uploads directly to Supabase with a signed URL and reports progress; the backend verifies the object metadata before the message is accepted.
- **Camera capture:** take a photo or record a video (up to 1 minute, 50 MB) from the chat composer with live preview and Retake/Send.
- **Paid emoji gifts:** sending a gift atomically debits the sender's coins. If the recipient's gender is `female`, the full gift value is credited to her wallet in real time; other genders receive the gift message without coins.
- **Coin wallet** with live balance and transaction history.
- **Top-up plans:** one-time packs plus weekly and monthly subscriptions (auto-renew when the wallet/session is loaded; cancellable). Checkout is simulated in-app — no payment provider is connected.
- **Real-time video calls:** WebRTC peer-to-peer audio/video, with signaling relayed over authenticated Socket.IO. Calls are only allowed between users who share a chat.

## Project Structure

```text
.
├── src/                  # React frontend
├── server/               # Express + Socket.IO backend (own package.json)
├── DEPLOYMENT.md         # Render + MongoDB Atlas + Supabase deployment guide
├── .env.example          # Environment template (copy to .env for local dev)
├── docker-compose.yml    # Optional self-hosted API + MongoDB stack
└── vercel.json           # Optional static deployment config for Vercel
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
| `GET` | `/api/profiles/me` | Same as `/api/auth/me` |
| `PUT` | `/api/profiles/me` | Update `display_name`, `gender`, `avatar_url`, `avatarMediaId` |
| `GET` | `/api/profiles/users` | List other onboarded users |
| `POST` | `/api/upload/presign` | Create pending media record + signed Supabase upload URL |
| `POST` | `/api/upload/complete` | Verify uploaded object metadata and mark media `ready` |
| `GET` | `/api/media/:mediaId` | Media metadata (owner, or participant for chat media) |
| `GET` | `/api/media/:mediaId/url` | Fresh signed download URL |
| `DELETE` | `/api/media/:mediaId` | Owner-only delete from Supabase + mark deleted |
| `GET` | `/api/chats/conversations` | List own conversations (alias: `GET /api/chats`) |
| `POST` | `/api/chats/conversations` | Start/get direct chat `{ userId }` |
| `GET` | `/api/chats/conversations/:id/messages` | Message history |
| `POST` | `/api/chats/conversations/:id/messages` | Send text `{ content }` or media message `{ mediaId }` |
| `POST` | `/api/chats/conversations/:id/gifts` | Send gift `{ giftId }` |
| `GET` | `/api/wallet` | Wallet balance, active subscription, transaction history |
| `GET` | `/api/wallet/gifts` | Gift catalog |
| `GET` | `/api/wallet/plans` | Coin plans |
| `POST` | `/api/wallet/purchase` | Purchase/renew plan `{ planId }` (simulated checkout) |
| `POST` | `/api/wallet/subscriptions/:id/cancel` | Cancel active subscription |

### Realtime (Socket.IO)

Connect with `io(socketBaseUrl, { auth: { token: jwt } })`. Unauthenticated sockets are rejected with `UNAUTHORIZED`.

- **Server → client events:** `connected`, `message:new` (`{ conversationId, message }`), `message:read`, `notification:new`, `wallet:updated`, `subscription:updated`, `call:signal`, `call:unavailable`, `pong`.
- **Client → server:** `message:send`, `chat:join`, `chat:leave`, `message:read`, and `realtime:message` envelopes (`ping`, `message:read`, call signaling `call:invite | call:accept | call:reject | call:offer | call:answer | call:ice | call:end`).
- Call signaling is only relayed between users who share a chat, and the server stamps the sender ID.

## Security Notes

- CORS and Socket.IO origins come from `CLIENT_URL` / `CORS_ORIGIN` (comma-separated allowlist); production refuses to start without `CLIENT_URL`, `JWT_SECRET` (32+ chars), and Supabase settings.
- Helmet security headers, `x-powered-by` disabled, JSON body limit `1mb`, rate limiting on all API routes plus stricter limits on auth endpoints, and `trust proxy` set for a single Render proxy hop.
- Passwords are bcrypt-hashed (cost 12 by default); login uses a constant-time dummy hash check for unknown emails.
- Uploads use a MIME/extension allowlist and per-category size limits; object metadata is verified against the declared type/size on completion. No local disk or server-memory upload buffering is used.
- Storage quotas are enforced before upload and on completion: default 1 GB total bucket quota and 512 MB per user, with stale pending uploads cleaned up periodically.
- Supabase secret key and JWT secret are server-only; no server secret is ever exposed as a `VITE_*` variable.

## Notes and Limitations

- Checkout is simulated; wire a real payment provider webhook before charging money.
- Password reset isn't wired to an email provider; users see an explanatory message.
- Video calls use public STUN servers and peer-to-peer media; add a TURN server for restrictive NATs. Camera/microphone require HTTPS (or localhost).
- Single-instance realtime: if you scale the backend beyond one instance, add a Socket.IO adapter (e.g. Redis) and sticky sessions, and move rate-limit/signed-URL caches to shared storage.
- See [`DEPLOYMENT.md`](DEPLOYMENT.md) for production setup, and [`server/README.md`](server/README.md) for backend details.
