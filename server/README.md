# Chat + Coins API Server

Express + TypeScript backend for the chat/dating app, with:

- Firebase email sign-in → backend JWT sessions
- SQLite (`node:sqlite`, Node 22.5+) for profiles, wallets, chats, gifts, subscriptions, and media metadata
- `ws` realtime messaging and WebRTC call signaling
- **Cloudflare R2** (S3-compatible API) as primary storage for all uploaded files:
  profile pictures, gallery media, chat images, videos, audio/voice messages, and documents
- Private bucket + short-lived presigned upload/download URLs; R2 credentials never reach the browser

The database stores only **metadata** (R2 object key, file name, MIME type, size, owner, timestamps) — never media binaries.

## Requirements

- Node.js **22.5 or newer** (built-in `node:sqlite`)
- A Cloudflare account with R2 enabled (for production/R2-backed media)
- A Firebase project with Email/Password auth (for sign-in)
- npm

## Install

From the repository root:

```bash
npm install
npm --prefix server install
```

The R2 integration uses:

- `@aws-sdk/client-s3`
- `@aws-sdk/s3-request-presigner`

## Environment setup

Copy the template and fill in values:

```bash
cp server/.env.example server/.env
```

The server loads the repo-root `.env` first, then `server/.env` (which overrides root values). You can therefore keep everything in the root `.env`, or put server-only settings in `server/.env`.

### Required variables

| Variable | Description |
| --- | --- |
| `PORT` | API + WebSocket port (default `5000`) |
| `NODE_ENV` | `development` or `production` |
| `DATABASE_PATH` | SQLite file path, default `./data/app.db` |
| `JWT_SECRET` | Long random secret; required in production |
| `CLIENT_URL` | Frontend origin (e.g. `http://localhost:5173`); used for CORS and links |
| `FIREBASE_PROJECT_ID` | Firebase project ID used to verify ID tokens |
| `R2_ACCOUNT_ID` | Cloudflare Account ID |
| `R2_ACCESS_KEY_ID` | R2 API token Access Key ID |
| `R2_SECRET_ACCESS_KEY` | R2 API token Secret Access Key |
| `R2_BUCKET_NAME` | Private R2 bucket name |
| `R2_ENDPOINT` | Optional; defaults to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `R2_PUBLIC_URL` | Optional public custom domain; leave blank for a private bucket |

This project uses SQLite, **not MongoDB**, so `MONGODB_URI` is intentionally omitted.

### Optional variables

| Variable | Default | Description |
| --- | --- | --- |
| `CORS_ORIGIN` | — | Extra comma-separated allowed origins |
| `SIGNUP_BONUS_COINS` | `100` | One-time welcome coins |
| `UPLOAD_DIR` | `./data/uploads` | Local-disk fallback directory, used only if R2 is not configured |
| `R2_UPLOAD_URL_EXPIRES_SECONDS` | `600` | Presigned PUT lifetime (max 3600) |
| `R2_DOWNLOAD_URL_EXPIRES_SECONDS` | `3600` | Presigned GET lifetime (max 7 days) |
| `R2_USE_PUBLIC_URL` | `false` | Set `true` only if you intentionally expose the bucket via `R2_PUBLIC_URL` |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | — | Optional Firebase Admin service account JSON |
| `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | — | Alternative split Firebase Admin credentials |

Frontend variables (`VITE_*`) live in the repo-root `.env`; see the root `.env.example` and `README.md`.

## Cloudflare R2 setup

1. **Create the bucket**
   - Cloudflare Dashboard → **R2 Object Storage** → **Create bucket**.
   - Choose a name (e.g. `dating-media`) and a location hint.
   - Keep the bucket **private**. Do not enable public `r2.dev` access or a public custom domain unless you explicitly want public objects.
2. **Copy your Account ID**
   - R2 Overview page → **Account ID**. This goes in `R2_ACCOUNT_ID`.
3. **Create an API token (S3 credentials)**
   - R2 → **Manage R2 API Tokens** → **Create API token**.
   - Permissions: **Object Read & Write**.
   - Scope: **Apply to specific buckets only** → select your bucket.
   - Create the token and copy the **Access Key ID** (`R2_ACCESS_KEY_ID`) and **Secret Access Key** (`R2_SECRET_ACCESS_KEY`). The secret is shown only once.
4. **Configure CORS on the bucket** (required for browser direct uploads/downloads from your frontend origin)
   - Bucket → **Settings** → **CORS Policy** → add:

   ```json
   [
     {
       "AllowedOrigins": [
         "http://localhost:5173",
         "https://your-production-frontend.example.com"
       ],
       "AllowedMethods": ["GET", "HEAD", "PUT"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag", "Content-Length", "Content-Type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Replace/add every frontend origin you serve from. `GET`/`HEAD` allow browser media elements to load presigned URLs; `PUT` allows direct presigned uploads. Media response headers (`Content-Disposition`, `Content-Type`) are signed into presigned GET URLs by the backend.
5. **Set endpoint/public URL**
   - `R2_ENDPOINT` can stay blank; the server derives `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`.
   - Leave `R2_PUBLIC_URL` blank for a private bucket. Downloads use short-lived presigned URLs by default.
6. **Verify**
   - Start the server and open `GET /api/health`; it should report `storage.configured: true` and the bucket name.

> Never put R2 credentials in frontend code or `VITE_*` variables. Only the backend signs URLs.

## Running

From the repository root:

```bash
npm run server:dev     # tsx watch, API on http://localhost:5000
npm run dev            # Vite frontend on http://localhost:5173
```

Or start/restart both together:

```bash
npm run restart        # stops stale dev processes on 5000/5173, then starts API + web
npm run dev:all        # starts API + web without killing existing processes
```

Production build/run:

```bash
npm --prefix server run build
npm --prefix server run start
```

Type-check/build only:

```bash
npm --prefix server run build
```

On startup the server creates/migrates the SQLite schema automatically. Older `messages` tables are rebuilt once to allow `image`, `video`, `voice`, `audio`, and `file` message types plus `media_id`; existing rows are preserved.

## Storage behavior

- **Primary path (R2 configured):** uploads are stored in R2 under collision-resistant UUID keys:

  | Scope | Object key layout |
  | --- | --- |
  | Profile picture | `users/{userId}/profile/{uuid}.{ext}` |
  | Gallery media | `users/{userId}/gallery/{uuid}.{ext}` |
  | Chat image | `chats/{chatId}/images/{uuid}.{ext}` |
  | Chat video | `chats/{chatId}/videos/{uuid}.{ext}` |
  | Chat audio / voice | `chats/{chatId}/audio/{uuid}.{ext}` |
  | Chat document | `chats/{chatId}/documents/{uuid}.{ext}` |

- **Two upload paths:**
  1. **Direct-to-R2 presigned upload** — browser asks the API for a presigned `PUT`, uploads directly to R2, then calls `/api/upload/complete`. The backend checks the object with `HeadObject` (size, declared content type) before marking it ready.
  2. **Compatible multipart endpoint** — `POST /api/chats/conversations/:id/media` accepts `multipart/form-data`, buffers the file in memory, validates it, uploads to R2 from the server, and creates the message. The current frontend uses the direct path when available and falls back to this endpoint on `R2_NOT_CONFIGURED`.
- **Local development fallback:** if R2 env vars are missing, the multipart endpoint stores files in `UPLOAD_DIR` and serves them from `/uploads/:filename`. R2-only endpoints return `503 R2_NOT_CONFIGURED`. The UI still works in this mode.
- **Validation:**
  - Allowed MIME types are an allowlist: JPEG/PNG/GIF/WebP/HEIC/HEIF/AVIF images; MP4/WebM/MOV/OGG/MKV videos; WebM/OGG/M4A/MP3/WAV/AAC audio; PDF, Office documents, TXT, CSV, ZIP, JSON. SVG/HTML/executables are rejected.
  - Size limits: images `10 MB`, videos `30 MB`, audio `15 MB`, voice `10 MB`, documents `25 MB`.
  - Scope rules: `profile` accepts images only; `gallery` accepts images/videos; `chat` accepts all categories.
  - Chat uploads require the caller to be a participant in `chatId`.
- **Access control:**
  - `GET /api/media/:mediaId/url` and `GET /api/media/:mediaId` require a valid JWT.
  - Chat media is accessible only to the owner and the other participant of that conversation.
  - Profile/gallery media is readable by any authenticated user.
  - `DELETE /api/media/:mediaId` is owner-only; it deletes the R2 object and marks the record `deleted`.
- **URLs:** presigned GET URLs are generated on demand with short lifetimes (default 1 hour). Message and profile responses embed fresh presigned URLs. Old locally-stored `/uploads/...` messages continue to render from local disk if the files still exist.

## API

All `/api/upload` and `/api/media` routes require `Authorization: Bearer <jwt>`.

### Core routes

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health + Firebase + R2 storage status |
| `POST` | `/api/auth/session` | Exchange Firebase ID token for JWT session |
| `GET` | `/api/profiles/me` | Own profile, wallet, active subscription |
| `PUT` | `/api/profiles/me` | Update display name / gender / avatar (`avatarMediaId`) |
| `GET` | `/api/profiles/users` | List onboarded users |
| `GET` | `/api/chats/conversations` | List conversations |
| `POST` | `/api/chats/conversations` | Start/get conversation `{ userId }` |
| `GET` | `/api/chats/conversations/:id/messages` | Message history with fresh media URLs |
| `POST` | `/api/chats/conversations/:id/messages` | Send text `{ content }` or media `{ mediaId }` |
| `POST` | `/api/chats/conversations/:id/media` | Multipart upload (`file`, optional `durationMs`) |
| `POST` | `/api/chats/conversations/:id/gifts` | Send emoji gift `{ giftId }` |
| `GET` | `/api/wallet` | Wallet balance, subscription, transactions |
| `GET` | `/api/wallet/gifts` | Gift catalog |
| `GET` | `/api/wallet/plans` | Coin plans |
| `POST` | `/api/wallet/purchase` | Purchase/renew plan `{ planId }` |
| `POST` | `/api/wallet/subscriptions/:id/cancel` | Cancel active subscription |
| `GET` | `/uploads/:filename` | Local dev fallback media only |

### R2 media routes

#### `POST /api/upload/presign`

Request a short-lived presigned `PUT` URL and create a `pending` media record.

```json
{
  "scope": "chat",
  "chatId": "conversation-uuid",
  "category": "image",
  "fileName": "photo.jpg",
  "contentType": "image/jpeg",
  "size": 245760
}
```

- `scope`: `profile` | `gallery` | `chat`
- `category`: `image` | `video` | `audio` | `voice` | `document`
- `chatId`: required when `scope` is `chat`
- `size`: exact byte count, must be a positive integer within the category limit

Response `201`:

```json
{
  "media": {
    "id": "media-uuid",
    "scope": "chat",
    "chatId": "conversation-uuid",
    "category": "image",
    "fileName": "photo.jpg",
    "mimeType": "image/jpeg",
    "sizeBytes": 245760,
    "durationMs": null,
    "status": "pending",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "completedAt": null
  },
  "uploadUrl": "https://<account>.r2.cloudflarestorage.com/<bucket>/chats/.../images/<uuid>.jpg?X-Amz-...",
  "method": "PUT",
  "headers": { "Content-Type": "image/jpeg" },
  "expiresIn": 600
}
```

Upload the file bytes directly to `uploadUrl` with the returned method and headers:

```bash
curl -X PUT "<uploadUrl>" -H "Content-Type: image/jpeg" --data-binary @photo.jpg
```

#### `POST /api/upload/complete`

Verify that the object exists in R2 (checks content type, non-empty, and category size limit) and mark the media `ready`.

```json
{ "mediaId": "media-uuid", "durationMs": 4200 }
```

`durationMs` is optional and only stored for `audio`/`voice`.

Response `200`:

```json
{
  "media": { "id": "media-uuid", "status": "ready", "...": "..." },
  "url": "https://<account>.r2.cloudflarestorage.com/...presigned GET...",
  "expiresIn": 3600
}
```

#### `GET /api/media/:mediaId`

Returns metadata for a ready media record the caller can access.

#### `GET /api/media/:mediaId/url`

Returns a fresh short-lived download URL (and metadata):

```json
{
  "media": { "id": "media-uuid", "...": "..." },
  "url": "https://...presigned GET...",
  "expiresIn": 3600
}
```

Documents are signed with `Content-Disposition: attachment`; images/video/audio are `inline`.

#### `DELETE /api/media/:mediaId`

Owner-only. Deletes the object from R2 and marks the metadata record `deleted`.

```json
{ "success": true, "mediaId": "media-uuid", "status": "deleted" }
```

### Example flows

**Send a chat image (direct upload):**

1. `POST /api/upload/presign` with `scope: "chat"`, `chatId`, `category: "image"`, `fileName`, `contentType`, `size`.
2. `PUT` the file bytes to `uploadUrl` with the returned headers.
3. `POST /api/upload/complete` with `{ mediaId }`.
4. `POST /api/chats/conversations/:id/messages` with `{ mediaId }` → message is created and broadcast over WebSocket.

**Set a profile picture:**

1. `POST /api/upload/presign` with `scope: "profile"`, `category: "image"`, file info.
2. `PUT` the file to `uploadUrl`.
3. `POST /api/upload/complete` with `{ mediaId }`.
4. `PUT /api/profiles/me` with `{ "avatarMediaId": "<mediaId>" }`.

**Gallery:**

Use `scope: "gallery"` with `category: "image"` or `"video"`. The media record is stored with owner + R2 key; fetch URLs with `GET /api/media/:mediaId/url`.

**Health check response** includes:

```json
{
  "status": "ok",
  "service": "chat-coins-api",
  "storage": {
    "provider": "cloudflare-r2",
    "configured": true,
    "bucket": "dating-media",
    "endpointHost": "<account>.r2.cloudflarestorage.com",
    "publicUrl": false
  }
}
```

## Frontend integration

The browser API client lives in `src/api/client.ts`:

- `ApiClient.presignUpload(input)`
- `uploadFileDirect(input, file, durationMs)` — presign → `PUT` to R2 → complete
- `ApiClient.sendUploadedMedia(conversationId, mediaId)`
- `ApiClient.getMediaMetadata(mediaId)`
- `ApiClient.getMediaUrl(mediaId)`
- `ApiClient.deleteMedia(mediaId)`
- `ApiClient.updateMe({ avatarMediaId })`
- `ApiClient.sendMedia(...)` — legacy/compatible multipart upload used as fallback when R2 is not configured

`src/pages/Chat.tsx` uploads images, videos, camera captures, voice notes, and documents directly to R2 through `uploadFileDirect`, then sends `{ mediaId }` to create the chat message. If the backend reports `R2_NOT_CONFIGURED`, it automatically falls back to multipart upload so local development without R2 still works. Message media URLs are refreshed by the backend on history/conversation fetches and in realtime `message:new` payloads.

No R2 credentials or bucket secrets are exposed to the frontend. Frontend env only needs `VITE_API_URL` (optional `VITE_WS_URL`) and the existing `VITE_FIREBASE_*` config.

## Local development notes

- Without R2 env vars, `/api/upload/presign` and `/api/upload/complete` return `503 R2_NOT_CONFIGURED`; multipart chat media falls back to `UPLOAD_DIR` and is served at `/uploads/...`.
- To test R2 locally, create a development bucket and token, add the vars to `server/.env` (or root `.env`), and make sure `http://localhost:5173` is in the bucket's CORS `AllowedOrigins`.
- `data/` is git-ignored. SQLite stores metadata; do not commit `.env` or credentials.
- Voice notes are recorded with `MediaRecorder` (prefers `audio/mp4`, then WebM/Ogg). For consistent cross-browser playback, consider transcoding audio with ffmpeg before/after upload.
- Pending media records (presigned but never completed) are not yet cleaned up automatically; add a scheduled cleanup job if needed.

## Deployment notes

- Build the server with `npm --prefix server run build` and run `node dist/index.js` (or `npm --prefix server start`) behind HTTPS.
- Set `NODE_ENV=production`, a strong `JWT_SECRET`, `CLIENT_URL` matching your deployed frontend origin, Firebase Admin credentials, and all `R2_*` variables in the host's environment/secret manager.
- Add the production frontend origin to the R2 bucket CORS policy.
- Keep R2 credentials server-only. Keep the bucket private; use presigned URLs.
- SQLite lives on disk (`DATABASE_PATH`), so mount a persistent volume for `/data` in container deployments. Media files live in R2 when configured, so they do not need a persistent local volume.
- The frontend is a static Vite build (`npm run build` → `dist/`); serve it from any static host/CDN and point `VITE_API_URL` at the deployed API.
- Local `/uploads` fallback is intended for development only; configure R2 in production.
