import React, { useEffect } from 'react';
import { CANONICAL_ORIGIN, buildProductJsonLd, stripHtmlAndCollapse, truncateMetaText } from '../utils/seo';

export interface ProductSEOData {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  price: number;
  currency?: string;
  inStock: boolean;
  brand?: string;
  customSlug?: string;
  reviewsCount?: number;
  rating?: number;
}

export const useDynamicMetaTags = (product: ProductSEOData | null) => {
  useEffect(() => {
    if (!product || typeof document === 'undefined') return;

    const originalTitle = document.title;

    const getMetaContent = (selector: string) =>
      document.querySelector(selector)?.getAttribute('content') || null;

    const originalMetaTags = {
      'description': getMetaContent('meta[name="description"]'),
      'og:title': getMetaContent('meta[property="og:title"]'),
      'og:description': getMetaContent('meta[property="og:description"]'),
      'og:image': getMetaContent('meta[property="og:image"]'),
      'twitter:title': getMetaContent('meta[name="twitter:title"]'),
      'twitter:description': getMetaContent('meta[name="twitter:description"]'),
      'twitter:image': getMetaContent('meta[name="twitter:image"]'),
    };

    const updateMetaTag = (attr: 'property' | 'name', attrVal: string, content: string) => {
      const selector = `meta[${attr}="${attrVal}"]`;
      let element = document.querySelector(selector);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attr, attrVal);
        document.head.appendChild(element);
      }
      element.setAttribute('content', content);
    };

    const cleanTitle = `${stripHtmlAndCollapse(product.title)} | DBUY Store`;
    const cleanDesc = truncateMetaText(product.description || product.title, 158);

    document.title = cleanTitle;
    updateMetaTag('name', 'description', cleanDesc);
    updateMetaTag('property', 'og:title', cleanTitle);
    updateMetaTag('property', 'og:description', cleanDesc);
    updateMetaTag('name', 'twitter:title', cleanTitle);
    updateMetaTag('name', 'twitter:description', cleanDesc);
    if (product.imageUrl) {
      updateMetaTag('property', 'og:image', product.imageUrl);
      updateMetaTag('name', 'twitter:image', product.imageUrl);
    }

    return () => {
      document.title = originalTitle;
      Object.entries(originalMetaTags).forEach(([key, val]) => {
        if (val !== null) {
          const selector = key.startsWith('og:')
            ? `meta[property="${key}"]`
            : `meta[name="${key}"]`;
          const el = document.querySelector(selector);
          if (el) el.setAttribute('content', val);
        }
      });
    };
  }, [product]);
};

export const ProductSEO: React.FC<{ product: ProductSEOData | null }> = ({ product }) => {
  useDynamicMetaTags(product);

  if (!product) return null;

  const schemaData = buildProductJsonLd({
    id: product.id,
    title: product.title,
    description: product.description,
    image: product.imageUrl || '',
    images: product.imageUrl ? [product.imageUrl] : [],
    price: product.price,
    stock: product.inStock ? 1 : 0,
    brand: product.brand,
    customSlug: product.customSlug,
    reviewsCount: product.reviewsCount ?? 0,
    rating: product.rating ?? 0,
  });

  if (!schemaData.url) {
    schemaData.url = `${CANONICAL_ORIGIN}/product/${encodeURIComponent(product.id)}`;
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
    />
  );
};
