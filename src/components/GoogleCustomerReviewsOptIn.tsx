import React, { useEffect } from 'react';
import { Order, Product } from '../types';
import { resolveCountryCode, summarizeCartDeliveryRange } from '../utils/deliveryEstimate';

export interface GoogleSurveyOptInProduct {
  gtin: string;
}

export interface GoogleSurveyOptInConfig {
  merchant_id: number;
  order_id: string;
  email: string;
  delivery_country: string;
  estimated_delivery_date: string;
  products?: GoogleSurveyOptInProduct[];
}

declare global {
  interface Window {
    gapi?: any;
    renderOptIn?: () => void;
  }
}

const GOOGLE_REVIEWS_MERCHANT_ID = 5943788757;
const GOOGLE_PLATFORM_SCRIPT_SRC = 'https://apis.google.com/js/platform.js?onload=renderOptIn';
const GTIN_PATTERN = /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/;

function formatEstimatedDeliveryDate(daysToAdd: number, baseDate?: string): string {
  const parsedBase = baseDate ? new Date(baseDate) : new Date();
  const cur = Number.isNaN(parsedBase.getTime()) ? new Date() : new Date(parsedBase.getTime());
  const targetBusinessDays = Math.max(1, Math.round(daysToAdd));

  let added = 0;
  while (added < targetBusinessDays) {
    cur.setDate(cur.getDate() + 1);
    const dayOfWeek = cur.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      added++;
    }
  }

  const year = cur.getFullYear();
  const month = String(cur.getMonth() + 1).padStart(2, '0');
  const day = String(cur.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function extractValidGtins(
  order: Order,
  products?: Product[]
): GoogleSurveyOptInProduct[] {
  const seen = new Set<string>();
  const result: GoogleSurveyOptInProduct[] = [];
  const productById = new Map<string, Product>();

  if (Array.isArray(products)) {
    for (const p of products) {
      if (p?.id) {
        productById.set(String(p.id), p);
      }
    }
  }

  const items = Array.isArray(order.items) ? order.items : [];
  for (const item of items) {
    const matchedProduct = item?.productId ? productById.get(String(item.productId)) : undefined;
    const rawCandidate =
      (item as any)?.gtin ??
      (matchedProduct as any)?.gtin ??
      (matchedProduct as any)?.metadata?.gtin;

    if (typeof rawCandidate !== 'string' && typeof rawCandidate !== 'number') {
      continue;
    }

    const cleaned = String(rawCandidate).replace(/[\s-]+/g, '').trim();
    if (!GTIN_PATTERN.test(cleaned) || seen.has(cleaned)) {
      continue;
    }

    seen.add(cleaned);
    result.push({ gtin: cleaned });
  }

  return result;
}

export interface GoogleCustomerReviewsOptInProps {
  order: Order | null | undefined;
  products?: Product[];
  estimatedDeliveryDays?: number;
}

export const GoogleCustomerReviewsOptIn: React.FC<GoogleCustomerReviewsOptInProps> = ({
  order,
  products,
  estimatedDeliveryDays,
}) => {
  useEffect(() => {
    const orderId = typeof order?.id === 'string' ? order.id.trim() : '';
    const email = typeof order?.email === 'string' ? order.email.trim() : '';

    if (!order || !orderId || !email) {
      return;
    }

    const deliveryCountry = resolveCountryCode(order.country);

    let resolvedDays =
      typeof estimatedDeliveryDays === 'number' && Number.isFinite(estimatedDeliveryDays) && estimatedDeliveryDays > 0
        ? estimatedDeliveryDays
        : 0;

    if (resolvedDays <= 0 && Array.isArray(products) && Array.isArray(order.items)) {
      const matchedProducts = order.items
        .map((it) => products.find((p) => String(p.id) === String(it.productId)))
        .filter((p): p is Product => Boolean(p));

      if (matchedProducts.length > 0) {
        resolvedDays = summarizeCartDeliveryRange(matchedProducts, order.country || deliveryCountry).maxDays;
      }
    }

    if (resolvedDays <= 0) {
      resolvedDays = 7;
    }

    const estimatedDeliveryDate = formatEstimatedDeliveryDate(resolvedDays, order.date);
    const validGtins = extractValidGtins(order, products);

    const payload: GoogleSurveyOptInConfig = {
      merchant_id: GOOGLE_REVIEWS_MERCHANT_ID,
      order_id: orderId,
      email,
      delivery_country: deliveryCountry,
      estimated_delivery_date: estimatedDeliveryDate,
      ...(validGtins.length > 0 ? { products: validGtins } : {}),
    };

    let isActive = true;

    const renderOptInFn = () => {
      if (!isActive || !window.gapi || typeof window.gapi.load !== 'function') {
        return;
      }
      window.gapi.load('surveyoptin', () => {
        if (!isActive || !window.gapi?.surveyoptin || typeof window.gapi.surveyoptin.render !== 'function') {
          return;
        }
        window.gapi.surveyoptin.render(payload);
      });
    };

    window.renderOptIn = renderOptInFn;

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${GOOGLE_PLATFORM_SCRIPT_SRC}"]`
    );

    const handleExistingLoad = () => {
      window.renderOptIn?.();
    };

    if (existingScript) {
      if (window.gapi && typeof window.gapi.load === 'function') {
        window.renderOptIn();
      } else {
        existingScript.addEventListener('load', handleExistingLoad, { once: true });
      }
    } else {
      const script = document.createElement('script');
      script.src = GOOGLE_PLATFORM_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }

    return () => {
      isActive = false;
      if (existingScript) {
        existingScript.removeEventListener('load', handleExistingLoad);
      }
      if (window.renderOptIn === renderOptInFn) {
        delete window.renderOptIn;
      }
    };
  }, [order, products, estimatedDeliveryDays]);

  return null;
};

export default GoogleCustomerReviewsOptIn;
