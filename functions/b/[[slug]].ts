/// <reference types="@cloudflare/workers-types" />

/**
 * Cloudflare Pages Function: /b/[[slug]]
 * Permanently redirects (301) legacy /b/:slug URLs to their single canonical
 * https://www.dbuystore.com/product/... URL when the product exists.
 * Returns HTTP 404 (noindex, nofollow) when missing or deleted.
 */

import {
  findProductForSeo,
  injectProductNotFoundResponse,
} from '../_helpers/seo';
import { CANONICAL_ORIGIN, getCanonicalProductUrl } from '../../src/utils/seo';

interface Env {
  DB?: any;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, params } = context;
  const url = new URL(request.url);

  let slug = '';
  if (params.slug) {
    if (Array.isArray(params.slug)) {
      slug = params.slug[0] || '';
    } else {
      slug = String(params.slug);
    }
  }

  if (!slug) {
    const segments = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
    slug = segments[1] || '';
  }

  if (!slug) {
    const fallbackRes = await context.next();
    return injectProductNotFoundResponse(fallbackRes);
  }

  try {
    const product = await findProductForSeo(env.DB, slug);
    if (!product) {
      const notFoundRes = await context.next();
      return injectProductNotFoundResponse(notFoundRes);
    }

    const canonicalUrl = getCanonicalProductUrl(product);
    const safeTarget =
      canonicalUrl && canonicalUrl.startsWith(`${CANONICAL_ORIGIN}/product/`)
        ? canonicalUrl
        : `${CANONICAL_ORIGIN}/product/${encodeURIComponent(String(product.id))}`;

    return new Response(null, {
      status: 301,
      headers: {
        Location: safeTarget,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (err) {
    console.error('[Short Slug SEO Redirect Error]:', err);
    const errRes = await context.next();
    return errRes;
  }
};
