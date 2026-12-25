import type { CartItem, DigitalFileMetadata, Order, OrderItem, Product, ProductType } from '../types';

export const ALLOWED_ZIP_MIME_TYPES = new Set<string>([
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
  'application/octet-stream', // Allowed only when extension is .zip AND PK magic bytes match on server
]);

export const MAX_DIGITAL_ZIP_BYTES = 200 * 1024 * 1024; // 200 MB
export const DEFAULT_MAX_DOWNLOADS = 5;

export function getProductType(product: Partial<Product> | Record<string, any> | null | undefined): ProductType {
  if (!product) return 'physical';
  const raw =
    (product as any).type ??
    (product as any).product_type ??
    (product as any).productType ??
    (product as any).metadata?.type;
  return String(raw || '').trim().toLowerCase() === 'digital' ? 'digital' : 'physical';
}

export function isDigitalProduct(product: Partial<Product> | Record<string, any> | null | undefined): boolean {
  return getProductType(product) === 'digital';
}

export function getOrderItemType(item: Partial<OrderItem> | Record<string, any> | null | undefined): ProductType {
  if (!item) return 'physical';
  const raw = (item as any).type ?? (item as any).product_type ?? (item as any).productType;
  return String(raw || '').trim().toLowerCase() === 'digital' ? 'digital' : 'physical';
}

export function isDigitalOrderItem(item: Partial<OrderItem> | Record<string, any> | null | undefined): boolean {
  return getOrderItemType(item) === 'digital';
}

export function isDigitalOnlyCart(cart: Array<Pick<CartItem, 'product'>> | null | undefined): boolean {
  if (!Array.isArray(cart) || cart.length === 0) return false;
  return cart.every((item) => isDigitalProduct(item?.product));
}

export function hasDigitalItemsInCart(cart: Array<Pick<CartItem, 'product'>> | null | undefined): boolean {
  if (!Array.isArray(cart) || cart.length === 0) return false;
  return cart.some((item) => isDigitalProduct(item?.product));
}

export function hasPhysicalItemsInCart(cart: Array<Pick<CartItem, 'product'>> | null | undefined): boolean {
  if (!Array.isArray(cart) || cart.length === 0) return false;
  return cart.some((item) => !isDigitalProduct(item?.product));
}

export function isDigitalOnlyOrder(order: Partial<Order> | null | undefined): boolean {
  if (!order) return false;
  if (typeof order.isDigitalOnly === 'boolean') return order.isDigitalOnly;
  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length === 0) return false;
  return items.every((item) => isDigitalOrderItem(item));
}

export function hasDigitalItemsInOrder(order: Partial<Order> | null | undefined): boolean {
  if (!order) return false;
  if (typeof order.hasDigitalItems === 'boolean') return order.hasDigitalItems;
  const items = Array.isArray(order.items) ? order.items : [];
  return items.some((item) => isDigitalOrderItem(item));
}

export function hasPhysicalItemsInOrder(order: Partial<Order> | null | undefined): boolean {
  if (!order) return false;
  const items = Array.isArray(order.items) ? order.items : [];
  return items.some((item) => !isDigitalOrderItem(item));
}

export function isOrderServerPaid(order: Partial<Order> | Record<string, any> | null | undefined): boolean {
  if (!order) return false;
  const paymentStatus = String((order as any).paymentStatus ?? (order as any).payment_status ?? '').trim().toLowerCase();
  const status = String((order as any).status ?? '').trim().toLowerCase();
  return paymentStatus === 'paid' || status === 'paid';
}

export function formatFileSize(bytes?: number | null): string {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num < 1024) return `${Math.round(num)} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function isValidZipFile(file: File | null | undefined): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'Please select a .zip file.' };
  }
  const name = String(file.name || '').trim().toLowerCase();
  if (!name.endsWith('.zip')) {
    return { valid: false, error: 'Only .zip archive files are allowed.' };
  }
  const mime = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (mime && !ALLOWED_ZIP_MIME_TYPES.has(mime)) {
    return { valid: false, error: `Unsupported MIME type (${mime}). Expected application/zip.` };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'The selected .zip file is empty.' };
  }
  if (file.size > MAX_DIGITAL_ZIP_BYTES) {
    return {
      valid: false,
      error: `File exceeds the maximum allowed size of ${Math.round(MAX_DIGITAL_ZIP_BYTES / (1024 * 1024))} MB.`,
    };
  }
  return { valid: true };
}

/**
 * Strips private storagePath before returning product digital metadata to public clients.
 */
export function sanitizePublicDigitalFile(
  raw: Partial<DigitalFileMetadata> | null | undefined
): Omit<DigitalFileMetadata, 'storagePath'> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const fileName = String(raw.fileName || '').trim();
  const sizeBytes = Number(raw.sizeBytes) || 0;
  const mimeType = String(raw.mimeType || 'application/zip').trim();
  const maxDownloads = Math.max(1, Math.round(Number(raw.maxDownloads) || DEFAULT_MAX_DOWNLOADS));
  const version = String(raw.version || '1.0').trim();
  if (!fileName && sizeBytes <= 0) return undefined;
  return {
    fileName: fileName || 'download.zip',
    sizeBytes,
    mimeType,
    maxDownloads,
    version,
  };
}

export function sanitizePublicProduct<T extends Record<string, any>>(product: T): T {
  if (!product || typeof product !== 'object') return product;
  const type = getProductType(product);
  const copy: Record<string, any> = { ...product, type };

  const rawDigital =
    copy.digitalFile ??
    copy.digital_file ??
    (copy.metadata && typeof copy.metadata === 'object' ? copy.metadata.digitalFile : undefined);

  if (rawDigital) {
    let parsedDigital = rawDigital;
    if (typeof parsedDigital === 'string') {
      try {
        parsedDigital = JSON.parse(parsedDigital);
      } catch {
        parsedDigital = null;
      }
    }
    const safeDigital = sanitizePublicDigitalFile(parsedDigital);
    if (safeDigital) {
      copy.digitalFile = safeDigital;
    } else {
      delete copy.digitalFile;
    }
  } else {
    delete copy.digitalFile;
  }

  delete copy.digital_file;

  if (copy.metadata && typeof copy.metadata === 'object') {
    const cleanMeta = { ...copy.metadata };
    if (cleanMeta.digitalFile && typeof cleanMeta.digitalFile === 'object') {
      const safeMetaDigital = sanitizePublicDigitalFile(cleanMeta.digitalFile);
      if (safeMetaDigital) {
        cleanMeta.digitalFile = safeMetaDigital;
      } else {
        delete cleanMeta.digitalFile;
      }
    }
    copy.metadata = cleanMeta;
  }

  return copy as T;
}
