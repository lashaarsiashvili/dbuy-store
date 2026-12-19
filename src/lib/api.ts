export async function smartApiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const url = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  try {
    const adminSlug = typeof window !== 'undefined'
      ? (localStorage.getItem('dbuy_admin_secret_slug') || localStorage.getItem('admin_token') || 'dashboard')
      : 'dashboard';
    const sessionToken = typeof window !== 'undefined'
      ? (localStorage.getItem('dbuy_session_token') || '')
      : '';
    const headers: Record<string, string> = {
      'X-Admin-Slug': adminSlug,
      'x-admin-key': adminSlug,
      'X-Requested-With': 'XMLHttpRequest',
      ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      ...(options.headers as Record<string, string> | undefined),
    };
    const response = await fetch(url, {
      credentials: 'include',
      ...options,
      headers,
    });
    return response;
  } catch (err) {
    console.warn(`[smartApiFetch] Fetch error for ${url}:`, err);
    throw err;
  }
}
