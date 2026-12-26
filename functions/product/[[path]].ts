/// <reference types="@cloudflare/workers-types" />

/**
 * Cloudflare Pages Function: /product/[[path]]
 * Intercepts product detail requests and dynamically injects product-specific
 * canonical URLs, clean meta tags, OpenGraph/Twitter tags, and Product JSON-LD.
 */

import {
  findProductForSeo,
  injectProductNotFoundResponse,
  injectProductOpenGraphResponse,
} from '../_helpers/seo';
import { CANONICAL_ORIGIN } from '../../src/utils/seo';

interface Env {
  DB?: any;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, params } = context;
  const url = new URL(request.url);

  let productId = '';
  if (params.path) {
    if (Array.isArray(params.path)) {
      productId = params.path[0] || '';
    } else {
      productId = String(params.path).split('/')[0] || '';
    }
  }

  if (!productId) {
    const segments = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
    productId = segments[1] || '';
  }

  if (!productId || !productId.trim()) {
    return new Response(null, {
      status: 301,
      headers: {
        Location: `${CANONICAL_ORIGIN}/category/all`,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';

  if (contentType && !contentType.includes('text/html')) {
    return response;
  }

  try {
    const product = await findProductForSeo(env.DB, productId);
    if (!product) {
      return injectProductNotFoundResponse(response);
    }

    return injectProductOpenGraphResponse(response, product, request.url);
  } catch (err) {
    console.error('[Product SEO Middleware Error]:', err);
    return response;
  }
};
