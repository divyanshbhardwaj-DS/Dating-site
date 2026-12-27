import { sendNotification, setVapidDetails } from 'web-push';
import { PushSubscriptionModel } from '../models/PushSubscription.js';

export interface BrowserPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
}

const allowedEndpointHosts = [
  'fcm.googleapis.com',
  'web.push.apple.com',
  'updates.push.services.mozilla.com',
];

export function isSupportedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && allowedEndpointHosts.some((host) =>
      url.hostname === host || url.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

function getVapidConfig() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || '').trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export function getPushConfig() {
  const config = getVapidConfig();
  return { enabled: Boolean(config), publicKey: config?.publicKey || null };
}

export async function savePushSubscription(userId: string, subscription: BrowserPushSubscription) {
  if (!isSupportedPushEndpoint(subscription.endpoint)) {
    throw new Error('Unsupported push service endpoint.');
  }

  await PushSubscriptionModel.findOneAndUpdate(
    { endpoint: subscription.endpoint },
    {
      $set: {
        userId,
        expirationTime: subscription.expirationTime ?? null,
        keys: subscription.keys,
      },
      $setOnInsert: { endpoint: subscription.endpoint },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await PushSubscriptionModel.deleteOne({ userId, endpoint });
}

export async function sendPushToUser(
  userId: string,
  notification: { title: string; body: string; url: string; tag: string }
) {
  const config = getVapidConfig();
  if (!config) return;

  try {
    setVapidDetails(config.subject, config.publicKey, config.privateKey);
  } catch (error: any) {
    console.error('[PUSH] Invalid VAPID configuration:', error?.message || error);
    return;
  }

  const subscriptions = await PushSubscriptionModel.find({ userId }).lean();
  await Promise.allSettled(subscriptions.map(async (stored) => {
    if (!stored.keys?.p256dh || !stored.keys.auth) {
      await PushSubscriptionModel.deleteOne({ _id: stored._id });
      return;
    }
    try {
      await sendNotification(
        {
          endpoint: stored.endpoint,
          expirationTime: stored.expirationTime ?? null,
          keys: stored.keys,
        },
        JSON.stringify(notification),
        { TTL: 300, urgency: 'high', topic: notification.tag.slice(0, 32) }
      );
    } catch (error: any) {
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await PushSubscriptionModel.deleteOne({ _id: stored._id });
      } else {
        console.error('[PUSH] Could not deliver notification:', error?.statusCode || error?.message || error);
      }
    }
  }));
}
