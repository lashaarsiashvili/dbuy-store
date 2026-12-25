import React, { useState } from 'react';
import {
  Download,
  FileArchive,
  Loader2,
  Clock,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import type { DownloadEntitlement, Order, OrderItem } from '../types';
import { formatFileSize, isOrderServerPaid } from '../utils/productType';

interface DigitalDownloadRowProps {
  order: Order;
  item: OrderItem;
  entitlement?: DownloadEntitlement | null;
  language: 'en' | 'ka';
  sessionToken?: string;
  onEntitlementUpdated?: (updated: {
    orderId: string;
    productId: string;
    downloadsUsed: number;
    maxDownloads: number;
    remainingDownloads: number;
  }) => void;
}

export const DigitalDownloadRow: React.FC<DigitalDownloadRowProps> = ({
  order,
  item,
  entitlement,
  language,
  sessionToken,
  onEntitlementUpdated,
}) => {
  const isKa = language === 'ka';
  const isPaid = isOrderServerPaid(order);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localQuota, setLocalQuota] = useState<{
    downloadsUsed: number;
    maxDownloads: number;
    remainingDownloads: number;
  } | null>(null);

  const fileName = entitlement?.fileName || item.digitalMeta?.fileName || `${item.title}.zip`;
  const version = entitlement?.version || item.digitalMeta?.version || '1.0';
  const sizeBytes = entitlement?.sizeBytes || item.digitalMeta?.sizeBytes || 0;
  const maxDownloads = localQuota?.maxDownloads ?? entitlement?.maxDownloads ?? item.digitalMeta?.maxDownloads ?? 5;
  const downloadsUsed = localQuota?.downloadsUsed ?? entitlement?.downloadsUsed ?? 0;
  const remainingDownloads =
    localQuota?.remainingDownloads ?? entitlement?.remainingDownloads ?? Math.max(0, maxDownloads - downloadsUsed);
  const isExpired = Boolean(entitlement?.expiresAt && new Date(entitlement.expiresAt).getTime() <= Date.now());
  const isExhausted = remainingDownloads <= 0;

  const handleDownload = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const headers: Record<string, string> = {};
      const token =
        sessionToken ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') || '' : '');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const resp = await fetch(
        `/api/downloads/${encodeURIComponent(order.id)}/${encodeURIComponent(item.productId)}`,
        {
          method: 'GET',
          headers,
          credentials: 'include',
        }
      );

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success || !data?.downloadUrl) {
        throw new Error(
          data?.error ||
            (isKa
              ? 'ფაილის ჩამოტვირთვა ვერ მოხერხდა. შეამოწმეთ ავტორიზაცია და გადახდის სტატუსი.'
              : 'Unable to authorize download. Please verify sign-in and payment status.')
        );
      }

      const nextQuota = {
        downloadsUsed: Number(data.downloadsUsed ?? downloadsUsed + 1),
        maxDownloads: Number(data.maxDownloads ?? maxDownloads),
        remainingDownloads: Number(data.remainingDownloads ?? Math.max(0, maxDownloads - (downloadsUsed + 1))),
      };
      setLocalQuota(nextQuota);
      onEntitlementUpdated?.({
        orderId: order.id,
        productId: item.productId,
        ...nextQuota,
      });

      // Trigger browser file download using the short-lived signed URL returned by backend
      const link = document.createElement('a');
      link.href = String(data.downloadUrl);
      link.setAttribute('download', String(data.fileName || fileName));
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      setErrorMsg(err?.message || (isKa ? 'ჩამოტვირთვის შეცდომა' : 'Download error'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mt-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileArchive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{fileName}</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              v{version}
              {sizeBytes > 0 ? ` · ${formatFileSize(sizeBytes)}` : ''}
              {isPaid
                ? ` · ${isKa ? 'დარჩენილი ჩამოტვირთვა' : 'Remaining'}: ${remainingDownloads}/${maxDownloads}`
                : ''}
            </p>
          </div>
        </div>

        {isPaid ? (
          <button
            type="button"
            disabled={isLoading || isExhausted || isExpired}
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 dark:disabled:bg-slate-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {isExpired
                ? (isKa ? 'ვადა ამოწურულია' : 'Expired')
                : isExhausted
                  ? (isKa ? 'ლიმიტი ამოიწურა' : 'Limit Reached')
                  : isKa
                    ? 'ჩამოტვირთვა (.ZIP)'
                    : 'Download ZIP'}
            </span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            {isKa ? 'გადახდის დადასტურების მოლოდინში' : 'Awaiting server payment verification'}
          </span>
        )}
      </div>

      {isPaid && entitlement?.expiresAt && !isExpired && (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-300/90 flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          {isKa ? 'ხელმისაწვდომია:' : 'Available until:'}{' '}
          {new Date(entitlement.expiresAt).toLocaleDateString()}
        </p>
      )}

      {isPaid && !errorMsg && (
        <p className="text-[10px] text-emerald-800/80 dark:text-emerald-300/80">
          {isKa
            ? 'ბმული გენერირდება დროებით (120 წამით) დაცული სერვერიდან.'
            : 'Generates a secure short-lived download link (120s) from private storage.'}
        </p>
      )}

      {errorMsg && (
        <p className="text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1.5 font-medium">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </p>
      )}
    </div>
  );
};
