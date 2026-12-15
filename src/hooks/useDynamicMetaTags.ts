import { useEffect } from 'react';
import { Product } from '../types';
import { parseImages } from '../utils/productParsing';
import {
  buildProductMetaDescription,
  buildProductMetaTitle,
  toAbsoluteImageUrl,
} from '../utils/seo';

export interface UseDynamicMetaTagsOptions {
  product?: Product | null;
  language?: string;
}

type ProductOrOptions = Product | UseDynamicMetaTagsOptions | null | undefined;

/**
 * Reusable React custom hook to dynamically update document title and OpenGraph/Twitter meta tags
 * when mounting or viewing a product, and automatically revert them to default values upon unmount.
 */
export function useDynamicMetaTags(
  productOrOptions?: ProductOrOptions,
  extraOptions?: { language?: string }
): void {
  let product: Product | null | undefined = null;
  let language = extraOptions?.language || 'en';

  if (productOrOptions) {
    if ('title' in productOrOptions || 'id' in productOrOptions) {
      product = productOrOptions as Product;
    } else if ('product' in productOrOptions) {
      const opts = productOrOptions as UseDynamicMetaTagsOptions;
      product = opts.product;
      if (opts.language) language = opts.language;
    }
  }

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const originalTitle = document.title;

    const getMetaContent = (selector: string): string | null => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      return el ? el.getAttribute('content') : null;
    };

    const originalDescription = getMetaContent('meta[name="description"]');
    const originalOgTitle = getMetaContent('meta[property="og:title"]');
    const originalOgDescription = getMetaContent('meta[property="og:description"]');
    const originalOgImage = getMetaContent('meta[property="og:image"]');
    const originalTwitterTitle = getMetaContent('meta[name="twitter:title"]');
    const originalTwitterDescription = getMetaContent('meta[name="twitter:description"]');
    const originalTwitterImage = getMetaContent('meta[name="twitter:image"]');

    const setMetaContent = (
      selector: string,
      attributeName: 'property' | 'name',
      attributeValue: string,
      content: string | null
    ) => {
      if (content === null) return;
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attributeName, attributeValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    if (product) {
      const formattedTitle = buildProductMetaTitle(product, language);
      const formattedDescription = buildProductMetaDescription(product, language);

      if (formattedTitle) {
        document.title = formattedTitle;
        setMetaContent('meta[property="og:title"]', 'property', 'og:title', formattedTitle);
        setMetaContent('meta[name="twitter:title"]', 'name', 'twitter:title', formattedTitle);
      }

      if (formattedDescription) {
        setMetaContent('meta[name="description"]', 'name', 'description', formattedDescription);
        setMetaContent('meta[property="og:description"]', 'property', 'og:description', formattedDescription);
        setMetaContent('meta[name="twitter:description"]', 'name', 'twitter:description', formattedDescription);
      }

      // Strictly NO placeholders if product image is missing
      const rawImage = product.image || parseImages(product.images)[0];
      const imageUrl = toAbsoluteImageUrl(rawImage);
      if (imageUrl) {
        setMetaContent('meta[property="og:image"]', 'property', 'og:image', imageUrl);
        setMetaContent('meta[name="twitter:image"]', 'name', 'twitter:image', imageUrl);
      }
    }

    return () => {
      document.title = originalTitle;

      if (originalDescription !== null) {
        setMetaContent('meta[name="description"]', 'name', 'description', originalDescription);
      }
      if (originalOgTitle !== null) {
        setMetaContent('meta[property="og:title"]', 'property', 'og:title', originalOgTitle);
      }
      if (originalOgDescription !== null) {
        setMetaContent('meta[property="og:description"]', 'property', 'og:description', originalOgDescription);
      }
      if (originalOgImage !== null) {
        setMetaContent('meta[property="og:image"]', 'property', 'og:image', originalOgImage);
      }
      if (originalTwitterTitle !== null) {
        setMetaContent('meta[name="twitter:title"]', 'name', 'twitter:title', originalTwitterTitle);
      }
      if (originalTwitterDescription !== null) {
        setMetaContent('meta[name="twitter:description"]', 'name', 'twitter:description', originalTwitterDescription);
      }
      if (originalTwitterImage !== null) {
        setMetaContent('meta[name="twitter:image"]', 'name', 'twitter:image', originalTwitterImage);
      }
    };
  }, [product, language]);
}

export { ProductSEO } from '../components/ProductSEO';
export type { ProductSEOData } from '../components/ProductSEO';

export default useDynamicMetaTags;
