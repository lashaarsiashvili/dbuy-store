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

  // 2. Delegate /sitemap.xml, /api/*, /product/*, /b/*, and static assets directly to dedicated handlers
  if (
    pathname === '/sitemap.xml' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/product/') ||
    pathname.startsWith('/b/') ||
    pathname.startsWith('/uploads/') ||
    pathname.startsWith('/assets/') ||
    /\.(?:png|jpe?g|webp|gif|svg|ico|css|js|json|woff2?|ttf|map|xml|txt)$/i.test(pathname)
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
