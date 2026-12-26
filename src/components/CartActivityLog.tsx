import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShoppingCart,
  RefreshCw,
  Loader2,
  UserCheck,
  User as UserIcon,
  ExternalLink,
  Box,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Mail,
  Smartphone,
  Monitor,
  FlaskConical,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  formatShortGuestLabel,
  formatTbilisiDateTime,
  getCountryFlagFromCode,
  getCountryNameFromCode,
  readClientSessionToken,
  sanitizeCartProductImage,
  sendDiagnosticCartEvent,
  type TestCartEventResult,
} from '../utils/cartActivity';
import { getCanonicalProductPath } from '../utils/seo';

export type CartActivityRange = 'today' | '7d' | '30d' | 'all';
export type CartActivityFilter = 'all' | 'google' | 'guest' | 'removed';

export interface CartActivityEvent {
  id: string;
  event_type: 'add_to_cart' | 'remove_from_cart';
  actor_type: 'google' | 'guest';
  user_id: string | null;
  user_email: string | null;
  anon_id: string;
  country: string;
  city: string | null;
  device: 'mobile' | 'desktop';
  product_id: string;
  product_title: string;
  product_image: string | null;
  quantity: number;
  price_usd: number;
  created_at: string;
  removed_later?: boolean;
}

export interface CartActivitySummary {
  totalAddEvents: number;
  uniquePeopleCount: number;
  googleUsersCount: number;
  guestUsersCount: number;
  removedCount: number;
}

interface CartActivityLogProps {
  /** Incremented by parent Sync Now button to trigger an immediate reload */
  refreshSignal?: number;
  /** Callback invoked when the table's Refresh / Sync Now button is clicked (reloads parent KPI cards too) */
  onSyncAll?: () => void;
  /** Notifies parent when fresh summary arrives for cross-widget sync */
  onSummaryLoaded?: (summary: CartActivitySummary, range: CartActivityRange) => void;
}

const RANGE_OPTIONS: Array<{ id: CartActivityRange; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: 'all', label: 'All' },
];

const FILTER_OPTIONS: Array<{ id: CartActivityFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'google', label: 'Google Users' },
  { id: 'guest', label: 'Guests' },
  { id: 'removed', label: 'Removed Later' },
];

const SAFE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ProductThumb: React.FC<{ src?: string | null; alt: string }> = ({ src, alt }) => {
  const safeSrc = sanitizeCartProductImage(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return (
      <div className="w-10 h-10 rounded-lg bg-[#1a2234] border border-slate-700/60 flex items-center justify-center text-slate-400 shrink-0">
        <Box className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-lg object-cover border border-slate-700/60 bg-[#1a2234] shrink-0"
    />
  );
};

export const CartActivityLog: React.FC<CartActivityLogProps> = ({
  refreshSignal = 0,
  onSyncAll,
  onSummaryLoaded,
}) => {
  const storeContext = useStore();
  const storeProducts = storeContext?.products || [];
  const adminSecretSlug = storeContext?.adminSecretSlug || '';
  const storeUser = storeContext?.user;

  const [range, setRange] = useState<CartActivityRange>(() => {
    try {
      const saved = localStorage.getItem('dbuy_cart_log_range') as CartActivityRange | null;
      if (saved && ['today', '7d', '30d', 'all'].includes(saved)) return saved;
    } catch {}
    return '7d';
  });

  const [filter, setFilter] = useState<CartActivityFilter>('all');
  const [events, setEvents] = useState<CartActivityEvent[]>([]);
  const [summary, setSummary] = useState<CartActivitySummary>({
    totalAddEvents: 0,
    uniquePeopleCount: 0,
    googleUsersCount: 0,
    guestUsersCount: 0,
    removedCount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<TestCartEventResult | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('dbuy_cart_log_range', range);
    } catch {}
  }, [range]);

  const productLookup = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of storeProducts as any[]) {
      const id = String(p?.id || '').trim().toLowerCase();
      if (id && !map.has(id)) map.set(id, p);
    }
    return map;
  }, [storeProducts]);

  const fetchCartActivity = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      setIsRefreshing(true);
      try {
        const slugToSend =
          adminSecretSlug ||
          (typeof localStorage !== 'undefined'
            ? localStorage.getItem('dbuy_admin_secret_slug') || ''
            : '');
        const activeToken = readClientSessionToken(storeUser?.sessionToken);

        const headers: Record<string, string> = {
          'Cache-Control': 'no-store',
        };
        if (slugToSend) headers['X-Admin-Slug'] = slugToSend;
        if (activeToken) headers['Authorization'] = `Bearer ${activeToken}`;

        const res = await fetch(
          `/api/admin/analytics/cart-activity?range=${encodeURIComponent(range)}&filter=${encodeURIComponent(filter)}&_t=${Date.now()}`,
          {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
            headers,
          }
        );

        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          throw new Error(errBody?.error || `HTTP ${res.status}`);
        }

        const data = await res.json();
        if (!data?.success) {
          throw new Error(data?.error || 'Failed to load cart activity');
        }

        const nextSummary: CartActivitySummary = {
          totalAddEvents: Number(data.summary?.totalAddEvents) || 0,
          uniquePeopleCount: Number(data.summary?.uniquePeopleCount) || 0,
          googleUsersCount: Number(data.summary?.googleUsersCount) || 0,
          guestUsersCount: Number(data.summary?.guestUsersCount) || 0,
          removedCount: Number(data.summary?.removedCount) || 0,
        };

        setSummary(nextSummary);
        setEvents(Array.isArray(data.events) ? data.events : []);
        setError(null);
        onSummaryLoaded?.(nextSummary, range);
      } catch (err: any) {
        setError(err?.message || 'Unable to load cart activity');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [range, filter, adminSecretSlug, storeUser?.sessionToken, onSummaryLoaded]
  );

  useEffect(() => {
    fetchCartActivity(false);
  }, [fetchCartActivity, refreshSignal]);

  useEffect(() => {
    const handleLiveCartUpdate = () => {
      fetchCartActivity(true);
    };
    window.addEventListener('dbuy-cart-activity-updated', handleLiveCartUpdate);
    return () => window.removeEventListener('dbuy-cart-activity-updated', handleLiveCartUpdate);
  }, [fetchCartActivity]);

  const handleRefreshClick = () => {
    if (onSyncAll) {
      onSyncAll();
    }
    fetchCartActivity(false);
  };

  const handleSendTestEvent = async () => {
    setIsSendingTest(true);
    try {
      const sample = (storeProducts as any[])[0];
      const sampleImage =
        sample?.image ||
        (Array.isArray(sample?.images) && sample.images[0]
          ? typeof sample.images[0] === 'string'
            ? sample.images[0]
            : sample.images[0]?.url
          : '');
      const result = await sendDiagnosticCartEvent({
        product_id: sample?.id ? String(sample.id) : 'test-d1-check',
        product_title: sample?.title || sample?.name || 'Test Cart Event (D1 Check)',
        product_image: sampleImage,
        price_usd: Number(sample?.price) > 0 ? Number(sample.price) : 9.99,
        user_id: storeUser?.isLoggedIn ? storeUser.id || storeUser.userId || storeUser.googleId || null : null,
        user_email: storeUser?.isLoggedIn ? storeUser.email || null : null,
        session_token: storeUser?.isLoggedIn ? storeUser.sessionToken || null : null,
      });
      setTestResult(result);
      if (result.ok) {
        await fetchCartActivity(true);
        onSyncAll?.();
      }
    } catch (err: any) {
      setTestResult({
        httpStatus: 0,
        ok: false,
        responseJson: { ok: false, error: err?.message || 'Network error' },
        rawText: err?.message || 'Network error',
      });
    } finally {
      setIsSendingTest(false);
    }
  };

  const resolveProductLink = (ev: CartActivityEvent): { href: string; image: string | null } => {
    const catalogItem = productLookup.get(String(ev.product_id || '').trim().toLowerCase());
    const href = catalogItem
      ? getCanonicalProductPath(catalogItem)
      : `/product/${encodeURIComponent(ev.product_id)}`;
    const fallbackImg =
      ev.product_image ||
      catalogItem?.image ||
      (Array.isArray(catalogItem?.images) && catalogItem.images[0]
        ? typeof catalogItem.images[0] === 'string'
          ? catalogItem.images[0]
          : catalogItem.images[0]?.url
        : null);
    return { href, image: fallbackImg };
  };

  const renderSafeMailto = (email: string) => {
    const clean = email.trim().toLowerCase();
    if (!SAFE_EMAIL_RE.test(clean)) {
      return <span className="text-slate-200 text-xs font-medium">{email}</span>;
    }
    return (
      <a
        href={`mailto:${encodeURIComponent(clean)}`}
        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 hover:underline text-xs font-medium max-w-[230px] truncate"
        title={`Email ${clean}`}
      >
        <Mail className="w-3 h-3 shrink-0 opacity-80" />
        <span className="truncate">{clean}</span>
      </a>
    );
  };

  return (
    <div className="bg-[#0e131f] border border-slate-800/90 p-6 md:p-7 rounded-3xl shadow-xl space-y-5">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <ShoppingCart className="w-5 h-5 text-cyan-400" />
            <h3 className="text-xl font-bold text-white">Live Cart Activity</h3>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Append-only D1 Log
            </span>
          </div>
          <p className="text-slate-400 text-xs">
            Tracks email, country &amp; device for signed-in users and guests • UTC+4 (Asia/Tbilisi)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleSendTestEvent}
            disabled={isSendingTest}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/35 rounded-xl text-xs font-semibold text-blue-300 hover:text-blue-200 transition-all cursor-pointer disabled:opacity-60"
            title="Sends a real POST /api/analytics/cart-event to verify D1 writes immediately"
          >
            {isSendingTest ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FlaskConical className="w-3.5 h-3.5" />
            )}
            <span>Send Test Event</span>
          </button>

          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#141926] hover:bg-[#1b2234] border border-slate-700/80 rounded-xl text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh / Sync Now</span>
          </button>
        </div>
      </div>

      {/* Diagnostic Test Event Output */}
      {testResult && (
        <div
          className={`rounded-2xl border p-4 text-xs ${
            testResult.ok
              ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/30 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2 font-bold">
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>
                POST /api/analytics/cart-event → HTTP {testResult.httpStatus || 'ERR'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTestResult(null)}
              className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close test result"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <pre className="overflow-x-auto bg-[#070b12] border border-slate-800/90 rounded-xl p-3 text-[11px] font-mono text-slate-200 leading-relaxed">
            {testResult.responseJson
              ? JSON.stringify(testResult.responseJson, null, 2)
              : testResult.rawText || '(empty response)'}
          </pre>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-[#121826] border border-slate-800/80 rounded-2xl px-4 py-3">
          <div className="text-[11px] text-slate-400 font-medium">Add Events</div>
          <div className="text-xl font-bold text-white mt-0.5 tabular-nums">
            {summary.totalAddEvents.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#121826] border border-slate-800/80 rounded-2xl px-4 py-3">
          <div className="text-[11px] text-slate-400 font-medium">Unique People</div>
          <div className="text-xl font-bold text-cyan-400 mt-0.5 tabular-nums">
            {summary.uniquePeopleCount.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#121826] border border-slate-800/80 rounded-2xl px-4 py-3">
          <div className="text-[11px] text-slate-400 font-medium">Google Users</div>
          <div className="text-xl font-bold text-blue-400 mt-0.5 tabular-nums">
            {summary.googleUsersCount.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#121826] border border-slate-800/80 rounded-2xl px-4 py-3">
          <div className="text-[11px] text-slate-400 font-medium">Guests</div>
          <div className="text-xl font-bold text-slate-200 mt-0.5 tabular-nums">
            {summary.guestUsersCount.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#121826] border border-slate-800/80 rounded-2xl px-4 py-3 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-400 font-medium">Removed</div>
          <div className="text-xl font-bold text-amber-400 mt-0.5 tabular-nums">
            {summary.removedCount.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Date Range */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#121826] border border-slate-800/80 p-1 rounded-xl w-fit">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                range === opt.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Actor / Status Type */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#121826] border border-slate-800/80 p-1 rounded-xl w-fit">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                filter === opt.id
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="border border-slate-800/80 rounded-2xl overflow-hidden bg-[#0b101b]">
        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
            <span>Loading cart activity from D1...</span>
          </div>
        ) : error ? (
          <div className="py-10 px-4 flex flex-col items-center justify-center gap-2 text-amber-400 text-sm">
            <AlertCircle className="w-5 h-5" />
            <span>Failed to load cart activity: {error}</span>
          </div>
        ) : events.length === 0 ? (
          <div className="py-12 px-4 text-center text-slate-400 text-sm">
            No cart activity recorded for the selected filters yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/90 bg-[#121826] text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  <th className="py-3.5 px-4 whitespace-nowrap">Date &amp; Time</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">User / Contact</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Country &amp; Device</th>
                  <th className="py-3.5 px-4">Product</th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {events.map((ev) => {
                  const isAdded = ev.event_type === 'add_to_cart';
                  const isGoogle = ev.actor_type === 'google';
                  const { href, image } = resolveProductLink(ev);
                  const countryCode = ev.country || 'Unknown';
                  const flag = getCountryFlagFromCode(countryCode);
                  const countryName = getCountryNameFromCode(countryCode);
                  const isMobile = ev.device === 'mobile';

                  return (
                    <tr
                      key={ev.id}
                      className="hover:bg-[#121826]/80 transition-colors"
                    >
                      {/* 1. Date & Time (UTC+4) */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-300 text-xs font-medium tabular-nums">
                        {formatTbilisiDateTime(ev.created_at)}
                      </td>

                      {/* 2. User / Contact */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          {isGoogle ? (
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] font-semibold">
                                <UserCheck className="w-3 h-3" />
                                Google
                              </span>
                              {ev.user_email ? (
                                renderSafeMailto(ev.user_email)
                              ) : (
                                <span className="text-slate-300 text-xs font-medium">
                                  {ev.user_id || 'Signed-in User'}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-700/40 border border-slate-600/50 text-slate-300 text-[11px] font-semibold">
                                <UserIcon className="w-3 h-3" />
                                Guest
                              </span>
                              {ev.user_email ? (
                                renderSafeMailto(ev.user_email)
                              ) : (
                                <span className="text-slate-400 text-xs font-mono">
                                  {formatShortGuestLabel(ev.anon_id)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* 3. Country & Device */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <div
                            className="inline-flex items-center gap-1.5 text-xs text-slate-200 font-medium"
                            title={ev.city ? `${ev.city}, ${countryName}` : countryName}
                          >
                            <span className="text-sm leading-none">{flag}</span>
                            <span>{countryCode === 'Unknown' ? 'Unknown' : `${countryCode}`}</span>
                            {ev.city && (
                              <span className="text-slate-400 text-[11px] truncate max-w-[110px]">
                                • {ev.city}
                              </span>
                            )}
                          </div>
                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            {isMobile ? (
                              <>
                                <Smartphone className="w-3 h-3 text-cyan-400/80" />
                                <span>Mobile</span>
                              </>
                            ) : (
                              <>
                                <Monitor className="w-3 h-3 text-slate-400" />
                                <span>Desktop</span>
                              </>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 4. Product (Thumbnail + title + USD price + qty) */}
                      <td className="py-3.5 px-4 min-w-[230px]">
                        <div className="flex items-center gap-3">
                          <ProductThumb src={image} alt={ev.product_title} />
                          <div className="min-w-0">
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-white hover:text-cyan-400 font-semibold text-xs sm:text-sm transition-colors max-w-[280px] truncate"
                              title={ev.product_title}
                            >
                              <span className="truncate">{ev.product_title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                            </a>
                            <div className="flex items-center gap-2 mt-0.5 text-xs tabular-nums">
                              <span className="text-emerald-400 font-semibold">
                                ${Number(ev.price_usd || 0).toFixed(2)} USD
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-[#161d2f] border border-slate-700/60 text-slate-300 text-[11px] font-bold">
                                ×{Math.max(1, Number(ev.quantity) || 1)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 5. Status */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1">
                          {isAdded ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Added
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-400 text-[11px] font-bold">
                              <Trash2 className="w-3 h-3" />
                              Removed
                            </span>
                          )}
                          {isAdded && ev.removed_later && (
                            <span className="text-[10px] font-medium text-amber-400/90">
                              Removed later
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default CartActivityLog;
