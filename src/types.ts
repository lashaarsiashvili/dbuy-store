export type Category =
  | 'all'
  | 'Electronics'
  | 'Gaming'
  | 'Smart Home'
  | 'Audio'
  | 'Wearables'
  | 'Smart Bottles'
  | 'Office'
  | 'Beauty & Health'
  | 'Pets'
  | 'electronics'
  | 'gaming'
  | 'smart-home'
  | 'audio'
  | 'wearables'
  | 'smart-bottles'
  | 'office'
  | 'beauty-health'
  | 'pets'
  | 'tech'
  | 'fitness'
  | 'everyday'
  | 'accessories'
  | 'deals'
  | 'drinkware'
  | 'supplements'
  | 'security'
  | string;

export type Currency = 'USD' | 'EUR' | 'GEL';

export type Language = 'en' | 'ka' | 'es' | 'ru' | 'de' | 'fr' | 'zh' | 'it';

export type PageView = 'home' | 'category' | 'product' | 'about' | 'contact' | 'terms' | 'terms-and-conditions' | 'refund-policy' | 'shipping-policy' | 'shipping' | 'privacy-policy' | 'privacy' | 'returns' | 'guarantee' | 'admin' | 'my-orders' | 'deliveries' | 'campaigns' | 'checkout' | 'auth-callback' | 'bio';

export interface ProductVideo {
  id?: string;
  type: 'youtube' | 'upload';
  url: string;
  title?: string;
  thumbnailUrl?: string;
}

export interface ProductVariant {
  id?: string;
  name?: string;
  nameKa?: string;
  nameRu?: string;
  nameEs?: string;
  title?: string;
  colorCode?: string;
  colorName?: string;
  colorHex?: string;
  sizeLabel?: string;
  price?: number;
  origPrice?: number;
  stock?: number;
  image?: string;
  img?: string;
  imageUrl?: string;
  images?: string[];
}

export type ProductType = 'physical' | 'digital';

export interface DigitalFileMetadata {
  storagePath?: string; // Present ONLY in admin/server contexts — never exposed publicly
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  maxDownloads: number;
  version: string;
}

export interface DownloadEntitlement {
  id: string;
  orderId: string;
  userId?: string;
  buyerEmail: string;
  productId: string;
  productTitle?: string;
  fileName: string;
  sizeBytes?: number;
  mimeType?: string;
  version?: string;
  maxDownloads: number;
  downloadsUsed: number;
  remainingDownloads?: number;
  expiresAt?: string | null;
  active: boolean;
  createdAt?: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name?: string;
  title: string;
  titleKa?: string;
  title_en?: string;
  title_ka?: string;
  customSlug?: string;
  category: Category;
  categorySlug?: string;
  type?: ProductType; // Defaults to 'physical' for backward compatibility
  digitalFile?: DigitalFileMetadata;
  weightKg?: number;
  price: number;
  original_price?: number | null;
  origPrice?: number;
  originalPrice?: number;
  stock: number;
  badge?: string;
  image: string;
  images?: string[];
  videos?: ProductVideo[];
  variants?: ProductVariant[];
  description: string;
  descriptionKa?: string;
  description_en?: string;
  description_ka?: string;
  rating: number;
  reviewsCount: number;
  amazonRating?: number;
  amazonReviewsCount?: number;
  features?: string[] | null;
  features_en?: string[] | null;
  features_ka?: string[] | null;
  isDeal?: boolean;
  hasDiscount?: boolean;
  isFeatured?: boolean;
  salesCount?: number;
  cartAdds?: number;
  isPublishedGlobally?: boolean;
  publishedAt?: string;
  views?: number;
  youtubeId?: string;
  youtubeVideoId?: string;
  productOrigin?: 'US' | 'CN';
  sourcePlatform?: string;
  sourceUrl?: string;
  brand?: string;
  specs?: string[];
  metadata?: Record<string, any>;
  merchant_sync_status?: 'idle' | 'synced' | 'error';
  merchant_last_synced_at?: string | null;
  merchant_last_error?: string | null;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
}

export interface ExtractedProductReview {
  author_name: string;
  rating: number;
  title?: string;
  comment: string;
  verified: boolean;
  review_date?: string;
  review_images?: string[];
}

export interface ProductReview {
  id: string;
  product_id: string;
  author_name: string;
  rating: number;
  title?: string;
  comment: string;
  verified: boolean;
  review_date?: string;
  review_images?: string[];
  created_at: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedOption?: string;
  selectedColor?: string;
  selectedSize?: string;
  variantImage?: string;
}

export interface OrderItem {
  productId: string;
  title: string;
  type?: ProductType;
  digitalMeta?: {
    fileName?: string;
    sizeBytes?: number;
    mimeType?: string;
    version?: string;
    maxDownloads?: number;
  };
  price: number;
  quantity: number;
  image: string;
  selectedColor?: string;
  selectedSize?: string;
}

export type OrderPaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface Order {
  id: string;
  userId?: string;
  date: string;
  customerName: string;
  email: string;
  address: string;
  city: string;
  zip: string;
  country: string;
  items: OrderItem[];
  isDigitalOnly?: boolean;
  hasDigitalItems?: boolean;
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
  currency: Currency;
  status: 'pending' | 'paid' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';
  paymentStatus?: OrderPaymentStatus;
  fulfillmentStatus?: 'pending' | 'paid' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';
  trackingNumber: string;
  carrier?: string;
  trackingUrl?: string;
  trackingUpdatedAt?: string;
  lastNotifiedStatus?: string;
  trackingNotifiedAt?: string;
  paidAt?: string;
  paymentMethod: 'card' | 'paypal' | 'applepay' | 'googlepay';
  paypalTransactionId?: string;
  applePayTransactionId?: string;
  googlePayTransactionId?: string;
}

export type LogoOptionId = 
  | 'cyber-d'          // 1. Cyber Dynamic D (Circle Emblem + Neon Wave)
  | 'bag-cart'         // 2. Shopping Bag / Cart D (Modern Commerce)
  | 'infinity-loop'    // 3. Infinity D-B Interlock (Tech / Smart)
  | 'geometric-tech'   // 4. Clean Bold Sans Tech (Direct & Maximum Legibility)
  | 'circle-monogram'; // 5. Luxury Circle Monogram Badge (Obsidian & Silver/Purple)

export interface ThemeSettings {
  announcementText: string;
  announcementVisible: boolean;
  primaryColor: string;
  typographyTheme?: 'modern' | 'serif' | 'rounded' | 'industrial' | 'tech';
  heroTitle: string;
  heroSubtitle: string;
  eurRate: number;
  gelRate: number;
  logoStyle?: LogoOptionId;
  instagramUrl?: string;
  instagramVisible?: boolean;
  frostThemeEnabled?: boolean;
  frostParticlesEnabled?: boolean;
}

export interface BillboardSlide {
  id: string;
  badge?: string;
  badgeKa?: string;
  title: string;
  titleKa?: string;
  subtitle: string;
  subtitleKa?: string;
  image: string; // Featured high-res product photo
  image_position_y?: number; // Vertical focal point percentage (0% to 100%)
  imagePositionY?: number; // Alias for vertical focal point percentage
  bgImage?: string; // Optional ambient background pattern/photo
  bgGradient: string; // e.g. "from-slate-950 via-slate-900 to-indigo-950"
  accentColor?: string; // e.g. "blue" | "indigo" | "amber" | "emerald" | "rose"
  productId?: string; // Associated product in store
  productSlug?: string; // Associated product slug
  category?: Category; // Associated category
  priceTag?: string; // e.g. "$79.99"
  origPriceTag?: string; // e.g. "$109.99"
  discountTag?: string; // e.g. "-32% OFF"
  buttonText?: string;
  buttonTextKa?: string;
  features?: string[];
  featuresKa?: string[];
  isActive: boolean;
}

export interface User {
  id?: string;
  userId?: string;
  googleId?: string;
  name: string;
  email: string;
  isLoggedIn: boolean;
  role: 'customer' | 'admin';
  provider?: 'email' | 'google';
  authProvider?: 'email' | 'google';
  sessionToken?: string;
  picture?: string;
  country?: string;
  city?: string;
  zip?: string;
  address?: string;
  phone?: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface RegisteredUser {
  id?: string;
  userId?: string;
  googleId?: string;
  name: string;
  email: string;
  provider?: 'email' | 'google';
  authProvider?: 'email' | 'google';
  sessionToken?: string;
  picture?: string;
  country?: string;
  city?: string;
  zip?: string;
  address?: string;
  phone?: string;
  createdAt: string;
  lastLoginAt?: string;
  role: 'customer' | 'admin';
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'error' | 'warning';
  message: string;
}

export interface VisitorLog {
  id: string;
  timestamp: string; // ISO string
  dateString: string; // YYYY-MM-DD
  country: string;
  countryCode: string;
  flag: string;
  city?: string;
  device: 'Desktop' | 'Mobile' | 'Tablet';
  browser: string;
  page: string;
  ipMasked: string;
}

export interface CountryStat {
  country: string;
  countryCode: string;
  flag: string;
  visitors: number;
  percentage: number;
}

export interface DailyStat {
  date: string;
  label: string;
  visitors: number;
  uniqueVisitors: number;
}
