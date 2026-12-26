import type { Product } from '../types';
import { smartApiFetch } from '../lib/api';
import { getCanonicalProductUrl, resolveProductBrand, stripHtmlAndCollapse } from './seo';
import { resolveCanonicalUsdPrice, resolvePublicImageLink } from './productFeedCsv';

export type MerchantSyncStatus = 'idle' | 'synced' | 'error';

export interface MerchantSyncEntry {
  productId: string;
  merchant_sync_status: MerchantSyncStatus;
  merchant_last_synced_at: string | null;
  merchant_last_error: string | null;
  offer_id?: string;
  amount_micros?: string;
  currency_code?: 'USD';
}

export interface MerchantStatusResponse {
  ok: boolean;
  configured: boolean;
  authMode?: 'service_account' | 'oauth2_refresh' | 'none';
  missingEnvVars?: string[];
  states: Record<string, MerchantSyncEntry>;
  error?: string;
}

export interface MerchantPushResponse {
  success: boolean;
  status: number;
  productId: string;
  offerId?: string;
  code?: string;
  error?: string;
  details?: any;
  merchantProductName?: string;
  merchant_sync_status: MerchantSyncStatus;
  merchant_last_synced_at: string | null;
  merchant_last_error: string | null;
  syncedPayloadSummary?: {
    offerId: string;
    contentLanguage: 'en';
    feedLabel: 'US';
    availability: 'in_stock' | 'out_of_stock';
    brand: string;
    price: {
      amountMicros: string;
      currencyCode: 'USD';
    };
  };
}

const LOCAL_MERCHANT_SYNC_KEY = 'dbuy_merchant_sync_state';

export function loadLocalMerchantSyncMap(): Record<string, MerchantSyncEntry> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_MERCHANT_SYNC_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, MerchantSyncEntry>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

export function saveLocalMerchantSyncMap(map: Record<string, MerchantSyncEntry>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_MERCHANT_SYNC_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function resolveMerchantEntry(
  product: Partial<Product>,
  syncMap: Record<string, MerchantSyncEntry>
): MerchantSyncEntry {
  const id = String(product?.id || '').trim();
  const mapped = id ? syncMap[id] : undefined;
  if (mapped) {
    return {
      productId: id,
      merchant_sync_status:
        mapped.merchant_sync_status === 'synced' || mapped.merchant_sync_status === 'error'
          ? mapped.merchant_sync_status
          : 'idle',
      merchant_last_synced_at: mapped.merchant_last_synced_at ?? null,
      merchant_last_error: mapped.merchant_last_error ?? null,
      offer_id: mapped.offer_id,
      amount_micros: mapped.amount_micros,
      currency_code: mapped.currency_code,
    };
  }
  return {
    productId: id,
    merchant_sync_status:
      product?.merchant_sync_status === 'synced' || product?.merchant_sync_status === 'error'
        ? product.merchant_sync_status
        : 'idle',
    merchant_last_synced_at: product?.merchant_last_synced_at ?? null,
    merchant_last_error: product?.merchant_last_error ?? null,
  };
}

export async function fetchMerchantSyncStatus(
  headers: Record<string, string>
): Promise<MerchantStatusResponse> {
  try {
    const res = await smartApiFetch('/api/admin/merchant/status', {
      method: 'GET',
      headers,
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        configured: false,
        states: {},
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      configured: Boolean(data.configured),
      authMode: data.authMode,
      missingEnvVars: Array.isArray(data.missingEnvVars) ? data.missingEnvVars : [],
      states: data.states && typeof data.states === 'object' ? data.states : {},
    };
  } catch (err: any) {
    return {
      ok: false,
      configured: false,
      states: {},
      error: err?.message || 'Unable to load Google Merchant sync status.',
    };
  }
}

export async function pushProductToMerchant(
  product: Product,
  headers: Record<string, string>
): Promise<MerchantPushResponse> {
  const title = stripHtmlAndCollapse(product.title_en || product.title || product.name || '').slice(0, 150);
  const description = stripHtmlAndCollapse(
    product.description_en || product.description || product.descriptionKa || product.description_ka || title
  );
  const link = getCanonicalProductUrl(product);
  const image_link = resolvePublicImageLink(product);
  const brand = stripHtmlAndCollapse(resolveProductBrand(product)) || 'DBUY Store';

  const canonicalUsdPrice = resolveCanonicalUsdPrice(product);
  const pricePayloadValue = canonicalUsdPrice ?? Number(product.price);

  try {
    const res = await smartApiFetch('/api/admin/merchant/push', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        productId: product.id,
        currencyCode: 'USD',
        product: {
          id: product.id,
          title,
          description,
          link,
          image_link,
          image: product.image,
          images: product.images,
          stock: product.stock,
          brand,
          price: pricePayloadValue,
          priceUsd: pricePayloadValue,
          currencyCode: 'USD',
          customSlug: product.customSlug,
          specs: product.specs,
          metadata: product.metadata,
        },
      }),
    });

    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!data) {
      const errorMsg = `Unexpected non-JSON response from /api/admin/merchant/push (HTTP ${res.status}).`;
      return {
        success: false,
        status: res.status || 502,
        productId: product.id,
        code: 'INVALID_RESPONSE',
        error: errorMsg,
        merchant_sync_status: 'error',
        merchant_last_synced_at: null,
        merchant_last_error: errorMsg,
      };
    }

    return {
      success: Boolean(res.ok && data.success),
      status: res.status,
      productId: String(data.productId || product.id),
      offerId: data.offerId,
      code: data.code,
      error: data.error,
      details: data.details,
      merchantProductName: data.merchantProductName,
      merchant_sync_status:
        data.merchant_sync_status === 'synced' || data.merchant_sync_status === 'error'
          ? data.merchant_sync_status
          : res.ok && data.success
            ? 'synced'
            : 'error',
      merchant_last_synced_at: data.merchant_last_synced_at ?? null,
      merchant_last_error: data.merchant_last_error ?? (res.ok && data.success ? null : data.error || null),
      syncedPayloadSummary: data.syncedPayloadSummary,
    };
  } catch (err: any) {
    const errorMsg = err?.message || 'Network error calling /api/admin/merchant/push.';
    return {
      success: false,
      status: 0,
      productId: product.id,
      code: 'NETWORK_ERROR',
      error: errorMsg,
      merchant_sync_status: 'error',
      merchant_last_synced_at: null,
      merchant_last_error: errorMsg,
    };
  }
}

export function formatMerchantSyncedTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
