/// <reference types="@cloudflare/workers-types" />

/**
 * Cloudflare Pages Function: /b/[[slug]]
 * Dynamically enriches index.html with canonical URLs, clean meta tags,
 * OpenGraph/Twitter tags, and Product JSON-LD for custom short slug URLs (/b/:slug).
 */

import {
  findProductForSeo,
  injectProductNotFoundResponse,
  injectProductOpenGraphResponse,
} from '../_helpers/seo';

interface Env {
  DB?: any;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env, params } = context;
  const url = new URL(request.url);

  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';

  if (contentType && !contentType.includes('text/html')) {
    return response;
  }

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
    return injectProductNotFoundResponse(response);
  }

  try {
    const product = await findProductForSeo(env.DB, slug);
    if (!product) {
      return injectProductNotFoundResponse(response);
    }

    return injectProductOpenGraphResponse(response, product, request.url);
  } catch (err) {
    console.error('[Short Slug SEO Middleware Error]:', err);
    return response;
  }
};
