import { createSign } from 'node:crypto';

export interface GoogleOneTimePurchase {
  kind?: string;
  purchaseState?: number;
  orderId?: string;
  purchaseTime?: string;
  acknowledgementState?: number;
  consumptionState?: number;
}

export interface GoogleSubscriptionV2 {
  kind?: string;
  subscriptionState?: string;
  latestOrderId?: string;
  acknowledgementState?: string;
  lineItems?: Array<{
    productId?: string;
    expiryTime?: string;
    autoRenewingPlan?: { autoRenewEnabled?: boolean };
    offerDetails?: Record<string, unknown>;
  }>;
  linkedPurchaseToken?: string;
  startTime?: string;
}

/** Subset of Android Publisher API used by the backend (easy to stub in tests). */
export interface GooglePlayApi {
  fetchOneTimePurchase(productId: string, purchaseToken: string): Promise<GoogleOneTimePurchase | null>;
  fetchSubscription(purchaseToken: string): Promise<GoogleSubscriptionV2 | null>;
  acknowledgeOneTime(productId: string, purchaseToken: string): Promise<void>;
  consumeOneTime(productId: string, purchaseToken: string): Promise<void>;
  acknowledgeSubscription(productId: string, purchaseToken: string): Promise<void>;
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

interface GooglePlayConfig {
  packageName: string;
  serviceAccount: ServiceAccount | null;
  configured: boolean;
}

function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  let jsonText = value;
  if (!value.startsWith('{')) {
    try {
      jsonText = Buffer.from(value, 'base64').toString('utf8');
    } catch {
      return null;
    }
  }
  try {
    const parsed = JSON.parse(jsonText);
    if (typeof parsed?.client_email !== 'string' || typeof parsed?.private_key !== 'string') {
      return null;
    }
    return {
      client_email: parsed.client_email,
      private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
    };
  } catch {
    return null;
  }
}

export function getGooglePlayConfig(): GooglePlayConfig {
  const packageName = String(process.env.GOOGLE_PLAY_PACKAGE_NAME || '').trim();
  const serviceAccount = parseServiceAccount(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  return {
    packageName,
    serviceAccount,
    configured: Boolean(packageName && serviceAccount),
  };
}

export function getGooglePlayPackageName(): string {
  return String(process.env.GOOGLE_PLAY_PACKAGE_NAME || '').trim();
}

export function isGooglePlayConfigured(): boolean {
  return getGooglePlayConfig().configured;
}

let cachedToken: { accessToken: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  const config = getGooglePlayConfig();
  if (!config.configured || !config.serviceAccount) {
    throw new Error('Google Play billing is not configured.');
  }
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.accessToken;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: config.serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(config.serviceAccount.private_key, 'base64url');
  const assertion = `${unsigned}.${signature}`;

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.access_token !== 'string') {
    throw new Error(`Google OAuth token request failed (${response.status}).`);
  }
  const expiresIn = Number(data.expires_in || 3600);
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
  };
  return cachedToken.accessToken;
}

async function googleRequest<T = any>(
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
  options: { allowNotFound?: boolean } = {}
): Promise<T | null> {
  const token = await getAccessToken();
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
    getGooglePlayPackageName()
  )}${path}`;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 404 && options.allowNotFound) return null;
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message =
      data?.error?.message || data?.message || `Google Play API request failed (${response.status}).`;
    const error: any = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data as T;
}

export function createRealGooglePlayApi(): GooglePlayApi {
  return {
    async fetchOneTimePurchase(productId, purchaseToken) {
      return googleRequest<GoogleOneTimePurchase>(
        'GET',
        `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`,
        undefined,
        { allowNotFound: true }
      );
    },
    async fetchSubscription(purchaseToken) {
      return googleRequest<GoogleSubscriptionV2>(
        'GET',
        `/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
        undefined,
        { allowNotFound: true }
      );
    },
    async acknowledgeOneTime(productId, purchaseToken) {
      await googleRequest(
        'POST',
        `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}/acknowledge`,
        {}
      );
    },
    async consumeOneTime(productId, purchaseToken) {
      await googleRequest(
        'POST',
        `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}/consume`,
        {}
      );
    },
    async acknowledgeSubscription(productId, purchaseToken) {
      await googleRequest(
        'POST',
        `/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
        {}
      );
    },
  };
}

let testApiOverride: GooglePlayApi | null = null;

/** Test-only hook. Refuses to run unless NODE_ENV === 'test'. */
export function setGooglePlayApiForTests(api: GooglePlayApi | null): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Google Play test API override is only available in test mode.');
  }
  testApiOverride = api;
  if (api) {
    // Simulate a configured Play integration unless the test sets its own env.
    if (!process.env.GOOGLE_PLAY_PACKAGE_NAME) {
      process.env.GOOGLE_PLAY_PACKAGE_NAME = 'com.mingloo.app';
    }
  }
}

export function getGooglePlayApi(): GooglePlayApi | null {
  if (testApiOverride) return testApiOverride;
  if (!isGooglePlayConfigured()) return null;
  return createRealGooglePlayApi();
}
