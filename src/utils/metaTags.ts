import { Product } from '../types';
import {
  CANONICAL_ORIGIN,
  STATIC_PAGE_SEO,
  buildProductMetaDescription,
  buildProductMetaTitle,
  getCanonicalProductUrl,
  toAbsoluteImageUrl,
} from './seo';
import { parseImages } from './productParsing';

export interface OpenGraphMetaPayload {
  title: string;
  description: string;
  image?: string;
  url: string;
  type?: string;
  price?: number | string;
  currency?: string;
}

/**
 * Derives clean, factual Open Graph, Twitter Card, and SEO meta payload for a product.
 */
export function getProductOpenGraphPayload(
  product: Product,
  language: 'ka' | 'en' = 'en',
  _customBaseUrl?: string,
  _exchangeRateGEL?: number
): OpenGraphMetaPayload {
  const title = buildProductMetaTitle(product, language);
  const description = buildProductMetaDescription(product, language);
  const canonicalUrl = getCanonicalProductUrl(product);
  const rawPrice = Number(product.price) || 0;

  const rawImage = product.image || parseImages(product.images)[0] || '';
  const imageUrl = toAbsoluteImageUrl(rawImage);

  return {
    title,
    description,
    ...(imageUrl ? { image: imageUrl } : {}),
    url: canonicalUrl,
    type: 'product',
    price: rawPrice > 0 ? rawPrice.toFixed(2) : undefined,
    currency: 'USD',
  };
}

/**
 * Updates DOM meta tags dynamically in browser
 */
export function updateOpenGraphMetaTags(payload: OpenGraphMetaPayload): void {
  if (typeof document === 'undefined') return;

  const setMeta = (attr: 'property' | 'name', key: string, value: string, id?: string) => {
    if (!value) return;
    let el: HTMLMetaElement | null = null;
    if (id) {
      el = document.getElementById(id) as HTMLMetaElement | null;
    }
    if (!el) {
      el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
    }
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      if (id) el.id = id;
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  };

  setMeta('property', 'og:title', payload.title, 'og-title');
  setMeta('property', 'og:description', payload.description, 'og-description');
  if (payload.image) {
    setMeta('property', 'og:image', payload.image, 'og-image');
    setMeta('property', 'og:image:secure_url', payload.image, 'og-image-secure');
    setMeta('name', 'twitter:image', payload.image, 'twitter-image');
  }
  setMeta('property', 'og:url', payload.url, 'og-url');
  setMeta('property', 'og:type', payload.type || 'website', 'og-type');

  if (payload.price) {
    setMeta('property', 'product:price:amount', String(payload.price), 'og-price-amount');
  }
  if (payload.currency) {
    setMeta('property', 'product:price:currency', payload.currency, 'og-price-currency');
  }

  setMeta('name', 'twitter:title', payload.title, 'twitter-title');
  setMeta('name', 'twitter:description', payload.description, 'twitter-description');
  setMeta('name', 'description', payload.description);
  document.title = payload.title;
}

/**
 * Resets meta tags back to clean canonical store defaults
 */
export function resetStoreMetaTags(): void {
  updateOpenGraphMetaTags({
    title: STATIC_PAGE_SEO.home.titleEn,
    description: STATIC_PAGE_SEO.home.descEn,
    image: `${CANONICAL_ORIGIN}/icon.png`,
    url: `${CANONICAL_ORIGIN}/`,
    type: 'website',
  });
}
