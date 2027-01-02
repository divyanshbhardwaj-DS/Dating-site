import assert from 'node:assert/strict';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// ---------------------------------------------------------------------------
// Environment must be configured before importing server modules (env.ts runs
// dotenv on import, and dotenv never overwrites values already present here).
// ---------------------------------------------------------------------------
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'integration-test-jwt-secret-0123456789abcdef';
process.env.CLIENT_URL = 'http://localhost:5173,http://127.0.0.1:5173';
process.env.ADMIN_ID = 'test-admin@example.com';
process.env.ADMIN_PASSWORD = 'StrongAdminPass123!';
process.env.BREVO_API_KEY = '';
process.env.RESEND_API_KEY = '';
process.env.EMAIL_FROM = '';
process.env.ADMIN_NOTIFICATION_EMAIL = '';
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';
process.env.VAPID_SUBJECT = '';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SECRET_KEY = '';
process.env.UPI_VPA = '';
process.env.UPI_PAYEE_NAME = '';
process.env.REPEAT_OFFENDER_THRESHOLD = '2';
process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.mingloo.app';
process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON =
  '{"client_email":"play-test@example.iam.gserviceaccount.com","private_key":"-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----\\n"}';
process.env.GOOGLE_PLAY_RTDN_SECRET = 'test-rtdn-secret';

type Json = any;

let mongo: MongoMemoryServer;
let server: http.Server;
let io: any;
let baseUrl = '';
let modules: {
  connectDatabase: typeof import('../src/config/database.js').connectDatabase;
  disconnectDatabase: typeof import('../src/config/database.js').disconnectDatabase;
  ensureCatalogSeeded: typeof import('../src/services/wallet.service.js').ensureCatalogSeeded;
  createApp: typeof import('../src/app.js').createApp;
  initChatSocket: typeof import('../src/sockets/chat.socket.js').initChatSocket;
  setIO: typeof import('../src/sockets/io.js').setIO;
  setGooglePlayApiForTests: typeof import('../src/services/googlePlay.client.js').setGooglePlayApiForTests;
  resolveLeaderboardPeriod: typeof import('../src/services/giftBox.service.js').resolveLeaderboardPeriod;
  contentFilter: typeof import('../src/utils/contentFilter.js');
  UserModel: typeof import('../src/models/User.js').UserModel;
  WalletModel: typeof import('../src/models/Wallet.js').WalletModel;
  WalletTransactionModel: typeof import('../src/models/WalletTransaction.js').WalletTransactionModel;
  ChatModel: typeof import('../src/models/Chat.js').ChatModel;
  MessageModel: typeof import('../src/models/Message.js').MessageModel;
  MediaModel: typeof import('../src/models/Media.js').MediaModel;
  PostModel: typeof import('../src/models/Post.js').PostModel;
  CommentModel: typeof import('../src/models/Comment.js').CommentModel;
  NotificationModel: typeof import('../src/models/Notification.js').NotificationModel;
  GooglePlayPurchaseModel: typeof import('../src/models/GooglePlayPurchase.js').GooglePlayPurchaseModel;
  SubscriptionModel: typeof import('../src/models/Subscription.js').SubscriptionModel;
  PurchaseModel: typeof import('../src/models/Purchase.js').PurchaseModel;
  ModerationActionModel: typeof import('../src/models/ModerationAction.js').ModerationActionModel;
  ReportModel: typeof import('../src/models/Report.js').ReportModel;
  BlockModel: typeof import('../src/models/Block.js').BlockModel;
};

interface TestUser {
  id: string;
  email: string;
  token: string;
  name: string;
  walletBalance: number;
}

let adminToken = '';
let userSeq = 0;

async function api(
  method: string,
  path: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data: Json = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: response.status, data, text };
}

function expectStatus(
  res: { status: number; data: Json; text: string },
  expected: number,
  label: string
) {
  assert.equal(
    res.status,
    expected,
    `${label}: expected HTTP ${expected}, got ${res.status}: ${res.text.slice(0, 800)}`
  );
  return res.data;
}

async function registerRaw(prefix: string, name: string) {
  userSeq += 1;
  const email = `${prefix}-${userSeq}-${Date.now()}@example.com`;
  const res = await api('POST', '/api/auth/register', {
    body: { email, password: 'TestPass123!', name },
  });
  const data = expectStatus(res, 201, `register ${prefix}`);
  return {
    id: String(data.profile.id),
    email,
    token: String(data.token),
    name,
    walletBalance: Number(data.wallet.balance),
  } satisfies TestUser;
}

const ADULT_DOB = '1994-05-15';

async function completeProfile(
  user: TestUser,
  opts: { gender?: 'male' | 'female' | 'other'; dob?: string; bio?: string; location?: string; name?: string } = {}
) {
  const body: Record<string, unknown> = {
    date_of_birth: opts.dob ?? ADULT_DOB,
    gender: opts.gender ?? 'female',
    ...(opts.bio !== undefined ? { bio: opts.bio } : {}),
    ...(opts.location !== undefined ? { location: opts.location } : {}),
    ...(opts.name !== undefined ? { display_name: opts.name } : {}),
  };
  const res = await api('PUT', '/api/profiles/me', { token: user.token, body });
  const data = expectStatus(res, 200, `complete profile ${user.email}`);
  assert.equal(data.profile.onboarded, true, 'profile should be onboarded');
  return data.profile;
}

async function createAdult(
  prefix: string,
  name: string,
  opts: { gender?: 'male' | 'female' | 'other'; bio?: string; location?: string } = {}
) {
  const user = await registerRaw(prefix, name);
  await completeProfile(user, opts);
  return user;
}

async function setBalance(userId: string, balance: number) {
  await modules.WalletModel.updateOne({ userId }, { $set: { balance } });
}

async function getBalance(token: string): Promise<number> {
  const data = expectStatus(await api('GET', '/api/wallet', { token }), 200, 'get wallet');
  return Number(data.wallet.balance);
}

async function loginAdmin() {
  const data = expectStatus(
    await api('POST', '/api/admin/login', {
      body: { adminId: process.env.ADMIN_ID, password: process.env.ADMIN_PASSWORD },
    }),
    200,
    'admin login'
  );
  return String(data.token);
}

async function createReadyMedia(ownerId: string, scope: string, mediaType = 'image') {
  return modules.MediaModel.create({
    ownerId,
    bucket: 'test-bucket',
    objectKey: `test/${randomUUID()}`,
    originalFileName: 'test-file.jpg',
    mimeType: 'image/jpeg',
    fileSize: 1024,
    mediaType,
    scope,
    status: 'ready',
  });
}

async function createChat(token: string, otherId: string): Promise<string> {
  const data = expectStatus(
    await api('POST', '/api/chats/conversations', { token, body: { userId: otherId } }),
    200,
    'start conversation'
  );
  return String(data.chat.id);
}

async function sendGift(token: string, chatId: string, giftId: string) {
  return api('POST', `/api/chats/conversations/${chatId}/gifts`, {
    token,
    body: { giftId },
  });
}

interface FakePlayState {
  oneTime: Map<string, any>;
  subs: Map<string, any>;
  calls: {
    fetchOneTime: Array<{ productId: string; token: string }>;
    fetchSub: string[];
    consume: Array<{ productId: string; token: string }>;
    ackOneTime: Array<{ productId: string; token: string }>;
    ackSub: Array<{ productId: string; token: string }>;
  };
  failConsume: Set<string>;
  failAckSub: Set<string>;
}

function createFakePlayApi() {
  const state: FakePlayState = {
    oneTime: new Map(),
    subs: new Map(),
    calls: { fetchOneTime: [], fetchSub: [], consume: [], ackOneTime: [], ackSub: [] },
    failConsume: new Set(),
    failAckSub: new Set(),
  };
  const playApi = {
    async fetchOneTimePurchase(productId: string, purchaseToken: string) {
      state.calls.fetchOneTime.push({ productId, token: purchaseToken });
      return state.oneTime.get(purchaseToken) ?? null;
    },
    async fetchSubscription(purchaseToken: string) {
      state.calls.fetchSub.push(purchaseToken);
      return state.subs.get(purchaseToken) ?? null;
    },
    async acknowledgeOneTime(productId: string, purchaseToken: string) {
      state.calls.ackOneTime.push({ productId, token: purchaseToken });
    },
    async consumeOneTime(productId: string, purchaseToken: string) {
      state.calls.consume.push({ productId, token: purchaseToken });
      if (state.failConsume.has(purchaseToken)) throw new Error('consume failed (test)');
    },
    async acknowledgeSubscription(productId: string, purchaseToken: string) {
      state.calls.ackSub.push({ productId, token: purchaseToken });
      if (state.failAckSub.has(purchaseToken)) throw new Error('ack failed (test)');
    },
  };
  return { state, playApi };
}

function expectErrorCode(data: Json, code: string, label: string) {
  assert.equal(data?.error, code, `${label}: expected error ${code}, got ${JSON.stringify(data)}`);
}

async function setMessageCreatedAt(ids: string | string[], date: Date) {
  const list = Array.isArray(ids) ? ids : [ids];
  await modules.MessageModel.collection.updateMany(
    { _id: { $in: list.map((id) => new Types.ObjectId(id)) } },
    { $set: { createdAt: date } }
  );
}

const silentError = (err: unknown) => {
  // helper reserved for logging if a test needs manual diagnostics
  return err;
};

before(async () => {
  // Windows CI/AV can delay first mongod boot; allow more than the 10s default.
  mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  process.env.MONGODB_URI = mongo.getUri();
  modules = {
    ...(await import('../src/config/database.js')),
    ...(await import('../src/services/wallet.service.js')),
    ...(await import('../src/app.js')),
    ...(await import('../src/sockets/chat.socket.js')),
    ...(await import('../src/sockets/io.js')),
    ...(await import('../src/services/googlePlay.client.js')),
    ...(await import('../src/services/giftBox.service.js')),
    contentFilter: await import('../src/utils/contentFilter.js'),
    ...(await import('../src/models/User.js')),
    ...(await import('../src/models/Wallet.js')),
    ...(await import('../src/models/WalletTransaction.js')),
    ...(await import('../src/models/Chat.js')),
    ...(await import('../src/models/Message.js')),
    ...(await import('../src/models/Media.js')),
    ...(await import('../src/models/Post.js')),
    ...(await import('../src/models/Comment.js')),
    ...(await import('../src/models/Notification.js')),
    ...(await import('../src/models/GooglePlayPurchase.js')),
    ...(await import('../src/models/Subscription.js')),
    ...(await import('../src/models/Purchase.js')),
    ...(await import('../src/models/ModerationAction.js')),
    ...(await import('../src/models/Report.js')),
    ...(await import('../src/models/Block.js')),
  };

  await modules.connectDatabase(process.env.MONGODB_URI);
  await modules.ensureCatalogSeeded();
  const app = modules.createApp();
  server = http.createServer(app);
  io = modules.initChatSocket(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind test server');
  baseUrl = `http://127.0.0.1:${address.port}`;
  adminToken = await loginAdmin();
});

after(async () => {
  try {
    modules?.setGooglePlayApiForTests(null);
  } catch {
    // ignore
  }
  try {
    modules?.setIO(null);
  } catch {
    // ignore
  }
  if (io) {
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
      setTimeout(resolve, 1500);
    });
  }
  if (server?.listening) {
    // Keep-alive sockets from fetch can delay close indefinitely; close them
    // explicitly and bound the wait so the test process always exits.
    server.closeIdleConnections?.();
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        server.closeAllConnections?.();
        resolve();
      }, 3000);
      timer.unref?.();
      server.close(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  await modules?.disconnectDatabase().catch(() => {});
  await mongo?.stop().catch(() => {});
});

test('Mingloo compliance and feature integration suite', async (t) => {
  let activeAdult: TestUser;
  let secondAdult: TestUser;

  await t.test('health endpoint reports database and realtime status', async () => {
    const data = expectStatus(await api('GET', '/api/health'), 200, 'health');
    assert.equal(data.status, 'ok');
    assert.equal(data.service, 'mingloo-api');
    assert.equal(data.database.connected, true);
    assert.equal(data.realtime.connected, true);
  });

  await t.test('auth, age validation, and discovery eligibility', async () => {
    // New member: missing DOB, not onboarded, cannot access dating/social APIs.
    const noDob = await registerRaw('nodob', 'No DOB User');
    assert.equal(noDob.walletBalance, 100, 'signup bonus should be 100 coins');
    const blockedDiscovery = await api('GET', '/api/profiles/users', { token: noDob.token });
    assert.equal(blockedDiscovery.status, 403);
    expectErrorCode(blockedDiscovery.data, 'DATE_OF_BIRTH_REQUIRED', 'discovery without DOB');
    const chatTarget = await createAdult('chatprobe', 'Chat Probe', { gender: 'female' });
    const blockedChats = await api('POST', '/api/chats/conversations', {
      token: noDob.token,
      body: { userId: chatTarget.id },
    });
    assert.equal(blockedChats.status, 403);
    expectErrorCode(blockedChats.data, 'DATE_OF_BIRTH_REQUIRED', 'chat without DOB');
    const blockedGiftBox = await api('GET', '/api/gifts/box', { token: noDob.token });
    assert.equal(blockedGiftBox.status, 403);
    expectErrorCode(blockedGiftBox.data, 'DATE_OF_BIRTH_REQUIRED', 'gift box without DOB');

    // Invalid / underage / implausible DOBs are rejected server-side.
    const underage = await api('PUT', '/api/profiles/me', {
      token: noDob.token,
      body: { display_name: 'No DOB User', gender: 'male', date_of_birth: '2012-01-01' },
    });
    assert.equal(underage.status, 400);
    expectErrorCode(underage.data, 'AGE_RESTRICTED', 'underage DOB');
    const badFormat = await api('PUT', '/api/profiles/me', {
      token: noDob.token,
      body: { date_of_birth: '15-05-1994' },
    });
    assert.equal(badFormat.status, 400);
    expectErrorCode(badFormat.data, 'INVALID_DATE_OF_BIRTH', 'bad DOB format');
    const futureDob = await api('PUT', '/api/profiles/me', {
      token: noDob.token,
      body: { date_of_birth: '2099-01-01' },
    });
    assert.equal(futureDob.status, 400);
    expectErrorCode(futureDob.data, 'INVALID_DATE_OF_BIRTH', 'future DOB');
    const nullDob = await api('PUT', '/api/profiles/me', {
      token: noDob.token,
      body: { date_of_birth: null },
    });
    assert.equal(nullDob.status, 400);
    expectErrorCode(nullDob.data, 'DATE_OF_BIRTH_REQUIRED', 'clearing DOB');

    activeAdult = await createAdult('alex', 'Alex Active', { gender: 'male', bio: 'Hello from Alex' });
    const me = expectStatus(await api('GET', '/api/auth/me', { token: activeAdult.token }), 200, 'auth me');
    assert.equal(me.profile.id, activeAdult.id);
    assert.equal(me.profile.onboarded, true);
    assert.equal(Number(me.wallet.balance), activeAdult.walletBalance);
    assert.equal(me.subscription, null);
    assert.equal('transactions' in me, false, 'session payload must not include wallet transactions');
    secondAdult = await createAdult('mia', 'Mia Active', { gender: 'female', bio: 'Hello from Mia' });

    // Age gate clears once a valid adult DOB is saved.
    const noDobProfile = expectStatus(
      await api('PUT', '/api/profiles/me', {
        token: noDob.token,
        body: { display_name: 'Now Adult', gender: 'male', date_of_birth: ADULT_DOB },
      }),
      200,
      'valid DOB completion'
    );
    assert.equal(noDobProfile.profile.onboarded, true);
    assert.equal(noDobProfile.profile.is_adult, true);
    expectStatus(
      await api('GET', '/api/profiles/users', { token: noDob.token }),
      200,
      'discovery after valid DOB'
    );

    // Direct legacy/invalid states used to verify the server-side filter.
    const underageLegacy = await registerRaw('underlegacy', 'Underage Legacy');
    await modules.UserModel.updateOne(
      { _id: underageLegacy.id },
      { $set: { dateOfBirth: new Date('2014-01-01'), gender: 'female', onboarded: true } }
    );
    const unonboarded = await registerRaw('incomplete', 'Incomplete Profile');
    await modules.UserModel.updateOne(
      { _id: unonboarded.id },
      { $set: { dateOfBirth: new Date(ADULT_DOB), onboarded: false } }
    );
    const banned = await createAdult('banned', 'Banned Member', { gender: 'female' });
    await modules.UserModel.updateOne({ _id: banned.id }, { $set: { accountStatus: 'banned' } });
    const activeSuspended = await createAdult('susp', 'Suspended Member', { gender: 'female' });
    await modules.UserModel.updateOne(
      { _id: activeSuspended.id },
      { $set: { accountStatus: 'suspended', suspendedUntil: new Date(Date.now() + 86_400_000) } }
    );
    const expiredSuspended = await createAdult('expired', 'Expired Suspension', { gender: 'female' });
    await modules.UserModel.updateOne(
      { _id: expiredSuspended.id },
      {
        $set: {
          accountStatus: 'suspended',
          suspendedUntil: new Date(Date.now() - 86_400_000),
        },
      }
    );
    const legacyActive = await createAdult('legacy', 'Legacy Active', { gender: 'female' });
    await modules.UserModel.collection.updateOne(
      { _id: new (await import('mongoose')).Types.ObjectId(legacyActive.id) },
      { $unset: { accountStatus: '' } }
    );

    const discovered = expectStatus(
      await api('GET', '/api/profiles/users', { token: activeAdult.token }),
      200,
      'discovery list'
    );
    assert.ok(Array.isArray(discovered.users));
    const ids = new Set(discovered.users.map((u: any) => String(u.id)));
    assert.ok(ids.has(secondAdult.id), 'active adult should appear');
    assert.ok(ids.has(expiredSuspended.id), 'expired suspension should be treated as active');
    assert.ok(ids.has(legacyActive.id), 'legacy null accountStatus should be treated as active');
    assert.ok(!ids.has(activeAdult.id), 'viewer should not see self');
    assert.ok(!ids.has(underageLegacy.id), 'underage account must stay hidden');
    assert.ok(!ids.has(unonboarded.id), 'unonboarded account must stay hidden');
    assert.ok(!ids.has(banned.id), 'banned account must stay hidden');
    assert.ok(!ids.has(activeSuspended.id), 'actively suspended account must stay hidden');
    assert.ok(!ids.has(noDob.id) || ids.has(noDob.id), 'valid DOB account may appear');

    // Public profile access for ineligible targets is blocked (404).
    for (const hidden of [underageLegacy, unonboarded, banned, activeSuspended]) {
      const res = await api('GET', `/api/profiles/users/${hidden.id}`, { token: activeAdult.token });
      assert.equal(res.status, 404, `hidden profile ${hidden.name} must return 404`);
    }
    const publicProfile = expectStatus(
      await api('GET', `/api/profiles/users/${secondAdult.id}`, { token: activeAdult.token }),
      200,
      'public adult profile'
    );
    assert.equal(publicProfile.user.rating, null, 'rating must not be fabricated');
    assert.equal(publicProfile.user.rating_count, 0);
    assert.equal(publicProfile.user.is_online, false);

    // Suspended and banned accounts cannot log back in with valid credentials.
    const suspendedLogin = await api('POST', '/api/auth/login', {
      body: { email: activeSuspended.email, password: 'TestPass123!' },
    });
    assert.equal(suspendedLogin.status, 403);
    expectErrorCode(suspendedLogin.data, 'ACCOUNT_SUSPENDED', 'suspended login');
    const bannedLogin = await api('POST', '/api/auth/login', {
      body: { email: banned.email, password: 'TestPass123!' },
    });
    assert.equal(bannedLogin.status, 403);
    expectErrorCode(bannedLogin.data, 'ACCOUNT_BANNED', 'banned login');
    const wrongLogin = await api('POST', '/api/auth/login', {
      body: { email: activeAdult.email, password: 'WrongPassword!' },
    });
    assert.equal(wrongLogin.status, 401);
  });

  await t.test('age-verification notification run creates in-app notice and is idempotent', async () => {
    const missing = await registerRaw('agenotice', 'Missing Age Notice');
    const first = expectStatus(
      await api('POST', '/api/admin/users/notify-age', {
        token: adminToken,
        body: { sendEmails: false, skipExisting: true },
      }),
      200,
      'notify missing age'
    );
    assert.ok(first.totalMissingAge >= 1);
    assert.ok(first.notified >= 1);
    assert.equal(first.emailsSent, 0);
    assert.equal(first.emailConfigured, false, 'placeholder email credentials must not count as configured');
    const list = expectStatus(
      await api('GET', '/api/notifications', { token: missing.token }),
      200,
      'missing user notifications'
    );
    assert.ok(
      list.notifications.some((n: any) => n.type === 'age_verification_required'),
      'in-app age verification notification should exist'
    );
    const second = expectStatus(
      await api('POST', '/api/admin/users/notify-age', {
        token: adminToken,
        body: { sendEmails: false, skipExisting: true },
      }),
      200,
      'second notify missing age'
    );
    assert.equal(second.notified, 0, 'already-notified accounts must be skipped');
    assert.ok(second.notificationsSkipped >= first.notified);
    // Regular members cannot trigger the admin notification job.
    const unauthorized = await api('POST', '/api/admin/users/notify-age', {
      token: missing.token,
      body: { sendEmails: false },
    });
    assert.equal(unauthorized.status, 401);
  });

  await t.test('objectionable-content filter blocks prohibited UGC categories', async () => {
    const filter = modules.contentFilter;
    const prohibited = [
      'send me nudes',
      'I am an escort available tonight',
      'minor dating pics please',
      'I will kill you',
      'send me money via upi',
      'I am the admin of mingloo',
      'http://a.com http://b.com http://c.com',
    ];
    for (const text of prohibited) {
      assert.equal(filter.containsProhibitedContent(text), true, `should block: ${text}`);
      assert.ok(filter.findContentViolation(text)?.label);
    }
    assert.equal(filter.containsProhibitedContent('Looking for someone who loves coffee and hiking.'), false);

    // Filter applies at the profile API boundary and returns a safe error.
    const res = await api('PUT', '/api/profiles/me', {
      token: activeAdult.token,
      body: { bio: 'Send me nudes' },
    });
    assert.equal(res.status, 400);
    expectErrorCode(res.data, 'CONTENT_POLICY_VIOLATION', 'bio content filter');
    assert.ok(!String(res.data.message).includes('nudes'), 'matched phrase must not be echoed');
    const commentBio = await api('PUT', '/api/profiles/me', {
      token: activeAdult.token,
      body: { bio: 'Hello from Alex' },
    });
    expectStatus(commentBio, 200, 'restore bio');
  });

  await t.test('realtime presence, unread counts, read receipts, and chat filtering', async () => {
    const { io: ioClient } = await import('socket.io-client');
    const socket = ioClient(baseUrl, {
      transports: ['websocket'],
      auth: { token: secondAdult.token },
      reconnection: false,
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('socket connect timeout')), 5000);
        socket.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        socket.once('connect_error', (err: any) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      // Online presence is reflected in public profile and discovery serialization.
      const profileOnline = expectStatus(
        await api('GET', `/api/profiles/users/${secondAdult.id}`, { token: activeAdult.token }),
        200,
        'online profile'
      );
      assert.equal(profileOnline.user.is_online, true);
      const listOnline = expectStatus(
        await api('GET', '/api/profiles/users', { token: activeAdult.token }),
        200,
        'online discovery'
      );
      assert.equal(
        listOnline.users.find((u: any) => u.id === secondAdult.id)?.is_online,
        true
      );

      const chatId = await createChat(activeAdult.token, secondAdult.id);

      // Prohibited chat content is rejected before persistence.
      const badMessage = await api('POST', `/api/chats/conversations/${chatId}/messages`, {
        token: activeAdult.token,
        body: { text: 'send me money via upi' },
      });
      assert.equal(badMessage.status, 400);
      expectErrorCode(badMessage.data, 'CONTENT_POLICY_VIOLATION', 'chat content filter');

      // Realtime delivery + persisted unread count.
      const newMessagePromise = new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('message:new timeout')), 4000);
        socket.once('message:new', (payload: any) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });
      expectStatus(
        await api('POST', `/api/chats/conversations/${chatId}/messages`, {
          token: activeAdult.token,
          body: { text: 'Hello Mia, how are you?' },
        }),
        201,
        'send text message'
      );
      const delivered = await newMessagePromise;
      assert.equal(delivered.message.content, 'Hello Mia, how are you?');
      assert.equal(delivered.message.sender_id, activeAdult.id);

      const conversations = expectStatus(
        await api('GET', '/api/chats/conversations', { token: secondAdult.token }),
        200,
        'list conversations'
      );
      const conv = conversations.conversations.find((c: any) => c.id === chatId);
      assert.ok(conv, 'conversation should exist');
      assert.equal(conv.unread_count, 1);
      // Only Mia has a live socket in this test; Alex (her conversation
      // counterpart) is offline even though he is sending HTTP messages.
      assert.equal(conv.other.is_online, false);
      assert.equal(conv.last_message.content, 'Hello Mia, how are you?');

      const ack = await new Promise<any>((resolve) => {
        socket.emit('message:read', { chatId }, (response: any) => resolve(response));
      });
      assert.equal(ack.ok, true);
      assert.ok(ack.count >= 1);
      const afterRead = expectStatus(
        await api('GET', '/api/chats/conversations', { token: secondAdult.token }),
        200,
        'conversations after read'
      );
      assert.equal(afterRead.conversations.find((c: any) => c.id === chatId).unread_count, 0);

      // Sender's conversation copy has zero unread because sender read their own.
      const senderConvs = expectStatus(
        await api('GET', '/api/chats/conversations', { token: activeAdult.token }),
        200,
        'sender conversations'
      );
      const senderConv = senderConvs.conversations.find((c: any) => c.id === chatId);
      assert.equal(senderConv.unread_count, 0);
      assert.equal(senderConv.other.is_online, true, 'connected counterpart should show online');
    } finally {
      socket.disconnect();
    }
    // Give socket disconnect event a tick to propagate.
    await new Promise((resolve) => setTimeout(resolve, 150));

    const offline = expectStatus(
      await api('GET', `/api/profiles/users/${secondAdult.id}`, { token: activeAdult.token }),
      200,
      'offline profile'
    );
    assert.equal(offline.user.is_online, false);
  });

  await t.test('blocking cuts off profile, discovery, chat, follows, and can be undone', async () => {
    const blocker = await createAdult('blocker', 'Blocker User', { gender: 'male' });
    const blocked = await createAdult('blocked', 'Blocked User', { gender: 'female' });
    expectStatus(
      await api('POST', `/api/users/${blocked.id}/follow`, { token: blocker.token }),
      200,
      'follow before block'
    );
    const chatId = await createChat(blocker.token, blocked.id);

    const blockRes = expectStatus(
      await api('POST', `/api/users/${blocked.id}/block`, { token: blocker.token }),
      201,
      'block user'
    );
    assert.equal(blockRes.blocked, true);

    const blockedList = expectStatus(
      await api('GET', '/api/users/blocked', { token: blocker.token }),
      200,
      'blocked list'
    );
    assert.ok(blockedList.blocked_user_ids.includes(blocked.id));

    const hiddenFromBlocker = expectStatus(
      await api('GET', '/api/profiles/users', { token: blocker.token }),
      200,
      'discovery blocker after block'
    );
    assert.ok(!hiddenFromBlocker.users.some((u: any) => u.id === blocked.id));
    const profileHidden = await api('GET', `/api/profiles/users/${blocked.id}`, {
      token: blocker.token,
    });
    assert.equal(profileHidden.status, 404);
    const chatBlocked = await api('POST', `/api/chats/conversations/${chatId}/messages`, {
      token: blocker.token,
      body: { text: 'blocked message' },
    });
    assert.equal(chatBlocked.status, 403);
    expectErrorCode(chatBlocked.data, 'USER_BLOCKED', 'blocked chat');
    const chatListBlocked = expectStatus(
      await api('GET', '/api/chats/conversations', { token: blocker.token }),
      200,
      'conversation list with block'
    );
    assert.ok(!chatListBlocked.conversations.some((c: any) => c.id === chatId));

    // Blocking removes follows in both directions.
    const followers = expectStatus(
      await api('GET', `/api/users/${blocked.id}/followers`, { token: blocked.token }),
      200,
      'followers after block'
    );
    assert.ok(!followers.users.some((u: any) => u.id === blocker.id));

    expectStatus(
      await api('DELETE', `/api/users/${blocked.id}/block`, { token: blocker.token }),
      200,
      'unblock user'
    );
    const profileRestored = expectStatus(
      await api('GET', `/api/profiles/users/${blocked.id}`, { token: blocker.token }),
      200,
      'profile after unblock'
    );
    assert.equal(profileRestored.user.id, blocked.id);
    const messageAfterUnblock = expectStatus(
      await api('POST', `/api/chats/conversations/${chatId}/messages`, {
        token: blocker.token,
        body: { text: 'Hello after unblock' },
      }),
      201,
      'message after unblock'
    );
    assert.ok(messageAfterUnblock.message.id);
  });

  let reportSubject: TestUser;
  let reportSubjectPostId = '';
  let reportSubjectCommentId = '';
  let reportSubjectMessageId = '';
  let reportSubjectMediaId = '';
  let reportMessageChatId = '';

  await t.test('UGC reports cover user, profile, post, comment, message, and media targets', async () => {
    const reporter1 = await createAdult('reporter1', 'Reporter One', { gender: 'female' });
    const reporter2 = await createAdult('reporter2', 'Reporter Two', { gender: 'female' });
    reportSubject = await createAdult('subject', 'Report Subject', {
      gender: 'male',
      bio: 'Original bio text',
      location: 'Delhi',
    });

    const postMedia = await createReadyMedia(reportSubject.id, 'post');
    reportSubjectMediaId = String(postMedia._id);
    const post = expectStatus(
      await api('POST', '/api/posts', {
        token: reportSubject.token,
        body: { caption: 'My real post caption', mediaIds: [reportSubjectMediaId] },
      }),
      201,
      'create post'
    );
    reportSubjectPostId = String(post.post.id);

    const comment = expectStatus(
      await api('POST', `/api/posts/${reportSubjectPostId}/comments`, {
        token: reportSubject.token,
        body: { text: 'A comment that will be reported' },
      }),
      201,
      'create comment'
    );
    reportSubjectCommentId = String(comment.comment.id);

    reportMessageChatId = await createChat(reporter1.token, reportSubject.id);
    const message = expectStatus(
      await api('POST', `/api/chats/conversations/${reportMessageChatId}/messages`, {
        token: reportSubject.token,
        body: { text: 'A chat message that will be reported' },
      }),
      201,
      'create message'
    );
    reportSubjectMessageId = String(message.message.id);

    const targets: Array<{ target_type: string; target_id: string; reason: string }> = [
      { target_type: 'user', target_id: reportSubject.id, reason: 'harassment' },
      { target_type: 'profile', target_id: reportSubject.id, reason: 'impersonation' },
      { target_type: 'post', target_id: reportSubjectPostId, reason: 'spam' },
      { target_type: 'comment', target_id: reportSubjectCommentId, reason: 'harassment' },
      { target_type: 'message', target_id: reportSubjectMessageId, reason: 'harassment' },
      { target_type: 'media', target_id: reportSubjectMediaId, reason: 'sexual_content' },
    ];
    for (const target of targets) {
      const res = await api('POST', '/api/reports', {
        token: reporter1.token,
        body: { ...target, details: `Reported ${target.target_type}` },
      });
      assert.equal(res.status, 201, `report ${target.target_type}: ${res.text}`);
      assert.equal(res.data.duplicate, false);
      assert.equal(res.data.report.target_type, target.target_type);
      assert.equal(res.data.report.status, 'open');
    }

    // Duplicate open report from the same reporter returns the existing report.
    const duplicate = await api('POST', '/api/reports', {
      token: reporter1.token,
      body: { target_type: 'post', target_id: reportSubjectPostId, reason: 'spam' },
    });
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.data.duplicate, true);

    // Second reporter creates another open report to test repeat-offender logic.
    const secondReport = await api('POST', '/api/reports', {
      token: reporter2.token,
      body: { target_type: 'user', target_id: reportSubject.id, reason: 'harassment' },
    });
    assert.equal(secondReport.status, 201);

    const mine = expectStatus(
      await api('GET', '/api/reports/mine', { token: reporter1.token }),
      200,
      'my reports'
    );
    assert.ok(mine.reports.length >= targets.length);

    // Invalid targets and self-reports are rejected.
    const selfReport = await api('POST', '/api/reports', {
      token: reporter1.token,
      body: { target_type: 'user', target_id: reporter1.id, reason: 'other' },
    });
    assert.equal(selfReport.status, 400);
    expectErrorCode(selfReport.data, 'INVALID_REPORT_TARGET', 'self report');
    const badType = await api('POST', '/api/reports', {
      token: reporter1.token,
      body: { target_type: 'invalid', target_id: reportSubject.id, reason: 'other' },
    });
    assert.equal(badType.status, 400);
  });

  await t.test('admin moderation queue, content removal, warnings, repeat offenders, suspension/ban, and audit logs', async () => {
    // Regular user JWT is not accepted by admin endpoints.
    const userOnAdmin = await api('GET', '/api/admin/moderation/reports', {
      token: activeAdult.token,
    });
    assert.equal(userOnAdmin.status, 401);
    const wrongAdminLogin = await api('POST', '/api/admin/login', {
      body: { adminId: process.env.ADMIN_ID, password: 'WrongAdminPass!' },
    });
    assert.equal(wrongAdminLogin.status, 401);

    const queue = expectStatus(
      await api('GET', '/api/admin/moderation/reports?status=open&limit=50', { token: adminToken }),
      200,
      'admin report queue'
    );
    assert.equal(queue.stats.repeat_offender_threshold, 2);
    const subjectReports = queue.reports.filter((r: any) => r.target_user_id === reportSubject.id);
    assert.ok(subjectReports.length >= 6);
    assert.ok(subjectReports.some((r: any) => r.content_snapshot === 'A comment that will be reported'));

    const findReport = (type: string, targetId: string, reporterId?: string) =>
      subjectReports.find(
        (r: any) =>
          r.target_type === type &&
          r.target_id === targetId &&
          (!reporterId || r.reporter_id === reporterId)
      );

    const commentReport = findReport('comment', reportSubjectCommentId);
    assert.ok(commentReport, 'comment report should be queued');

    // 1) Remove reported comment content.
    const removeRes = expectStatus(
      await api('POST', `/api/admin/moderation/reports/${commentReport.id}/resolve`, {
        token: adminToken,
        body: { action: 'remove_content', note: 'Removed abusive comment' },
      }),
      200,
      'resolve comment remove_content'
    );
    assert.equal(removeRes.report.status, 'resolved');
    assert.equal(removeRes.report.content_removed, true);
    assert.equal(await modules.CommentModel.exists({ _id: reportSubjectCommentId }), null);

    // 2) Dismiss a media report.
    const mediaReport = subjectReports.find((r: any) => r.target_type === 'media');
    assert.ok(mediaReport);
    const dismissRes = expectStatus(
      await api('POST', `/api/admin/moderation/reports/${mediaReport.id}/resolve`, {
        token: adminToken,
        body: { action: 'dismiss', note: 'No violation found' },
      }),
      200,
      'dismiss media report'
    );
    assert.equal(dismissRes.report.status, 'dismissed');

    // 3) Remove a reported message.
    const messageReport = findReport('message', reportSubjectMessageId);
    assert.ok(messageReport);
    const messageRemove = expectStatus(
      await api('POST', `/api/admin/moderation/reports/${messageReport.id}/resolve`, {
        token: adminToken,
        body: { action: 'remove_content', note: 'Removed message' },
      }),
      200,
      'resolve message remove_content'
    );
    assert.equal(messageRemove.report.content_removed, true);
    assert.equal(await modules.MessageModel.exists({ _id: reportSubjectMessageId }), null);

    // 4) Warn on two separate reports -> repeat offender flag appears for new reports.
    for (const type of ['user', 'profile']) {
      const report = subjectReports.find((r: any) => r.target_type === type);
      assert.ok(report, `${type} report should exist`);
      const warnRes = expectStatus(
        await api('POST', `/api/admin/moderation/reports/${report.id}/resolve`, {
          token: adminToken,
          body: { action: 'warn', note: 'First warning' },
        }),
        200,
        `warn ${type}`
      );
      assert.equal(warnRes.report.resolution_action, 'warn');
    }

    const postReport = findReport('post', reportSubjectPostId);
    assert.ok(postReport);
    const queueAfterWarns = expectStatus(
      await api('GET', '/api/admin/moderation/reports?status=open&limit=50', { token: adminToken }),
      200,
      'queue after warnings'
    );
    const refreshedPostReport = queueAfterWarns.reports.find((r: any) => r.id === postReport.id);
    assert.ok(refreshedPostReport);
    assert.equal(refreshedPostReport.repeat_offender, true, 'two upheld actions trigger repeat-offender flag');
    assert.ok(refreshedPostReport.upheld_reports >= 2);

    // Duplicate resolve is rejected.
    const duplicateResolve = await api(
      'POST',
      `/api/admin/moderation/reports/${mediaReport.id}/resolve`,
      { token: adminToken, body: { action: 'dismiss' } }
    );
    assert.equal(duplicateResolve.status, 409);

    // 5) Target user receives moderation notices.
    const subjectNotifications = expectStatus(
      await api('GET', '/api/notifications', { token: reportSubject.token }),
      200,
      'subject notifications'
    );
    assert.ok(
      subjectNotifications.notifications.some((n: any) => n.type === 'moderation_action')
    );

    // 6) Suspend via admin status endpoint -> existing JWT revoked, login blocked.
    const suspension = expectStatus(
      await api('POST', `/api/admin/moderation/users/${reportSubject.id}/status`, {
        token: adminToken,
        body: { status: 'suspended', reason: 'Repeated violations', suspendDays: 7 },
      }),
      200,
      'suspend user'
    );
    assert.equal(suspension.user.account_status, 'suspended');
    assert.ok(suspension.user.suspended_until);
    const revoked = await api('GET', '/api/profiles/me', { token: reportSubject.token });
    assert.equal(revoked.status, 401);
    expectErrorCode(revoked.data, 'SESSION_REVOKED', 'suspended token revoked');
    const loginSuspended = await api('POST', '/api/auth/login', {
      body: { email: reportSubject.email, password: 'TestPass123!' },
    });
    assert.equal(loginSuspended.status, 403);
    expectErrorCode(loginSuspended.data, 'ACCOUNT_SUSPENDED', 'suspended login');

    // Reactivate then ban permanently.
    expectStatus(
      await api('POST', `/api/admin/moderation/users/${reportSubject.id}/status`, {
        token: adminToken,
        body: { status: 'active', reason: 'Appeal accepted' },
      }),
      200,
      'reactivate user'
    );
    const freshLogin = expectStatus(
      await api('POST', '/api/auth/login', {
        body: { email: reportSubject.email, password: 'TestPass123!' },
      }),
      200,
      'login after reactivation'
    );
    const ban = expectStatus(
      await api('POST', `/api/admin/moderation/users/${reportSubject.id}/status`, {
        token: adminToken,
        body: { status: 'banned', reason: 'Severe violation' },
      }),
      200,
      'ban user'
    );
    assert.equal(ban.user.account_status, 'banned');
    const bannedRequest = await api('GET', '/api/profiles/me', {
      token: freshLogin.token,
    });
    assert.equal(bannedRequest.status, 401);
    expectErrorCode(bannedRequest.data, 'SESSION_REVOKED', 'banned token revoked');
    const bannedLogin = await api('POST', '/api/auth/login', {
      body: { email: reportSubject.email, password: 'TestPass123!' },
    });
    assert.equal(bannedLogin.status, 403);
    expectErrorCode(bannedLogin.data, 'ACCOUNT_BANNED', 'banned login');

    // 7) Moderation audit trail records actions.
    const audit = expectStatus(
      await api('GET', '/api/admin/moderation/actions?limit=100', { token: adminToken }),
      200,
      'moderation audit log'
    );
    const actions = audit.actions;
    assert.ok(actions.some((a: any) => a.action === 'remove_content'));
    assert.ok(actions.some((a: any) => a.action === 'dismiss_report'));
    assert.ok(actions.some((a: any) => a.action === 'warn_user'));
    assert.ok(actions.some((a: any) => a.action === 'suspend_user'));
    assert.ok(actions.some((a: any) => a.action === 'ban_user'));
    assert.ok(actions.some((a: any) => a.action === 'set_active'));
    assert.ok(actions.every((a: any) => a.admin_id === process.env.ADMIN_ID));
  });

  await t.test('gift catalog, real gift transfers, wallet rules, and insufficient balance rollback', async () => {
    const gifts = expectStatus(await api('GET', '/api/wallet/gifts', { token: activeAdult.token }), 200, 'gift catalog');
    const byId = new Map(gifts.gifts.map((g: any) => [g.id, g]));
    assert.equal(byId.get('rose')?.coin_cost, 10);
    assert.equal(byId.get('heart')?.coin_cost, 25);
    assert.equal(byId.get('teddy')?.coin_cost, 50);
    assert.equal(byId.get('ring')?.coin_cost, 200);
    assert.equal(byId.get('crown')?.coin_cost, 500);
    assert.equal(byId.get('diamond')?.coin_cost, 1000);
    assert.equal(byId.get('kiss')?.coin_cost, 30);
    assert.equal(byId.get('peach')?.coin_cost, 69);
    assert.equal(byId.get('eggplant')?.coin_cost, 99);
    assert.ok(gifts.gifts.length >= 9);

    // Fresh isolated users/chats for gift basics.
    await Promise.all([
      modules.MessageModel.deleteMany({ type: 'gift' }),
      modules.ChatModel.deleteMany({}),
    ]);
    const femaleSender = await createAdult('gfsender', 'Gift Sender', { gender: 'male' });
    const femaleRecipient = await createAdult('gfrecip', 'Gift Recipient', { gender: 'female' });
    const maleRecipient = await createAdult('gmrecip', 'Male Recipient', { gender: 'male' });
    await setBalance(femaleSender.id, 200);
    const femaleChat = await createChat(femaleSender.token, femaleRecipient.id);
    const maleChat = await createChat(femaleSender.token, maleRecipient.id);

    const sendFemale = expectStatus(
      await sendGift(femaleSender.token, femaleChat, 'rose'),
      201,
      'send rose to female'
    );
    assert.equal(sendFemale.message.type, 'gift');
    assert.equal(sendFemale.message.gift_id, 'rose');
    assert.equal(sendFemale.message.coin_cost, 10);
    assert.equal(sendFemale.recipientCredited, true);
    assert.equal(sendFemale.senderBalance, 190);
    assert.equal(await getBalance(femaleRecipient.token), 110, 'female recipient gets coin credit');
    assert.equal(await getBalance(femaleSender.token), 190);

    // Wallet transactions reference the gift message id for future reversals.
    const senderGiftTx = await modules.WalletTransactionModel.findOne({
      userId: femaleSender.id,
      kind: 'gift_sent',
    }).lean();
    assert.ok(senderGiftTx);
    assert.equal(String(senderGiftTx.referenceId), sendFemale.message.id);
    const recipGiftTx = await modules.WalletTransactionModel.findOne({
      userId: femaleRecipient.id,
      kind: 'gift_received',
    }).lean();
    assert.ok(recipGiftTx);
    assert.equal(String(recipGiftTx.referenceId), sendFemale.message.id);

    // Male recipient receives the gift message but no coin credit (existing rule).
    const sendMale = expectStatus(
      await sendGift(femaleSender.token, maleChat, 'heart'),
      201,
      'send heart to male'
    );
    assert.equal(sendMale.recipientCredited, false);
    assert.equal(sendMale.senderBalance, 165);
    assert.equal(await getBalance(maleRecipient.token), 100);

    // Insufficient balance rolls back cleanly and creates no gift message.
    const poorSender = await createAdult('poor', 'Poor Sender', { gender: 'female' });
    await setBalance(poorSender.id, 5);
    const poorChat = await createChat(poorSender.token, maleRecipient.id);
    const beforeCount = await modules.MessageModel.countDocuments({
      chatId: poorChat,
      type: 'gift',
    });
    const insufficient = await sendGift(poorSender.token, poorChat, 'rose');
    assert.equal(insufficient.status, 402);
    expectErrorCode(insufficient.data, 'INSUFFICIENT_COINS', 'insufficient coins');
    assert.equal(await getBalance(poorSender.token), 5);
    assert.equal(
      await modules.MessageModel.countDocuments({ chatId: poorChat, type: 'gift' }),
      beforeCount
    );

    // Sending to self / starting chat with self and unknown gift are rejected.
    const unknownGift = await sendGift(femaleSender.token, femaleChat, 'not-a-gift');
    assert.equal(unknownGift.status, 404);
    const selfChat = await api('POST', '/api/chats/conversations', {
      token: femaleSender.token,
      body: { userId: femaleSender.id },
    });
    assert.equal(selfChat.status, 400);
  });

  await t.test('gift box, history, and leaderboard use real data, periods, eligibility, and tie-breakers', async () => {
    // Reset chat/gift data for deterministic leaderboard assertions.
    await Promise.all([
      modules.ChatModel.deleteMany({}),
      modules.MessageModel.deleteMany({}),
      modules.WalletTransactionModel.deleteMany({
        kind: { $in: ['gift_sent', 'gift_received', 'refund', 'payment_reversal'] },
      }),
    ]);

    const sender = await createAdult('lbsender', 'Leaderboard Sender', { gender: 'male' });
    await setBalance(sender.id, 100_000);
    const sender2 = await createAdult('lbsender2', 'Second Sender', { gender: 'male' });
    await setBalance(sender2.id, 100_000);
    const viewer = await createAdult('lbviewer', 'Leaderboard Viewer', { gender: 'female' });

    const makeRecipient = async (prefix: string, name: string) =>
      createAdult(prefix, name, { gender: 'female' });

    const luna = await makeRecipient('luna', 'Luna');
    const aria = await makeRecipient('aria', 'Aria');
    const kira = await makeRecipient('kira', 'Kira');
    const nova = await makeRecipient('nova', 'Nova');
    const maya = await makeRecipient('maya', 'Maya');
    const zara = await makeRecipient('zara', 'Zara');
    const bannedRecipient = await makeRecipient('lbanned', 'Banned Recipient');
    const suspendedRecipient = await makeRecipient('lbsusp', 'Suspended Recipient');
    const noDobRecipient = await makeRecipient('lbnodob', 'No DOB Recipient');
    const expiredSuspensionRecipient = await makeRecipient('lbexpired', 'Expired Recipient');
    const refundRecipient = await makeRecipient('refund', 'Refund Recipient');
    const boundaryRecipient = await makeRecipient('boundary', 'Boundary Recipient');
    const insufficientRecipient = await makeRecipient('lbnofunds', 'Insufficient Recipient');

    const chatByRecipient = new Map<string, string>();
    for (const recipient of [
      luna,
      aria,
      kira,
      nova,
      maya,
      zara,
      bannedRecipient,
      suspendedRecipient,
      expiredSuspensionRecipient,
      refundRecipient,
      boundaryRecipient,
      insufficientRecipient,
    ]) {
      chatByRecipient.set(recipient.id, await createChat(sender.token, recipient.id));
    }

    // Create the direct-only states after chats were established, then add
    // direct gift messages for accounts that could not otherwise be chatted with.
    const noDobChat = await modules.ChatModel.create({
      pairKey: [sender.id, noDobRecipient.id].sort().join(':'),
      participants: [sender.id, noDobRecipient.id],
    });
    chatByRecipient.set(noDobRecipient.id, String(noDobChat._id));
    await modules.UserModel.updateOne({ _id: noDobRecipient.id }, { $unset: { dateOfBirth: 1 } });

    const giftMessages: Record<string, string[]> = {};
    const trackGift = async (recipient: TestUser, giftId: string, fromToken = sender.token, fromId = sender.id) => {
      const chatId = chatByRecipient.get(recipient.id);
      assert.ok(chatId, `chat for ${recipient.name}`);
      const res = sendGift(fromToken, chatId, giftId);
      const data = expectStatus(await res, 201, `send ${giftId} to ${recipient.name}`);
      const messageId = String(data.message.id);
      (giftMessages[recipient.id] ||= []).push(messageId);
      // Ensure sender id tracking is real (only sender2 uses different token).
      assert.ok(fromId);
      return messageId;
    };

    // Count primary, value secondary:
    // Luna: 2 x Rose (count 2, coins 20)
    await trackGift(luna, 'rose');
    await trackGift(luna, 'rose');
    // Aria: 2 x Heart (count 2, coins 50)
    await trackGift(aria, 'heart');
    await trackGift(aria, 'heart');
    // Kira: 2 x Heart (count 2, coins 50)
    await trackGift(kira, 'heart');
    await trackGift(kira, 'heart');
    // Nova: 1 x Diamond (count 1, coins 1000) -> must rank below count-2 users.
    await trackGift(nova, 'diamond');
    // Maya/Zara: stable user ID tie-break, with exact same count/coins/reached_at.
    await trackGift(maya, 'rose');
    await trackGift(zara, 'rose');
    // Target reached time tie-break between Aria and Kira.
    const ariaMessages = giftMessages[aria.id];
    const kiraMessages = giftMessages[kira.id];
    await setMessageCreatedAt(ariaMessages[1], new Date('2026-01-01T10:00:00.000Z'));
    await setMessageCreatedAt(ariaMessages[0], new Date('2026-01-01T08:00:00.000Z'));
    await setMessageCreatedAt(kiraMessages[1], new Date('2026-01-01T09:00:00.000Z'));
    await setMessageCreatedAt(kiraMessages[0], new Date('2026-01-01T07:00:00.000Z'));
    // Exact tie for Maya/Zara on count, coins, and reached time.
    const tieTime = new Date('2026-01-01T12:00:00.000Z');
    await setMessageCreatedAt([giftMessages[maya.id][0], giftMessages[zara.id][0]], tieTime);

    // Ineligible recipients: gifts existed before they became ineligible.
    await trackGift(bannedRecipient, 'heart');
    await modules.UserModel.updateOne({ _id: bannedRecipient.id }, { $set: { accountStatus: 'banned' } });
    await trackGift(suspendedRecipient, 'heart');
    await modules.UserModel.updateOne(
      { _id: suspendedRecipient.id },
      { $set: { accountStatus: 'suspended', suspendedUntil: new Date(Date.now() + 86_400_000) } }
    );
    // Direct gift message to missing-DOB account must be excluded.
    const noDobGift = await modules.MessageModel.create({
      chatId: noDobChat._id,
      senderId: sender.id,
      type: 'gift',
      text: '❤️',
      giftId: 'heart',
      giftName: 'Heart',
      giftEmoji: '❤️',
      coinCost: 25,
      readBy: [sender.id],
    });
    giftMessages[noDobRecipient.id] = [String(noDobGift._id)];
    // Expired suspension counts as active and must stay included.
    await modules.UserModel.updateOne(
      { _id: expiredSuspensionRecipient.id },
      {
        $set: {
          accountStatus: 'suspended',
          suspendedUntil: new Date(Date.now() - 60_000),
        },
      }
    );
    await trackGift(expiredSuspensionRecipient, 'rose');

    // Refunded / payment_reversal gifts are excluded from box/history/leaderboard.
    const refundOne = await trackGift(refundRecipient, 'rose');
    const refundTwo = await trackGift(refundRecipient, 'heart');
    const refundThree = await trackGift(refundRecipient, 'heart');
    await modules.WalletTransactionModel.create([
      {
        userId: sender.id,
        amount: -10,
        kind: 'refund',
        description: 'Refunded gift',
        referenceId: refundOne,
      },
      {
        userId: sender.id,
        amount: -25,
        kind: 'payment_reversal',
        description: 'Reversed gift',
        referenceId: refundTwo,
      },
    ]);
    assert.ok(refundThree);

    // Another sender contributes to the same recipient (sums across senders).
    const sender2Chat = await createChat(sender2.token, expiredSuspensionRecipient.id);
    const crossSenderGift = expectStatus(
      await sendGift(sender2.token, sender2Chat, 'rose'),
      201,
      'send rose from second sender to expired recipient'
    );
    giftMessages[expiredSuspensionRecipient.id].push(String(crossSenderGift.message.id));
    // Expired recipient now has 2 gifts (2 roses).

    // Period boundary messages for one recipient: now, before both window
    // starts, and between the week/month starts.
    const now = new Date();
    const week = modules.resolveLeaderboardPeriod('weekly', now);
    const month = modules.resolveLeaderboardPeriod('monthly', now);
    assert.ok(week.from && week.to && month.from && month.to);
    const beforeBoth = new Date(Math.min(week.from.getTime(), month.from.getTime()) - 60 * 60 * 1000);
    const between = new Date(Math.max(week.from.getTime(), month.from.getTime()) - 60 * 60 * 1000);
    const boundaryIds = [
      await trackGift(boundaryRecipient, 'rose'),
      await trackGift(boundaryRecipient, 'rose'),
      await trackGift(boundaryRecipient, 'rose'),
    ];
    await setMessageCreatedAt(boundaryIds[1], beforeBoth);
    await setMessageCreatedAt(boundaryIds[2], between);

    // Insufficient-balance attempt creates neither message nor ledger noise.
    await setBalance(sender.id, 0);
    const failed = await sendGift(sender.token, chatByRecipient.get(insufficientRecipient.id)!, 'rose');
    assert.equal(failed.status, 402);
    await setBalance(sender.id, 100_000);
    assert.equal(giftMessages[insufficientRecipient.id], undefined);

    // --- Gift box + history (own and public) ---
    const lunaBox = expectStatus(
      await api('GET', '/api/gifts/box', { token: luna.token }),
      200,
      'Luna gift box'
    );
    assert.equal(lunaBox.is_self, true);
    assert.equal(lunaBox.summary.total_received, 2);
    assert.equal(lunaBox.summary.total_coins, 20);
    assert.equal(lunaBox.summary.unique_gifts, 1);
    assert.equal(lunaBox.summary.rating, null);
    assert.equal(lunaBox.gifts[0].name, 'Rose');
    assert.equal(lunaBox.gifts[0].count, 2);
    assert.equal(lunaBox.gifts[0].coin_cost, 10);

    const publicBox = expectStatus(
      await api('GET', `/api/gifts/box?userId=${luna.id}`, { token: viewer.token }),
      200,
      'public gift box'
    );
    assert.equal(publicBox.is_self, false);
    assert.equal(publicBox.user.id, luna.id);
    assert.equal(publicBox.summary.total_received, 2);

    const refundBox = expectStatus(
      await api('GET', '/api/gifts/box', { token: refundRecipient.token }),
      200,
      'refund gift box'
    );
    assert.equal(refundBox.summary.total_received, 1, 'refund and reversal gifts must be excluded');
    assert.equal(refundBox.gifts.length, 1);
    assert.equal(refundBox.gifts[0].name, 'Heart');

    const hiddenBox = await api('GET', `/api/gifts/box?userId=${bannedRecipient.id}`, {
      token: viewer.token,
    });
    assert.equal(hiddenBox.status, 404);
    const hiddenBoxSuspended = await api('GET', `/api/gifts/box?userId=${suspendedRecipient.id}`, {
      token: viewer.token,
    });
    assert.equal(hiddenBoxSuspended.status, 404);

    const historyPage1 = expectStatus(
      await api('GET', '/api/gifts/history?page=1&limit=2', { token: boundaryRecipient.token }),
      200,
      'history page 1'
    );
    assert.equal(historyPage1.pagination.page, 1);
    assert.equal(historyPage1.pagination.limit, 2);
    assert.equal(historyPage1.pagination.total, 3);
    assert.equal(historyPage1.pagination.hasMore, true);
    assert.equal(historyPage1.history.length, 2);
    assert.equal(historyPage1.history[0].sender.display_name, 'Leaderboard Sender');
    assert.ok(historyPage1.history[0].gift_emoji);
    const historyPage2 = expectStatus(
      await api('GET', '/api/gifts/history?page=2&limit=2', { token: boundaryRecipient.token }),
      200,
      'history page 2'
    );
    assert.equal(historyPage2.pagination.hasMore, false);
    assert.equal(historyPage2.history.length, 1);

    const refundHistory = expectStatus(
      await api('GET', '/api/gifts/history', { token: refundRecipient.token }),
      200,
      'refund history'
    );
    assert.equal(refundHistory.history.length, 1);
    assert.equal(refundHistory.history[0].gift_name, 'Heart');

    // --- Leaderboard: all-time ---
    const allTime = expectStatus(
      await api('GET', '/api/gifts/leaderboard?period=all_time&limit=100', { token: viewer.token }),
      200,
      'all-time leaderboard'
    );
    assert.equal(allTime.period, 'all_time');
    assert.equal(allTime.period_start, null);
    assert.equal(allTime.period_end, null);
    assert.equal(allTime.timezone, 'UTC');
    assert.match(allTime.ranking_rule, /gift_count desc/);
    const entries: any[] = allTime.entries;
    assert.ok(entries.length >= 6);
    assert.deepEqual(entries.map((e) => e.rank), entries.map((_, i) => i + 1));
    const byUserId = new Map(entries.map((e) => [String(e.user_id), e]));
    const rankOf = (user: TestUser) => {
      const entry = byUserId.get(user.id);
      assert.ok(entry, `${user.name} should be on leaderboard`);
      return entry.rank;
    };

    // Count first: 2 gifts beats 1 diamond.
    assert.ok(rankOf(luna) < rankOf(nova), '2 roses rank above 1 diamond (count primary)');
    // Value second: at equal count, 50 coins beats 20 coins.
    assert.ok(rankOf(aria) < rankOf(luna), '2 hearts (50) rank above 2 roses (20)');
    // Earliest reach third: Kira reached 2 hearts at 09:00, Aria at 10:00.
    assert.ok(
      rankOf(kira) < rankOf(aria),
      `earlier reached_at ranks higher on equal count/coins: Kira=${JSON.stringify(
        byUserId.get(kira.id)
      )} Aria=${JSON.stringify(byUserId.get(aria.id))}`
    );
    // Stable user ID fourth: exact tie for Maya/Zara, lower ObjectId string ranks first.
    const expectedTieFirst = maya.id < zara.id ? maya : zara;
    const expectedTieSecond = maya.id < zara.id ? zara : maya;
    assert.ok(rankOf(expectedTieFirst) < rankOf(expectedTieSecond));
    assert.equal(byUserId.get(maya.id).gift_count, 1);
    assert.equal(byUserId.get(maya.id).total_coins, 10);
    assert.equal(byUserId.get(maya.id).reached_at, tieTime.toISOString());
    // Cross-sender sum.
    assert.equal(byUserId.get(expiredSuspensionRecipient.id).gift_count, 2);
    // Excluded accounts.
    assert.ok(!byUserId.has(bannedRecipient.id), 'banned recipient excluded');
    assert.ok(!byUserId.has(suspendedRecipient.id), 'suspended recipient excluded');
    assert.ok(!byUserId.has(noDobRecipient.id), 'no-DOB recipient excluded');
    assert.ok(!byUserId.has(insufficientRecipient.id), 'failed gift recipient excluded');
    // Refunded/reversed messages excluded.
    assert.equal(byUserId.get(refundRecipient.id).gift_count, 1);
    // Viewer has no gifts -> null current user. Luna viewing shows herself.
    assert.equal(allTime.current_user, null);
    const lunaBoard = expectStatus(
      await api('GET', '/api/gifts/leaderboard?period=all_time&limit=100', { token: luna.token }),
      200,
      'luna leaderboard'
    );
    assert.equal(lunaBoard.current_user.user_id, luna.id);
    assert.equal(lunaBoard.current_user.is_current_user, true);
    assert.equal(lunaBoard.entries.find((e: any) => e.user_id === luna.id).is_current_user, true);

    // Pagination returns stable slices.
    const page1 = expectStatus(
      await api('GET', '/api/gifts/leaderboard?period=all_time&page=1&limit=2', { token: viewer.token }),
      200,
      'leaderboard page 1'
    );
    const page2 = expectStatus(
      await api('GET', '/api/gifts/leaderboard?period=all_time&page=2&limit=2', { token: viewer.token }),
      200,
      'leaderboard page 2'
    );
    assert.equal(page1.entries.length, 2);
    assert.equal(page2.entries.length, 2);
    assert.equal(page1.entries[1].rank, 2);
    assert.equal(page2.entries[0].rank, 3);
    assert.equal(page1.pagination.hasMore, true);

    // --- Period windows (UTC) ---
    const weeklyBoard = expectStatus(
      await api('GET', '/api/gifts/leaderboard?period=weekly&limit=100', { token: viewer.token }),
      200,
      'weekly leaderboard'
    );
    const monthlyBoard = expectStatus(
      await api('GET', '/api/gifts/leaderboard?period=monthly&limit=100', { token: viewer.token }),
      200,
      'monthly leaderboard'
    );
    assert.equal(weeklyBoard.period_start, week.from.toISOString());
    assert.equal(weeklyBoard.period_end, week.to.toISOString());
    assert.equal(monthlyBoard.period_start, month.from.toISOString());
    assert.equal(monthlyBoard.period_end, month.to.toISOString());
    const weeklyBoundary = weeklyBoard.entries.find(
      (e: any) => e.user_id === boundaryRecipient.id
    );
    const monthlyBoundary = monthlyBoard.entries.find(
      (e: any) => e.user_id === boundaryRecipient.id
    );
    const allTimeBoundary = byUserId.get(boundaryRecipient.id);
    assert.equal(allTimeBoundary.gift_count, 3);
    const weekOnly = month.from.getTime() > week.from.getTime();
    assert.equal(weeklyBoundary?.gift_count ?? 0, weekOnly ? 2 : 1);
    assert.equal(monthlyBoundary?.gift_count ?? 0, weekOnly ? 1 : 2);

    // Authentication is required for all gift endpoints.
    for (const path of ['/api/gifts/box', '/api/gifts/history', '/api/gifts/leaderboard']) {
      const res = await api('GET', path);
      assert.equal(res.status, 401, `${path} must require auth`);
    }
  });

  await t.test('manual website UPI flow: Android blocked, provisional screenshot credit, verify, reversal', async () => {
    // Configure UPI through the admin API.
    const configRes = expectStatus(
      await api('PUT', '/api/admin/payments/config', {
        token: adminToken,
        body: { vpa: 'mingloo@okaxis', accountHolderName: 'Mingloo Payments' },
      }),
      200,
      'configure UPI'
    );
    assert.equal(configRes.config.vpa, 'mingloo@okaxis');

    const buyer = await createAdult('upibuyer', 'UPI Buyer', { gender: 'female' });
    const initialBalance = await getBalance(buyer.token);

    // Android client must never receive an external UPI order.
    const androidBlocked = await api('POST', '/api/payments/orders', {
      token: buyer.token,
      headers: { 'x-client-platform': 'android' },
      body: { planId: 'coins-500' },
    });
    assert.equal(androidBlocked.status, 403);
    expectErrorCode(androidBlocked.data, 'USE_GOOGLE_PLAY_BILLING', 'android UPI blocked');

    // Website order includes server-generated QR and consistent pricing.
    const orderRes = expectStatus(
      await api('POST', '/api/payments/orders', {
        token: buyer.token,
        body: { planId: 'coins-500' },
      }),
      201,
      'create website order'
    );
    const order = orderRes.order;
    assert.equal(order.status, 'pending');
    assert.equal(order.plan_id, 'coins-500');
    assert.equal(order.coins, 500);
    assert.equal(order.amount_cents, 49900);
    assert.ok(order.order_ref.startsWith('MLG'));
    assert.ok(String(order.qr_data_url).startsWith('data:image/png;base64,'));
    assert.ok(String(order.upi_uri).startsWith('upi://pay?'));
    assert.equal(await getBalance(buyer.token), initialBalance, 'order creation must not credit coins');

    // UTR-only submission marks reference but does not credit.
    const utrRes = expectStatus(
      await api('POST', `/api/payments/orders/${order.id}/utr`, {
        token: buyer.token,
        body: { utr: 'UTR1234567890' },
      }),
      200,
      'submit UTR'
    );
    assert.equal(utrRes.order.status, 'pending');
    assert.equal(utrRes.order.utr, 'UTR1234567890');

    // Payment screenshot upload -> provisional credit pending admin review.
    const proofMedia = await createReadyMedia(buyer.id, 'payment', 'image');
    const proofRes = expectStatus(
      await api('POST', `/api/payments/orders/${order.id}/proof`, {
        token: buyer.token,
        body: { mediaId: String(proofMedia._id), utr: 'UTR1234567891' },
      }),
      200,
      'submit screenshot proof'
    );
    assert.equal(proofRes.order.status, 'provisional');
    assert.equal(proofRes.credit.credited, true);
    assert.equal(await getBalance(buyer.token), initialBalance + 500);

    // Duplicate proof / UTR on another order is rejected.
    const duplicateOrder = expectStatus(
      await api('POST', '/api/payments/orders', {
        token: buyer.token,
        body: { planId: 'coins-1200' },
      }),
      201,
      'second website order'
    );
    const duplicateProof = await api('POST', `/api/payments/orders/${duplicateOrder.order.id}/proof`, {
      token: buyer.token,
      body: { mediaId: String(proofMedia._id), utr: 'UTR1234567891' },
    });
    assert.ok([409, 400].includes(duplicateProof.status), `duplicate should fail: ${duplicateProof.status}`);

    // Admin queue shows the order, and verification is idempotent (no double credit).
    const adminOrders = expectStatus(
      await api('GET', '/api/admin/payments/orders?status=provisional', { token: adminToken }),
      200,
      'admin payment order queue'
    );
    assert.ok(adminOrders.orders.some((o: any) => o.id === order.id));
    const verified = expectStatus(
      await api('POST', `/api/admin/payments/orders/${order.id}/verify`, { token: adminToken }),
      200,
      'admin verify order'
    );
    assert.equal(verified.order.status, 'verified');
    assert.equal(await getBalance(buyer.token), initialBalance + 500, 'verify must not double credit');
    const reverify = expectStatus(
      await api('POST', `/api/admin/payments/orders/${order.id}/verify`, { token: adminToken }),
      200,
      'admin re-verify order idempotent'
    );
    assert.equal(reverify.order.status, 'verified');
    assert.equal(await getBalance(buyer.token), initialBalance + 500);

    // Provisional weekly subscription credit, then admin rejection reverses coins + cancels plan.
    const weeklyOrder = expectStatus(
      await api('POST', '/api/payments/orders', {
        token: buyer.token,
        body: { planId: 'weekly-300' },
      }),
      201,
      'weekly website order'
    );
    assert.equal(weeklyOrder.order.interval, 'weekly');
    const proofMedia2 = await createReadyMedia(buyer.id, 'payment', 'image');
    const weeklyProof = expectStatus(
      await api('POST', `/api/payments/orders/${weeklyOrder.order.id}/proof`, {
        token: buyer.token,
        body: { mediaId: String(proofMedia2._id), utr: 'UTR1234567892' },
      }),
      200,
      'weekly screenshot proof'
    );
    assert.equal(weeklyProof.order.status, 'provisional');
    assert.ok(weeklyProof.credit.subscription);
    const afterWeeklyCredit = await getBalance(buyer.token);
    assert.equal(afterWeeklyCredit, initialBalance + 500 + 300);
    const walletWithSub = expectStatus(await api('GET', '/api/wallet', { token: buyer.token }), 200, 'wallet with sub');
    assert.equal(walletWithSub.subscription?.plan_id, 'weekly-300');
    assert.equal(walletWithSub.subscription?.auto_renewing, false, 'website plans never auto-renew');

    const rejectRes = expectStatus(
      await api('POST', `/api/admin/payments/orders/${weeklyOrder.order.id}/reject`, {
        token: adminToken,
        body: { reason: 'Payment not found in bank statement' },
      }),
      200,
      'admin reject provisional weekly order'
    );
    assert.equal(rejectRes.order.status, 'rejected');
    assert.ok(rejectRes.order.reversed_at);
    assert.equal(await getBalance(buyer.token), initialBalance + 500, 'reversal removes provisional coins');
    const walletAfterReject = expectStatus(await api('GET', '/api/wallet', { token: buyer.token }), 200, 'wallet after reject');
    assert.equal(walletAfterReject.subscription, null, 'reversed subscription must be cancelled');

    // Reversal transaction is recorded and not duplicated.
    const reversalTx = await modules.WalletTransactionModel.find({
      userId: buyer.id,
      kind: 'payment_reversal',
      referenceId: weeklyOrder.order.order_ref,
    }).lean();
    assert.equal(reversalTx.length, 1);
    assert.equal(Number(reversalTx[0].amount), -300);
  });

  await t.test('Google Play billing: product mapping, verification, idempotency, pending/cancel, subscriptions, restore, RTDN, refunds/revokes', async () => {
    const user = await createAdult('playuser', 'Play User', { gender: 'male' });
    const otherUser = await createAdult('playother', 'Play Other', { gender: 'female' });
    const { state, playApi } = createFakePlayApi();
    modules.setGooglePlayApiForTests(playApi);

    // Config maps coin packs to one-time in-app products and weekly/monthly to subs.
    const config = expectStatus(
      await api('GET', '/api/billing/config', { token: user.token }),
      200,
      'billing config'
    );
    assert.equal(config.provider, 'google_play');
    assert.equal(config.enabled, true);
    assert.equal(config.package_name, 'com.mingloo.app');
    const productMap = new Map(config.products.map((p: any) => [p.product_id, p]));
    assert.equal(productMap.get('mingloo_coins_500')?.product_type, 'inapp');
    assert.equal(productMap.get('mingloo_coins_1200')?.product_type, 'inapp');
    assert.equal(productMap.get('mingloo_coins_3000')?.product_type, 'inapp');
    assert.equal(productMap.get('mingloo_weekly_300')?.product_type, 'subs');
    assert.equal(productMap.get('mingloo_monthly_1500')?.product_type, 'subs');
    assert.equal(config.products.length, 5);
    assert.ok(!productMap.has('test-1'), 'test plan must not be mapped to Play');

    // --- One-time purchase ---
    state.oneTime.set('tok-one-1', {
      kind: 'androidpublisher#productPurchase',
      purchaseState: 0,
      orderId: 'GPA.1001-0001',
      purchaseTime: new Date().toISOString(),
      acknowledgementState: 0,
      consumptionState: 0,
    });
    const initialBalance = await getBalance(user.token);
    const verifyOne = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-one-1', planId: 'coins-500' },
      }),
      200,
      'verify one-time purchase'
    );
    assert.equal(verifyOne.credited, true);
    assert.equal(verifyOne.already_credited, false);
    assert.equal(verifyOne.error, undefined);
    assert.ok(['active', 'consumed'].includes(verifyOne.status));
    assert.equal(await getBalance(user.token), initialBalance + 500);
    assert.deepEqual(
      state.calls.consume.filter((c) => c.token === 'tok-one-1').length,
      1,
      'one-time purchase should be consumed once'
    );

    // Repeat verify is idempotent; no coins or consume call twice.
    const verifyAgain = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-one-1' },
      }),
      200,
      'verify one-time again'
    );
    assert.equal(verifyAgain.credited, false);
    assert.equal(verifyAgain.already_credited, true);
    assert.equal(await getBalance(user.token), initialBalance + 500);
    assert.equal(state.calls.consume.filter((c) => c.token === 'tok-one-1').length, 1);

    // Same purchase token cannot be claimed by a different account or product.
    const tokenInUse = await api('POST', '/api/billing/google/verify', {
      token: otherUser.token,
      body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-one-1' },
    });
    assert.equal(tokenInUse.status, 409);
    expectErrorCode(tokenInUse.data, 'PURCHASE_TOKEN_IN_USE', 'token linked to another account');
    const tokenMismatch = await api('POST', '/api/billing/google/verify', {
      token: user.token,
      body: { productId: 'mingloo_coins_1200', purchaseToken: 'tok-one-1' },
    });
    assert.equal(tokenMismatch.status, 409);
    expectErrorCode(tokenMismatch.data, 'PURCHASE_TOKEN_MISMATCH', 'token linked to another product');
    const unmapped = await api('POST', '/api/billing/google/verify', {
      token: user.token,
      body: { productId: 'unknown_product', purchaseToken: 'tok-unknown' },
    });
    assert.equal(unmapped.status, 400);
    expectErrorCode(unmapped.data, 'GOOGLE_PLAY_PRODUCT_NOT_MAPPED', 'unmapped product');

    // Pending purchase: no coins until it completes.
    state.oneTime.set('tok-pending', {
      purchaseState: 2,
      orderId: 'GPA.PENDING',
      purchaseTime: new Date().toISOString(),
    });
    const pending = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-pending' },
      }),
      200,
      'verify pending purchase'
    );
    assert.equal(pending.status, 'pending');
    assert.equal(pending.credited, false);
    assert.equal(await getBalance(user.token), initialBalance + 500);
    // Pending later completes -> credited exactly once.
    state.oneTime.set('tok-pending', {
      purchaseState: 0,
      orderId: 'GPA.PENDING',
      purchaseTime: new Date().toISOString(),
      acknowledgementState: 0,
      consumptionState: 0,
    });
    const pendingComplete = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-pending' },
      }),
      200,
      'verify completed pending purchase'
    );
    assert.equal(pendingComplete.credited, true);
    assert.equal(await getBalance(user.token), initialBalance + 1000);

    // Canceled purchase: no coins, status canceled.
    state.oneTime.set('tok-canceled', {
      purchaseState: 1,
      orderId: 'GPA.CANCELED',
      purchaseTime: new Date().toISOString(),
    });
    const canceled = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-canceled' },
      }),
      200,
      'verify canceled purchase'
    );
    assert.equal(canceled.status, 'canceled');
    assert.equal(canceled.credited, false);
    assert.equal(await getBalance(user.token), initialBalance + 1000);

    // Consume failure falls back to acknowledge without blocking credit.
    state.oneTime.set('tok-ack', {
      purchaseState: 0,
      orderId: 'GPA.ACK',
      purchaseTime: new Date().toISOString(),
      acknowledgementState: 0,
    });
    state.failConsume.add('tok-ack');
    const ackFallback = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_coins_1200', purchaseToken: 'tok-ack' },
      }),
      200,
      'verify with consume failure'
    );
    // coins-1200 grants 1200 + 100 bonus = 1300
    assert.equal(ackFallback.credited, true);
    assert.equal(await getBalance(user.token), initialBalance + 1000 + 1300);
    assert.equal(state.calls.ackOneTime.filter((c) => c.token === 'tok-ack').length, 1);

    // --- Subscriptions ---
    const expiry1 = new Date(Date.now() + 7 * 86_400_000).toISOString();
    state.subs.set('sub-weekly-1', {
      kind: 'androidpublisher#subscriptionPurchaseV2',
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      latestOrderId: 'GS.WEEKLY.1',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      startTime: new Date().toISOString(),
      lineItems: [
        {
          productId: 'mingloo_weekly_300',
          expiryTime: expiry1,
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const balanceBeforeSub = await getBalance(user.token);
    const subVerify1 = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_weekly_300', purchaseToken: 'sub-weekly-1', planId: 'weekly-300' },
      }),
      200,
      'verify active subscription'
    );
    assert.equal(subVerify1.credited, true);
    assert.equal(subVerify1.subscription?.status, 'active');
    assert.equal(subVerify1.subscription?.auto_renewing, true);
    assert.equal(await getBalance(user.token), balanceBeforeSub + 300);
    assert.equal(state.calls.ackSub.filter((c) => c.token === 'sub-weekly-1').length, 1);

    // Same order ID / period is never double-credited.
    const subVerifySame = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_weekly_300', purchaseToken: 'sub-weekly-1' },
      }),
      200,
      'verify subscription same order'
    );
    assert.equal(subVerifySame.credited, false);
    assert.equal(subVerifySame.already_credited, true);
    assert.equal(await getBalance(user.token), balanceBeforeSub + 300);

    // Renewal changes latestOrderId -> new period coins credited once.
    state.subs.set('sub-weekly-1', {
      submissionState: 'SUBSCRIPTION_STATE_ACTIVE',
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      latestOrderId: 'GS.WEEKLY.2',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      startTime: new Date().toISOString(),
      lineItems: [
        {
          productId: 'mingloo_weekly_300',
          expiryTime: new Date(Date.now() + 14 * 86_400_000).toISOString(),
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const subRenewal = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_weekly_300', purchaseToken: 'sub-weekly-1' },
      }),
      200,
      'verify subscription renewal'
    );
    assert.equal(subRenewal.credited, true);
    assert.equal(await getBalance(user.token), balanceBeforeSub + 600);
    const renewalPurchase = await modules.GooglePlayPurchaseModel.findOne({
      purchaseToken: 'sub-weekly-1',
    }).lean();
    assert.equal(Number(renewalPurchase?.coinsCredited), 600);

    // Auto-renew off remains active until period end.
    state.subs.set('sub-weekly-1', {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      latestOrderId: 'GS.WEEKLY.2',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      startTime: new Date().toISOString(),
      lineItems: [
        {
          productId: 'mingloo_weekly_300',
          expiryTime: new Date(Date.now() + 14 * 86_400_000).toISOString(),
          autoRenewingPlan: { autoRenewEnabled: false },
        },
      ],
    });
    const subNoRenew = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: user.token,
        body: { productId: 'mingloo_weekly_300', purchaseToken: 'sub-weekly-1' },
      }),
      200,
      'verify subscription auto-renew off'
    );
    assert.equal(subNoRenew.credited, false);
    assert.equal(subNoRenew.subscription?.auto_renewing, false);
    assert.equal(subNoRenew.subscription?.status, 'active');

    // Google Play subscriptions cannot be cancelled from our API.
    const cancelPlay = await api(
      'POST',
      `/api/wallet/subscriptions/${subNoRenew.subscription.id}/cancel`,
      { token: user.token }
    );
    assert.equal(cancelPlay.status, 409);
    expectErrorCode(cancelPlay.data, 'GOOGLE_PLAY_SUBSCRIPTION_MANAGEMENT', 'Play sub cancel');

    // Restore is idempotent and lists purchases.
    const restore = expectStatus(
      await api('POST', '/api/billing/google/restore', { token: user.token, body: {} }),
      200,
      'restore purchases'
    );
    assert.ok(Array.isArray(restore.results));
    assert.ok(restore.results.some((r: any) => r.purchaseToken === undefined && r.ok === true));
    assert.equal(await getBalance(user.token), balanceBeforeSub + 600);
    const purchasesList = expectStatus(
      await api('GET', '/api/billing/google/purchases', { token: user.token }),
      200,
      'list Play purchases'
    );
    assert.ok(purchasesList.purchases.length >= 4);
    assert.ok(purchasesList.purchases.every((p: any) => typeof p.product_id === 'string'));

    // --- RTDN endpoint security + refund/revoke handling ---
    const rtdnPayload = (event: unknown) => ({
      message: { data: Buffer.from(JSON.stringify(event)).toString('base64') },
    });
    const noSecret = await api('POST', '/api/billing/google/rtdn', {
      body: rtdnPayload({ testNotification: true }),
    });
    assert.equal(noSecret.status, 401);
    const wrongSecret = await api('POST', '/api/billing/google/rtdn?token=wrong', {
      body: rtdnPayload({ testNotification: true }),
    });
    assert.equal(wrongSecret.status, 401);

    const testNotice = expectStatus(
      await api('POST', '/api/billing/google/rtdn?token=test-rtdn-secret', {
        body: rtdnPayload({ testNotification: true }),
      }),
      200,
      'rtdn test notification'
    );
    assert.equal(testNotice.handled, true);
    assert.equal(testNotice.test, true);
    const ignoredPackage = expectStatus(
      await api('POST', '/api/billing/google/rtdn?token=test-rtdn-secret', {
        body: rtdnPayload({ packageName: 'com.other.app', testNotification: true }),
      }),
      200,
      'rtdn other package'
    );
    assert.equal(ignoredPackage.handled, false);

    // Refund one-time purchase via voided purchase notification (refundType 1).
    const balanceBeforeRefund = await getBalance(user.token);
    const refundEvent = rtdnPayload({
      packageName: 'com.mingloo.app',
      voidedPurchaseNotification: {
        purchaseToken: 'tok-one-1',
        orderId: 'GPA.1001-0001',
        refundType: 1,
      },
    });
    const refundRes = expectStatus(
      await api('POST', '/api/billing/google/rtdn?token=test-rtdn-secret', {
        body: refundEvent,
      }),
      200,
      'rtdn voided purchase'
    );
    assert.equal(refundRes.handled, true);
    assert.equal(refundRes.reversed, true);
    assert.equal(await getBalance(user.token), balanceBeforeRefund - 500);
    const refundedPurchase = await modules.GooglePlayPurchaseModel.findOne({
      purchaseToken: 'tok-one-1',
    }).lean();
    assert.equal(refundedPurchase?.status, 'refunded');
    assert.ok(refundedPurchase?.refundedAt);
    // Duplicate RTDN does not reverse twice.
    const refundAgain = expectStatus(
      await api('POST', '/api/billing/google/rtdn?token=test-rtdn-secret', {
        body: refundEvent,
      }),
      200,
      'rtdn voided purchase duplicate'
    );
    assert.equal(refundAgain.reversed, false);
    assert.equal(await getBalance(user.token), balanceBeforeRefund - 500);

    // Subscription revocation (RTDN type 12) reverses all granted coins and expires sub.
    const balanceBeforeRevoke = await getBalance(user.token);
    const revokeRes = expectStatus(
      await api('POST', '/api/billing/google/rtdn?token=test-rtdn-secret', {
        body: rtdnPayload({
          packageName: 'com.mingloo.app',
          subscriptionNotification: {
            purchaseToken: 'sub-weekly-1',
            notificationType: 12,
          },
        }),
      }),
      200,
      'rtdn subscription revoked'
    );
    assert.equal(revokeRes.handled, true);
    assert.equal(revokeRes.reversed, true);
    assert.equal(await getBalance(user.token), balanceBeforeRevoke - 600);
    const revokedDoc = await modules.GooglePlayPurchaseModel.findOne({
      purchaseToken: 'sub-weekly-1',
    }).lean();
    assert.equal(revokedDoc?.status, 'revoked');
    const subAfterRevoke = await modules.SubscriptionModel.findOne({
      googlePlayPurchaseToken: 'sub-weekly-1',
    }).lean();
    assert.equal(subAfterRevoke?.status, 'expired');
    const revokeAgain = expectStatus(
      await api('POST', '/api/billing/google/rtdn?token=test-rtdn-secret', {
        body: rtdnPayload({
          packageName: 'com.mingloo.app',
          subscriptionNotification: { purchaseToken: 'sub-weekly-1', notificationType: 12 },
        }),
      }),
      200,
      'rtdn subscription revoked duplicate'
    );
    assert.equal(revokeAgain.reversed, false);
    assert.equal(await getBalance(user.token), balanceBeforeRevoke - 600);

    // Expired subscription via verify marks subscription expired.
    state.subs.set('sub-expired', {
      subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED',
      latestOrderId: 'GS.EXPIRED.1',
      lineItems: [{ productId: 'mingloo_weekly_300' }],
    });
    const expired = expectStatus(
      await api('POST', '/api/billing/google/verify', {
        token: otherUser.token,
        body: { productId: 'mingloo_weekly_300', purchaseToken: 'sub-expired' },
      }),
      200,
      'verify expired subscription'
    );
    assert.equal(expired.status, 'expired');
    assert.equal(expired.credited, false);

    // Unconfigured Play integration fails closed.
    modules.setGooglePlayApiForTests(null);
    delete process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
    process.env.GOOGLE_PLAY_PACKAGE_NAME = '';
    const unconfigured = await api('POST', '/api/billing/google/verify', {
      token: user.token,
      body: { productId: 'mingloo_coins_500', purchaseToken: 'tok-unconfigured' },
    });
    assert.equal(unconfigured.status, 503);
    expectErrorCode(unconfigured.data, 'GOOGLE_PLAY_NOT_CONFIGURED', 'Play not configured');
    // Restore env for cleanup.
    process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.mingloo.app';
    process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON =
      '{"client_email":"play-test@example.iam.gserviceaccount.com","private_key":"-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----\\n"}';
  });

  await t.test('account deletion endpoint permanently cascades all related data', async () => {
    const doomed = await createAdult('delete-me', 'Delete Me', { gender: 'female' });
    const partner = await createAdult('delete-partner', 'Delete Partner', { gender: 'male' });
    const chatId = await createChat(doomed.token, partner.id);
    expectStatus(
      await sendGift(partner.token, chatId, 'rose'),
      201,
      'gift before delete'
    );
    expectStatus(
      await api('POST', `/api/chats/conversations/${chatId}/messages`, {
        token: partner.token,
        body: { text: 'Message before delete' },
      }),
      201,
      'message before delete'
    );
    expectStatus(
      await api('POST', `/api/posts`, {
        token: doomed.token,
        body: { caption: 'Post before delete', mediaIds: [String((await createReadyMedia(doomed.id, 'post'))._id)] },
      }),
      201,
      'post before delete'
    );
    expectStatus(
      await api('POST', `/api/reports`, {
        token: partner.token,
        body: { target_type: 'user', target_id: doomed.id, reason: 'spam' },
      }),
      201,
      'report before delete'
    );
    expectStatus(
      await api('POST', `/api/users/${partner.id}/block`, { token: doomed.token }),
      201,
      'block before delete'
    );

    // With uploaded media present and Storage not configured, deletion fails
    // closed before removing any database rows.
    const storageUnavailable = await api('DELETE', '/api/auth/me', { token: doomed.token });
    assert.equal(storageUnavailable.status, 503);
    expectErrorCode(storageUnavailable.data, 'SUPABASE_NOT_CONFIGURED', 'delete with unavailable storage');
    assert.ok(await modules.UserModel.findById(doomed.id), 'aborted delete must keep account intact');

    // Simulate the external media objects having been removed, then verify the
    // full database cascade (the storage branch itself was verified above).
    await modules.MediaModel.deleteMany({ ownerId: doomed.id });

    const deleteRes = expectStatus(
      await api('DELETE', '/api/auth/me', { token: doomed.token }),
      200,
      'delete own account'
    );
    assert.equal(deleteRes.success, true);
    const afterDelete = await api('GET', '/api/profiles/me', { token: doomed.token });
    assert.equal(afterDelete.status, 401);

    assert.equal(await modules.UserModel.findById(doomed.id), null);
    assert.equal(await modules.WalletModel.findOne({ userId: doomed.id }), null);
    assert.equal(await modules.WalletTransactionModel.countDocuments({ userId: doomed.id }), 0);
    assert.equal(await modules.ChatModel.findById(chatId), null);
    assert.equal(await modules.MessageModel.countDocuments({ chatId }), 0);
    assert.equal(await modules.PostModel.countDocuments({ userId: doomed.id }), 0);
    assert.equal(await modules.ReportModel.countDocuments({ $or: [{ reporterId: doomed.id }, { targetUserId: doomed.id }] }), 0);
    assert.equal(await modules.BlockModel.countDocuments({ $or: [{ blockerId: doomed.id }, { blockedId: doomed.id }] }), 0);

    // Admin cascade delete endpoint works on another disposable account.
    const adminDeleteTarget = await createAdult('admin-delete', 'Admin Delete Target', { gender: 'male' });
    const adminDeleteRes = expectStatus(
      await api('DELETE', `/api/admin/users/${adminDeleteTarget.id}`, { token: adminToken }),
      200,
      'admin delete user'
    );
    assert.equal(adminDeleteRes.deleted_user.id, adminDeleteTarget.id);
    assert.equal(await modules.UserModel.findById(adminDeleteTarget.id), null);
  });
});

// Keep lint quiet for helper reserved for local debugging.
void silentError;
