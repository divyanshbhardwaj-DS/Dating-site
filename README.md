# Aura Chat

A focused real-time chat app with a coin economy: email sign-in, live 1:1 messaging, paid emoji gifts, a coin wallet, and weekly/monthly/top-up coin plans.

## Features

- **Email authentication** via Firebase Auth (email/password + password reset), exchanged for a backend JWT session.
- **Free welcome coins** granted once on a user's first sign-in (default `100`, configurable with `SIGNUP_BONUS_COINS`).
- **Real-time 1:1 chat** over WebSockets. Messages, media, gifts and wallet updates arrive instantly for both participants.
- **Media messages**: send images (up to 10 MB), videos (up to 30 MB), documents (up to 25 MB), and voice messages recorded in the browser (up to 5 minutes / 10 MB). Media is stored in **Cloudflare R2** (private bucket, short-lived presigned URLs, direct-to-R2 uploads) with metadata in SQLite. If R2 is not configured, local disk under `UPLOAD_DIR` is used as a development fallback.
- **Camera capture**: open the camera from the chat composer to take a photo or record a video (up to 1 minute) with live preview, front/back camera switch, and a Retake / Send step before uploading.
- **Real-time 1:1 video calls**: WebRTC calls with an incoming-call overlay, ring timeout, offline/busy detection, mute and camera toggles. Signaling (invite, accept, reject, SDP offer/answer, ICE candidates, end) is relayed over the existing authenticated WebSocket; audio/video flows peer-to-peer.
- **Paid emoji gifts** in chat: sending a gift debits the sender's coin balance.
- **Female-only wallet credit**: when the recipient's gender is `female`, the full gift value is credited to her wallet in real time and recorded in her coin history. Any sender can gift; other genders receive the gift message without coins.
- **Coin wallet** with live balance and full transaction history.
- **Top-up plans**: one-time packs, weekly subscription, monthly subscription (auto-renews and credits coins while active; cancellable).
- **Simulated checkout**: purchases credit coins immediately and record a purchase row — no external payment provider or keys required. Swap `purchasePlan` in `server/src/services/store.ts` for Stripe later.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, React Router, Tailwind CSS v4, Lucide icons, Firebase Web SDK.
- **Backend**: Node.js 22+, Express, TypeScript, `ws` (WebSocket server), Firebase Admin SDK, JWT.
- **Storage**: Cloudflare R2 via the S3-compatible API (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`). Profile pictures, gallery media, chat images, videos, audio/voice, and documents are stored in R2; SQLite stores object keys and metadata only.
- **Database**: SQLite (`node:sqlite`, built into Node 22.5+) stored at `data/app.db` (or `DATABASE_PATH`). Schema and seed data are created automatically on startup.

## Getting Started

### Prerequisites

- Node.js **22.5 or newer** (required for the built-in `node:sqlite` module)
- A Firebase project with Email/Password sign-in enabled

### 1. Install

```bash
npm install
npm --prefix server install
```

### 2. Configure environment

Copy `.env.example` to `.env` and fill in:

- `VITE_FIREBASE_*` — Firebase web app config (client SDK).
- `FIREBASE_PROJECT_ID` — same project ID (ID token verification works from public certs). Optionally set `FIREBASE_SERVICE_ACCOUNT_KEY` for privileged Admin SDK operations.
- `JWT_SECRET` — long random string (required in production).
- `DATABASE_PATH` — optional, defaults to `./data/app.db`.
- `CLIENT_URL` — frontend origin allowed by CORS, e.g. `http://localhost:5173`.
- `UPLOAD_DIR` — optional dev fallback, defaults to `./data/uploads` (used only when R2 is unconfigured).
- `SIGNUP_BONUS_COINS` — optional, defaults to `100`.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` — Cloudflare R2 bucket + API token credentials (keep the bucket private).
- `R2_ENDPOINT` — optional; defaults to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`.
- `R2_PUBLIC_URL` — optional public custom domain; leave blank for a private bucket (presigned URLs are used).
- `VITE_API_URL` — defaults to `http://localhost:5000/api`; realtime uses `<api host>/ws` (override with `VITE_WS_URL`).

See [`server/README.md`](server/README.md) for full Cloudflare R2 bucket/token/CORS setup, media API examples, and deployment notes. Server-only values can also go in `server/.env` (copy `server/.env.example`).

### 3. Run

Start (or refresh) the whole project with one command from the repo root:

```bash
npm run restart
```

`restart` stops anything already listening on ports `5000` (API/WebSocket) and `5173` (web app), then starts both together with colored logs (`api` / `web`). Press `Ctrl+C` to stop. Editing frontend or backend files hot-reloads automatically while it runs.

You can also run just one process at a time:

```bash
npm run server:dev   # API + WebSocket on http://localhost:5000
npm run dev          # Frontend on http://localhost:5173
```

Or run both in one terminal without killing existing processes first:

```bash
npm run dev:all
```

Production builds:

```bash
npm run build
npm run server:build
npm run server:start
```

## How It Works

0. Existing databases are migrated automatically on startup: the `media` table and `profiles.avatar_media_id` are added, and the `messages` table is rebuilt once to allow `image`, `video`, `voice`, `audio`, and `file` types plus `media_id`.
1. User signs up / signs in with email through Firebase Auth.
2. The client posts the Firebase ID token to `POST /api/auth/session`.
3. The backend verifies it, creates the profile on first sign-in, creates a wallet, and grants the welcome bonus exactly once (enforced by a unique DB index).
4. Protected REST calls use the issued JWT. A WebSocket connection (`/ws?token=<jwt>`) pushes realtime events.
5. Sending an emoji gift runs in one SQLite transaction: check sender balance, debit sender + ledger entry, credit female recipient + ledger entry (if applicable), insert gift message, update conversation. Then `message:new` and `wallet:updated` events are pushed to both users.
6. Buying a plan credits coins immediately. Weekly/monthly plans record a subscription; when the period elapses, due renewals are processed automatically the next time the wallet/session is loaded and push a `wallet:updated` event.
7. Video calls: the caller sends `call:invite`; the callee's client shows an incoming-call overlay and answers `call:accept` (or `call:reject`). The caller then creates an `RTCPeerConnection`, sends an SDP `call:offer`, the callee replies with `call:answer`, and both exchange `call:ice` candidates. The server only relays these signaling frames between authenticated users (as `call:signal`) and replies `call:unavailable` if the callee has no open WebSocket.

## API Overview

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health |
| `POST` | `/api/auth/session` | Exchange Firebase ID token for JWT + session data |
| `GET` | `/api/profiles/me` | Own profile, wallet, active subscription |
| `PUT` | `/api/profiles/me` | Update display name / gender |
| `GET` | `/api/profiles/users` | List onboarded users |
| `GET` | `/api/chats/conversations` | List conversations |
| `POST` | `/api/chats/conversations` | Start/get a conversation `{ userId }` |
| `GET` | `/api/chats/conversations/:id/messages` | Message history |
| `POST` | `/api/chats/conversations/:id/messages` | Send text `{ content }` or R2 media message `{ mediaId }` |
| `POST` | `/api/chats/conversations/:id/media` | Multipart upload (`file`, optional `durationMs`); uploads to R2, local fallback when unconfigured |
| `POST` | `/api/upload/presign` | Get short-lived presigned R2 `PUT` URL + create pending media record |
| `POST` | `/api/upload/complete` | Verify R2 object and mark media ready `{ mediaId, durationMs? }` |
| `GET` | `/api/media/:mediaId` | Media metadata (authenticated, ownership/participant aware) |
| `GET` | `/api/media/:mediaId/url` | Fresh short-lived presigned download URL |
| `DELETE` | `/api/media/:mediaId` | Owner-only delete from R2 + mark deleted |
| `GET` | `/uploads/:filename` | Local dev fallback media only |
| `GET` | `/api/wallet` | Wallet balance, active subscription, transactions |
| `GET` | `/api/wallet/gifts` | Gift catalog |
| `GET` | `/api/wallet/plans` | Coin plans |
| `POST` | `/api/wallet/purchase` | Purchase/renew a plan `{ planId }` |
| `POST` | `/api/wallet/subscriptions/:id/cancel` | Cancel active subscription |

### Realtime WebSocket events

Connect to `ws://<host>/ws?token=<jwt>`. Server → client messages are JSON `{ type, payload }`:

- `message:new` — a new text, media or gift message (both participants).
- `wallet:updated` — balance changed (`{ balance, reason, ... }`).
- `subscription:updated` — subscription changed.
- `call:signal` — relayed WebRTC signaling (`{ from, kind, data }`).
- `call:unavailable` — the invited user is offline.
- `connected` / `pong` — connection acknowledgements.

Client → server call signaling frames: `{ type, to, data }` where `type` is one of `call:invite`, `call:accept`, `call:reject`, `call:offer`, `call:answer`, `call:ice`, `call:end`. The server stamps the sender ID (clients cannot spoof `from`) and ignores self-targeted frames.

## Notes

- The browser never talks to the database directly; all access is through the Express API using the service role on the local SQLite file.
- `data/` is git-ignored. For production container deployments, mount a persistent volume at `/data` (see `docker-compose.yml`).
- Uploaded media is stored in Cloudflare R2 with UUID object keys (`users/{userId}/profile|gallery/...`, `chats/{chatId}/images|videos|audio|documents/...`). The bucket stays private and clients receive short-lived presigned URLs; the backend never exposes R2 credentials. If R2 is unconfigured, local disk fallback under `UPLOAD_DIR` is used for development only. See [`server/README.md`](server/README.md).
- Voice notes are recorded with the browser's `MediaRecorder` (prefers `audio/mp4`, falls back to WebM/Ogg). For guaranteed cross-browser playback of all recordings, transcode uploads with ffmpeg when deploying.
- Real payments are not wired up: checkout is simulated. Replace the purchase route/store function with your payment provider's webhook flow when ready.
- Camera, microphone and video calls require a secure context: `http://localhost` works for local development; deployed sites must use HTTPS.
- Video calls use public Google STUN servers (`ICE_SERVERS` in `src/call/CallProvider.tsx`). For users behind restrictive NATs, add a TURN server there.
- Video calls are peer-to-peer and not recorded; missed calls appear only as transient overlays, not chat messages.