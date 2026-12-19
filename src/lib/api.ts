export async function smartApiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const url = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  try {
    const adminSlug = typeof window !== 'undefined'
      ? (localStorage.getItem('dbuy_admin_secret_slug') || localStorage.getItem('admin_token') || 'dashboard')
      : 'dashboard';
    let sessionToken = '';
    if (typeof window !== 'undefined') {
      sessionToken = localStorage.getItem('dbuy_session_token') || '';
      if (!sessionToken) {
        try {
          const rawAuth = localStorage.getItem('dbuy_auth_session_v1');
          if (rawAuth) {
            const parsed = JSON.parse(rawAuth);
            if (typeof parsed?.user?.sessionToken === 'string') {
              sessionToken = parsed.user.sessionToken;
            }
          }
        } catch {
          // Ignore malformed localStorage session JSON
        }
      }
    }
    const headers: Record<string, string> = {
      'X-Admin-Slug': adminSlug,
      'x-admin-key': adminSlug,
      'X-Requested-With': 'XMLHttpRequest',
      ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      ...(options.headers as Record<string, string> | undefined),
    };
    const response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
    });
    return response;
  } catch (err) {
    console.warn(`[smartApiFetch] Fetch error for ${url}:`, err);
    throw err;
  }
}
