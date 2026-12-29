/**
 * Google Play Billing bridge for the Capacitor Android app.
 *
 * Uses capacitor-plugin-cdv-purchase (Google Play Billing Library under the
 * hood). Only loaded dynamically on the native Android platform, so the web
 * build never touches it and the website UPI flow stays intact.
 *
 * Security: the client never grants coins itself. Every approved transaction
 * is sent to the backend (`/api/billing/google/verify`), which verifies the
 * purchase token with the Google Play Developer API and credits idempotently.
 * The local transaction is only finished after the backend confirms.
 */
import type { BillingConfig } from '../api/client';
import { ApiClient } from '../api/client';

type ApprovedListener = (transaction: any) => void | Promise<void>;

interface PlayRuntime {
  store: any;
  ProductType: any;
  Platform: any;
  unsubscribe: () => void;
}

let runtime: PlayRuntime | null = null;
let initPromise: Promise<void> | null = null;
let registeredSignature = '';
let activeConfig: BillingConfig | null = null;

const listeners = new Set<ApprovedListener>();
const errorListeners = new Set<(message: string) => void>();
const productListeners = new Set<() => void>();

export interface PlayPriceMap {
  [productId: string]: {
    price: string;
    title?: string;
  };
}

export function getPlayPrices(): PlayPriceMap {
  const result: PlayPriceMap = {};
  const store = runtime?.store;
  if (!store || !activeConfig) return result;
  for (const item of activeConfig.products) {
    try {
      const product = store.get(item.product_id);
      const pricing = product?.pricing;
      if (pricing?.price && typeof pricing.price === 'string') {
        result[item.product_id] = { price: pricing.price, title: product?.title };
      }
    } catch {
      // product not loaded yet
    }
  }
  return result;
}

export function isPlayBillingInitialized(): boolean {
  return Boolean(runtime);
}

function emitError(message: string): void {
  for (const listener of errorListeners) listener(message);
}

/**
 * Initialise the native store and register the backend's mapped products.
 * Safe to call repeatedly (e.g. when the Wallet screen remounts).
 */
export async function initPlayBilling(
  config: BillingConfig,
  options: { force?: boolean } = {}
): Promise<void> {
  if (initPromise && !options.force) return initPromise;
  activeConfig = config;
  initPromise = (async () => {
    const mod: any = await import('capacitor-plugin-cdv-purchase');
    const store = mod.store;
    const ProductType = mod.ProductType;
    const Platform = mod.Platform;

    const signature = config.products
      .map((item) => `${item.product_id}:${item.product_type}`)
      .sort()
      .join('|');

    if (runtime && registeredSignature !== signature && options.force) {
      // Re-registering different products is not supported by the plugin;
      // products are fixed for the lifetime of the app session.
      return;
    }

    if (!runtime) {
      const approvedHandler = async (transaction: any) => {
        for (const listener of listeners) {
          try {
            await listener(transaction);
          } catch (err: any) {
            emitError(err?.message || 'Purchase verification failed.');
          }
        }
      };
      store.when().approved(approvedHandler);
      try {
        store.when().productUpdated(() => {
          for (const listener of productListeners) listener();
        });
      } catch {
        // productUpdated is optional
      }
      try {
        store.error((error: any) => {
          if (error?.message) emitError(String(error.message));
        });
      } catch {
        // store-level error logging is optional
      }
      runtime = {
        store,
        ProductType,
        Platform,
        unsubscribe: () => {},
      };
    }

    if (registeredSignature !== signature) {
      const typeMap: Record<string, any> = {
        inapp: ProductType.CONSUMABLE,
        subs: ProductType.PAID_SUBSCRIPTION,
      };
      store.register(
        config.products.map((item) => ({
          id: item.product_id,
          type: typeMap[item.product_type] || ProductType.CONSUMABLE,
          platform: Platform.GOOGLE_PLAY,
        }))
      );
      registeredSignature = signature;
    }

    const errors: any[] = (await store.initialize([Platform.GOOGLE_PLAY])) || [];
    if (Array.isArray(errors) && errors.length > 0) {
      const first = errors[0];
      emitError(first?.message || 'Google Play Billing is not available on this device.');
    }
    try {
      if (typeof store.update === 'function') await store.update();
    } catch {
      // Product refresh failures are surfaced through error listeners.
    }
    for (const listener of productListeners) listener();
  })();

  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

/** Register a listener for approved transactions (verified with the backend). */
export function onPlayTransactionApproved(listener: ApprovedListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function onPlayBillingError(listener: (message: string) => void): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

export function onPlayProductsUpdated(listener: () => void): () => void {
  productListeners.add(listener);
  return () => productListeners.delete(listener);
}

/**
 * Start a Google Play purchase flow for a mapped product.
 * Resolves once the native order sheet is opened; the final result arrives
 * through the approved transaction listener.
 */
export async function purchasePlayProduct(productId: string): Promise<void> {
  const store = runtime?.store;
  if (!store) {
    throw new Error('Google Play Billing is not ready yet. Please try again in a moment.');
  }
  const product = store.get(productId);
  if (!product) {
    throw new Error('This product is not available in Google Play right now.');
  }
  const offer = product.getOffer?.();
  if (!offer) {
    throw new Error('This product has no available Google Play offer.');
  }
  const error = await offer.order();
  if (error) {
    const code = String(error.code || '');
    if (code === 'PaymentCancelled' || /cancel/i.test(String(error.message || ''))) {
      throw new Error('Purchase cancelled.');
    }
    throw new Error(error.message || 'Google Play could not start this purchase.');
  }
}

/** Ask Google Play to restore previously purchased products. */
export async function restorePlayPurchases(): Promise<void> {
  const store = runtime?.store;
  if (store && typeof store.restorePurchases === 'function') {
    await store.restorePurchases();
  }
  // Always also ask the backend to re-sync known purchases (covers renewals
  // and purchases made on another device).
  await ApiClient.restoreGooglePlayPurchases();
}
