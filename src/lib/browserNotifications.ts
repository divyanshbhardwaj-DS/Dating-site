export type DesktopNotificationPermission = NotificationPermission | 'unsupported' | 'insecure';

const NOTIFICATION_ICON = '/logo.png';
const NOTIFICATION_BADGE = '/icons.svg';

let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function browserNotificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext;
}

export function getDesktopNotificationPermission(): DesktopNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  return Notification.permission;
}

export async function getPushServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!registrationPromise) {
    registrationPromise = navigator.serviceWorker
      .register('/push-sw.js', { scope: '/' })
      .catch(() => {
        registrationPromise = null;
        return null;
      });
  }
  return registrationPromise;
}

/**
 * Shows an on-site Chrome notification for the current browser session.
 * Uses the service worker when available (required on Android Chrome) and
 * falls back to the Notification constructor elsewhere.
 */
export async function showBrowserNotification(input: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<boolean> {
  if (!browserNotificationsSupported() || Notification.permission !== 'granted') return false;
  const url = input.url || '/';

  try {
    const registration = await getPushServiceWorkerRegistration();
    if (registration) {
      await registration.showNotification(input.title, {
        body: input.body,
        icon: NOTIFICATION_ICON,
        badge: NOTIFICATION_BADGE,
        tag: input.tag,
        data: { url },
      });
      return true;
    }
  } catch {
    // Fall through to the Notification constructor below.
  }

  try {
    const notification = new Notification(input.title, {
      body: input.body,
      icon: NOTIFICATION_ICON,
      tag: input.tag,
      data: { url },
    });
    notification.onclick = () => {
      window.focus();
      if (url && window.location.pathname + window.location.search !== url) {
        window.location.assign(url);
      }
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
