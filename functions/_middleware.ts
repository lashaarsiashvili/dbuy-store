import { injectNonProductPageSeoResponse } from './_helpers/seo';

export const onRequest: PagesFunction<{ DB?: D1Database }> = async (context) => {
  const { request, next } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;

  // 1. Dynamic robots.txt aligned to preferred www.dbuystore.com canonical domain
  if (pathname === '/robots.txt') {
    return new Response(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /favicon.ico',
        'Allow: /icon.png',
        'Allow: /apple-touch-icon.png',
        'Allow: /favicon.svg',
        'Disallow: /api/',
        'Disallow: /admin',
        'Disallow: /administrator',
        'Disallow: /checkout',
        'Disallow: /my-orders',
        'Disallow: /auth/',
        'Disallow: /portal/',
        'Disallow: /campaigns',
        '',
        'Sitemap: https://www.dbuystore.com/sitemap.xml',
      ].join('\n'),
      {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      }
    );
  }

  // 1b. Permanently redirect removed Promo Video routes back to the homepage (/)
  const lowerPath = pathname.toLowerCase();
  if (
    lowerPath === '/promo-video' ||
    lowerPath.startsWith('/promo-video/') ||
    lowerPath === '/promo' ||
    lowerPath.startsWith('/promo/')
  ) {
    return Response.redirect(new URL('/', url.origin).toString(), 301);
  }

  // 1c. Permanently redirect empty /product or /product/ to the canonical catalog page
  if (lowerPath === '/product' || lowerPath === '/product/') {
    return Response.redirect('https://www.dbuystore.com/category/all', 301);
  }

  // 2. Delegate /api/* with JSON error boundary so uncaught function crashes never emit HTML 502
  if (pathname.startsWith('/api/')) {
    try {
      return await next();
    } catch (err: any) {
      return new Response(
        JSON.stringify({
          ok: false,
          success: false,
          code: 'FUNCTION_RUNTIME_ERROR',
          error: err?.message || 'Unexpected server error in API function.',
          details: { path: pathname, runtime: 'cloudflare-pages-functions' },
        }),
        {
          status: 502,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
          },
        }
      );
    }
  }

  // 2b. Delegate /sitemap.xml, /product/*, /b/*, and static assets directly to dedicated handlers
  if (
    pathname === '/sitemap.xml' ||
    pathname.startsWith('/product/') ||
    pathname.startsWith('/b/') ||
    pathname.startsWith('/uploads/') ||
    pathname.startsWith('/assets/') ||
    /\.(?:png|jpe?g|webp|gif|svg|ico|css|js|json|woff2?|ttf|map|xml|txt|csv)$/i.test(pathname)
  ) {
    return next();
  }

  // 3. Inject canonical, clean title/description, and structured data for Home, Category, and Informational HTML pages
  const response = await next();
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  try {
    return injectNonProductPageSeoResponse(response, request.url);
  } catch (err) {
    console.warn('[Middleware SEO Notice]:', err);
    return response;
  }
};
