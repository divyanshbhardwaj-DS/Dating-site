/**
 * Runtime platform helpers for the Capacitor Android wrapper.
 * On the web these all return false / null, so website behavior is unchanged.
 */
export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  // Fallback for Capacitor's injected global when the JS bridge loads late.
  return /^https?:\/\/(localhost|android_asset)$/i.test(window.location.origin) && Boolean(cap);
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  if (typeof window === 'undefined') return 'web';
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.getPlatform === 'function') {
    try {
      const platform = String(cap.getPlatform());
      if (platform === 'android' || platform === 'ios') return platform;
    } catch {
      // ignore
    }
  }
  return 'web';
}

export function isNativeAndroidPlatform(): boolean {
  return getNativePlatform() === 'android';
}

/** True inside the Play-distributed Android app (where Google Play Billing is required). */
export function isPlayBillingApp(): boolean {
  return isNativeAndroidPlatform();
}
