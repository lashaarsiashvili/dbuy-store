import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { GeminiChat } from './GeminiChat';
import { smartApiFetch } from '../lib/api';
import { Product, Order, BillboardSlide, LogoOptionId, ProductVideo, ProductVariant, ExtractedProductReview } from '../types';
import { generateProductFeatures, isGeorgianText } from '../utils/productFeatures';
import { generateProductAdCopy } from '../utils/adCopyGenerator';
import { generateCleanSlug, getCanonicalProductPath, getStoredCustomSlug } from '../utils/seo';
import { saveImageBackupIDB } from '../utils/imageStorage';
import { CachedImage } from './CachedImage';
import { AdminAnalytics } from './AdminAnalytics';
import { UnifiedAdminPanel, reviewService } from './ProductReviewsSection';
import { BrandLogo } from './BrandLogo';
import { LogoPreviewModal } from './LogoPreviewModal';
import { PayhipImportModal } from './PayhipImportModal';
import { ThemeCustomizer } from './ThemeCustomizer';
import { ProductUrlImporter } from './ProductUrlImporter';
import { AdminHomepageManager } from './AdminHomepageManager';
import { SupplierVaultTab, type VaultRowSaveState } from './SupplierVaultTab';
import { AdminPromotionsTab } from './AdminPromotionsTab';
import { AdminDescriptionsTab } from './AdminDescriptionsTab';
import { EDIT_PRODUCT_BADGE_OPTIONS, resolveEffectiveProductBadge } from '../utils/promotions';
import {
  SupplierVaultEntry,
  loadSupplierVault,
  loadSupplierVaultSettings,
  saveSupplierVault,
  saveSupplierVaultSettings,
  syncProductsToSupplierVault,
  upsertSupplierVaultEntry,
  normalizeExternalUrl,
  getSmartSupplierLink,
  getItemSmartSupplierLink,
  fetchSupplierVaultFromCloud,
  saveSupplierVaultEntryToCloud,
  saveSupplierVaultSettingsToCloud,
} from '../utils/supplierVault';
import {
  ScrapedProductData,
  stripAlibabaSuffix,
  extractReviewsOnlyFromHtml,
  extractAmazonRatingSummaryFromHtml,
  resolveAmazonUrlOrAsinFromProduct,
  normalizeAmazonUrlOrAsinInput,
  rememberProductAmazonUrl,
  extractReviewSectionHtmlForAi,
} from '../utils/productScraper';
import { ADMIN_PRODUCT_CATEGORIES, normalizeProductCategory, matchesCategory } from '../data/categoryNavigationData';

import { ensurePersistentAbsoluteUrl, compressImageFile } from '../utils/imageUtils';
import { compressImageForUpload, uploadImageToR2 } from '../utils/imageUpload';
import { parseVariants, parseVideos, parseImages, parseStringArray } from '../utils/productParsing';
import { normalizeVariantItem } from '../utils/variantUtils';
import { AdminVariantBuilder } from './ProductVariants';
import {
  autoDetectColorVariantsFromImages,
  mergeDetectedColorVariants,
} from '../utils/AutoColorVisionEngine';
import { detectProductOrigin, detectSourcePlatform } from '../utils/deliveryEstimate';
import { 
  ShieldCheck, 
  DollarSign, 
  Package, 
  ShoppingBag, 
  Users, 
  Plus, 
  RotateCcw, 
  Edit3, 
  Trash2, 
  Save, 
  Lock, 
  Unlock, 
  ExternalLink, 
  X, 
  Check, 
  Eye,
  EyeOff,
  Upload,
  UploadCloud,
  Download,
  Database,
  ImageIcon,
  Link as LinkIcon,
  CheckCircle2,
  Globe,
  Activity,
  Layers,
  Sparkles,
  Clock,
  SlidersHorizontal,
  Sliders,
  KeyRound,
  ShieldAlert,
  Copy,
  RefreshCw,
  Key,
  Truck,
  Navigation,
  Video,
  Film,
  Star,
  ArrowLeft,
  ArrowRight,
  Wand2,
  Loader2,
  Search,
  Filter,
  ArrowUpDown,
  TrendingUp,
  AlertTriangle,
  Mail,
  Send,
  Inbox,
  MessageSquare,
  Server,
  Share2,
  Megaphone,
  Instagram,
  Bot,
  ChevronLeft,
  ChevronRight,
  Calculator,
  Tag
} from 'lucide-react';
import { SocialShareModal } from './SocialShareModal';
import { YouTubeShortsModal } from './YouTubeShortsModal';
import { KlingAiVideoStudio } from './KlingAiVideoStudio';
import { YouTubeShortsLogo } from './YouTubeLogo';
import { formatInstagramUrl, getInstagramHandle } from '../utils/instagram';
import { InstagramOriginalLogo } from './InstagramLogo';

export const AdminDashboard: React.FC = () => {
  const {
    products,
    totalProducts,
    addProduct,
    bulkImportProducts,
    updateProduct,
    patchProduct,
    publishProductGlobally,
    deleteProduct,
    orders,
    updateOrderStatus,
    updateOrderTracking,
    resendOrderTrackingEmail,
    deleteOrder,
    clearOrderHistory,
    theme,
    updateTheme,
    resetTheme,
    billboards,
    billboardIntervalSeconds,
    updateBillboard,
    addBillboard,
    deleteBillboard,
    resetBillboards,
    setBillboardIntervalSeconds,
    setCurrentPage,
    navigateToProduct,
    copyProductUrl,
    getProductUrl,
    adminSecretSlug,
    updateAdminSecretSlug,
    generateRandomAdminSlug,
    getAdminUrl,
    copyAdminUrl,
    formatPrice,
    addToast,
    analyticsData,
    user,
    adminPassword,
    changeAdminPassword,
    logoutUser,
    loginUser,
    isAdmin,
    registeredUsers,
    usersHydrated,
    usersLoading,
    usersSaving,
    usersError,
    usersLastSyncedAt,
    refreshRegisteredUsers,
    saveRegisteredUser,
    deleteRegisteredUser,
    refreshServerStore,
    language,
    t,
    promotionConfig,
    setSingleProductBadge,
  } = useStore();

  const isKa = language === 'ka';
  const [isSyncing, setIsSyncing] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await refreshServerStore(true);
      addToast(isKa ? 'სერვერის მონაცემები წარმატებით სინქრონიზდა!' : 'Server data synced successfully!', 'success');
    } catch {
      addToast(isKa ? 'სინქრონიზაციის შეცდომა' : 'Sync error', 'error');
    } finally {
      setTimeout(() => setIsSyncing(false), 500);
    }
  };

  // Secret Slug Management
  const [slugInputValue, setSlugInputValue] = useState(adminSecretSlug);
  const [isCopiedSlugUrl, setIsCopiedSlugUrl] = useState(false);

  // Sync slug input value with store
  React.useEffect(() => {
    setSlugInputValue(adminSecretSlug);
  }, [adminSecretSlug]);

  // Password Login Gate State for non-logged in or non-admin users
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [showPinPassword, setShowPinPassword] = useState(false);
  const [authError, setAuthError] = useState(false);

  // Change Password Form State
  const [oldPasswordInput, setOldPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');

  // Registered Users Management State
  const [userSearch, setUserSearch] = useState('');
  const [userToDelete, setUserToDelete] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUserEmail, setEditingUserEmail] = useState<string | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    role: 'customer' as 'customer' | 'admin',
    city: 'Tbilisi',
    country: 'Georgia',
    address: '',
    phone: '',
  });
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [inspectingUser, setInspectingUser] = useState<any | null>(null);
  const [inspectingUserCart, setInspectingUserCart] = useState<any[]>([]);
  const [inspectingUserWishlist, setInspectingUserWishlist] = useState<any[]>([]);
  const [loadingUserCart, setLoadingUserCart] = useState<boolean>(false);

  useEffect(() => {
    if (inspectingUser?.email) {
      setLoadingUserCart(true);
      const cleanEmail = inspectingUser.email.toLowerCase().trim();
      try {
        const localCartStr = localStorage.getItem(`db_cart_${cleanEmail}`);
        if (localCartStr) setInspectingUserCart(JSON.parse(localCartStr));
        const localWishStr = localStorage.getItem(`db_wishlist_${cleanEmail}`);
        if (localWishStr) setInspectingUserWishlist(JSON.parse(localWishStr));
      } catch (e) {}

      fetch(`/api/store/user-cart?email=${encodeURIComponent(cleanEmail)}`)
        .then(r => r.json())
        .then((d: any) => {
          if (d?.success) {
            if (Array.isArray(d.cart)) setInspectingUserCart(d.cart);
            if (Array.isArray(d.wishlist)) setInspectingUserWishlist(d.wishlist);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingUserCart(false));
    } else {
      setInspectingUserCart([]);
      setInspectingUserWishlist([]);
    }
  }, [inspectingUser?.email]);

  // Tabs
  const [activeTab, setActiveTab] = useState<'homepage' | 'analytics' | 'products' | 'descriptions' | 'promotions' | 'theme' | 'orders' | 'users' | 'security' | 'messages' | 'reviews' | 'supplier_vault'>('homepage');

  // Supplier Vault & Net Profit Calculator State (Authoritative D1 persistence)
  const [supplierVault, setSupplierVault] = useState<Record<string, SupplierVaultEntry>>(() => loadSupplierVault());
  const [globalTaxFeePercent, setGlobalTaxFeePercent] = useState<number>(() => loadSupplierVaultSettings().globalTaxFeePercent);
  const [highlightedVaultProductId, setHighlightedVaultProductId] = useState<string | null>(null);
  const [isVaultHydrating, setIsVaultHydrating] = useState(false);
  const [isVaultHydrated, setIsVaultHydrated] = useState(false);
  const [vaultLoadError, setVaultLoadError] = useState<string | null>(null);
  const [vaultSaveStatus, setVaultSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [vaultSaveError, setVaultSaveError] = useState<string | null>(null);
  const [vaultLastSavedAt, setVaultLastSavedAt] = useState<string | null>(null);
  const [vaultRowStatuses, setVaultRowStatuses] = useState<Record<string, VaultRowSaveState>>({});
  const [vaultRowErrors, setVaultRowErrors] = useState<Record<string, string>>({});

  const adminHeaders = useMemo(() => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (adminSecretSlug) headers['X-Admin-Slug'] = adminSecretSlug;
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }, [adminSecretSlug, user?.sessionToken]);

  const productsRef = useRef(products);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  const hydrateSupplierVaultFromD1 = useCallback(
    async (options?: { preserveSaveStatus?: boolean }): Promise<boolean> => {
      if (!isAdmin) return false;
      setIsVaultHydrating(true);
      if (!options?.preserveSaveStatus) {
        setVaultLoadError(null);
      }
      const result = await fetchSupplierVaultFromCloud(adminHeaders);
      if (result.ok) {
        if (result.settings && Number.isFinite(result.settings.globalTaxFeePercent)) {
          setGlobalTaxFeePercent(result.settings.globalTaxFeePercent);
        }
        // Build from authoritative D1 snapshot so stale local errors/values cannot skew KPIs.
        const d1Vault = result.vault || {};
        const { vault: catalogShells } = syncProductsToSupplierVault(productsRef.current, {});
        const nextVault: Record<string, SupplierVaultEntry> = { ...d1Vault };
        for (const [pid, shell] of Object.entries(catalogShells)) {
          if (!(pid in nextVault)) {
            nextVault[pid] = shell;
          }
        }
        saveSupplierVault(nextVault);
        setSupplierVault(nextVault);
        setIsVaultHydrated(true);
        setVaultLoadError(null);
        setVaultSaveError(null);
        setVaultRowErrors({});
        setVaultRowStatuses((prev) => {
          const cleaned: Record<string, VaultRowSaveState> = {};
          if (options?.preserveSaveStatus) {
            for (const pid of Object.keys(prev)) {
              const status = prev[pid];
              if (status && status !== 'error') cleaned[pid] = status;
            }
          }
          return cleaned;
        });
        if (!options?.preserveSaveStatus) {
          setVaultSaveStatus((prev) => (prev === 'error' ? 'idle' : prev));
        }
        setIsVaultHydrating(false);
        return true;
      } else {
        setVaultLoadError(result.error || 'Failed to load Supplier Vault from D1');
        setIsVaultHydrating(false);
        return false;
      }
    },
    [isAdmin, adminHeaders]
  );

  useEffect(() => {
    if (!isAdmin) return;
    void hydrateSupplierVaultFromD1();
  }, [isAdmin, hydrateSupplierVaultFromD1]);

  // Only add in-memory shells for unlinked catalog products AFTER D1 hydration succeeds
  // (never writes empty/0.00 defaults to D1).
  useEffect(() => {
    if (!isVaultHydrated) return;
    setSupplierVault((prev) => {
      const { vault, changed } = syncProductsToSupplierVault(products, prev);
      return changed ? vault : prev;
    });
  }, [products, isVaultHydrated]);

  const handleGlobalTaxFeePercentChange = useCallback(async (pct: number): Promise<boolean> => {
    const clamped = Math.min(100, Math.max(0, pct));
    setGlobalTaxFeePercent(clamped);
    saveSupplierVaultSettings({ globalTaxFeePercent: clamped });
    setVaultSaveStatus('saving');
    setVaultSaveError(null);

    const result = await saveSupplierVaultSettingsToCloud({ globalTaxFeePercent: clamped }, adminHeaders);
    if (result.ok) {
      if (result.entries && Object.keys(result.entries).length > 0) {
        setSupplierVault((prev) => {
          const next = { ...prev, ...result.entries };
          saveSupplierVault(next);
          return next;
        });
      }
      setVaultLoadError(null);
      setVaultSaveError(null);
      setVaultSaveStatus('saved');
      setVaultLastSavedAt(result.updatedAt || new Date().toISOString());
      await hydrateSupplierVaultFromD1({ preserveSaveStatus: true });
      return true;
    } else {
      setVaultSaveStatus('error');
      setVaultSaveError(result.error || 'Failed to save global tax setting to D1');
      addToast(result.error || 'Failed to save global tax setting to D1', 'error');
      return false;
    }
  }, [adminHeaders, addToast, hydrateSupplierVaultFromD1]);

  const handleUpdateSupplierVaultEntry = useCallback(
    async (productId: string, patch: Partial<SupplierVaultEntry>): Promise<boolean> => {
      setVaultSaveStatus('saving');
      setVaultSaveError(null);
      setVaultRowStatuses((prev) => ({ ...prev, [productId]: 'saving' }));
      setVaultRowErrors((prev) => {
        if (!(productId in prev)) return prev;
        const next = { ...prev };
        delete next[productId];
        return next;
      });

      const result = await saveSupplierVaultEntryToCloud(productId, patch, adminHeaders);
      if (result.ok) {
        setSupplierVault((prev) => {
          const authoritative = result.entry;
          const next = authoritative
            ? { ...prev, [productId]: authoritative }
            : upsertSupplierVaultEntry(productId, patch, prev);
          saveSupplierVault(next);
          return next;
        });
        setVaultLoadError(null);
        setVaultSaveError(null);
        setVaultRowErrors((prev) => {
          if (!(productId in prev)) return prev;
          const next = { ...prev };
          delete next[productId];
          return next;
        });
        setVaultRowStatuses((prev) => ({ ...prev, [productId]: 'saved' }));
        setVaultSaveStatus('saved');
        setVaultLastSavedAt(result.updatedAt || new Date().toISOString());
        await hydrateSupplierVaultFromD1({ preserveSaveStatus: true });
        return true;
      } else {
        const msg = result.error || 'Failed to save to D1';
        setVaultRowStatuses((prev) => ({ ...prev, [productId]: 'error' }));
        setVaultRowErrors((prev) => ({ ...prev, [productId]: msg }));
        setVaultSaveStatus('error');
        setVaultSaveError(msg);
        addToast(msg, 'error');
        return false;
      }
    },
    [adminHeaders, addToast, hydrateSupplierVaultFromD1]
  );

  const handleJumpToSupplierVault = useCallback((productId: string) => {
    setHighlightedVaultProductId(productId);
    setActiveTab('supplier_vault');
  }, []);

  const handleClearVaultHighlight = useCallback(() => {
    setHighlightedVaultProductId(null);
  }, []);

  const linkedVaultCount = products.filter((p) => {
    const rawUrl =
      supplierVault[p.id]?.source_url ||
      p.sourceUrl ||
      p.metadata?.sourceUrl ||
      '';
    return Boolean(normalizeExternalUrl(rawUrl));
  }).length;

  // Contact Messages & SMTP State
  const [contactMessages, setContactMessages] = useState<Array<{
    id: string;
    name: string;
    email: string;
    orderNumber?: string;
    subject: string;
    message: string;
    createdAt: string;
    status: 'unread' | 'read' | 'replied';
  }>>([]);
  const [messageSearch, setMessageSearch] = useState('');
  const [selectedMessage, setSelectedMessage] = useState<any | null>(null);

  // SMTP Settings State
  const [smtpForm, setSmtpForm] = useState({
    host: 'smtp.zoho.eu',
    port: 465,
    user: 'support@dbuystore.com',
    pass: 'cjmwVviQbiaq',
  });
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [hasServerPass, setHasServerPass] = useState(true);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{ success?: boolean; message?: string; error?: string } | null>(null);

  // Fetch messages and SMTP info
  const fetchSmtpAndMessages = async () => {
    try {
      const [msgRes, smtpRes] = await Promise.all([
        smartApiFetch('/api/contact/messages').then(r => r.json() as Promise<any>),
        smartApiFetch('/api/admin/smtp').then(r => r.json() as Promise<any>)
      ]);
      if (msgRes?.success) setContactMessages(msgRes.messages || []);
      if (smtpRes?.success) {
        setSmtpForm(prev => ({
          ...prev,
          host: smtpRes.host || 'smtp.zoho.eu',
          port: smtpRes.port || 465,
          user: smtpRes.user || 'support@dbuystore.com',
          pass: prev.pass || 'cjmwVviQbiaq',
        }));
        setHasServerPass(smtpRes.hasPass ?? true);
      }
    } catch (err) {
      console.warn('Error fetching SMTP or messages:', err);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      fetchSmtpAndMessages();
    }
  }, [isAdmin, activeTab]);

  const handleMarkMessageRead = async (id: string, status: 'read' | 'replied') => {
    try {
      const res = await fetch('/api/contact/messages/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const data: any = await res.json();
      if (data.success) {
        setContactMessages(data.messages || []);
        addToast(isKa ? 'სტატუსი განახლდა' : 'Status updated', 'success');
      }
    } catch {
      addToast(isKa ? 'შეცდომა' : 'Error', 'error');
    }
  };

  const handleDeleteMessage = async (id: string) => {
    try {
      const res = await fetch('/api/contact/messages/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data: any = await res.json();
      if (data.success) {
        setContactMessages(data.messages || []);
        if (selectedMessage?.id === id) setSelectedMessage(null);
        addToast(isKa ? 'შეტყობინება წაიშალა' : 'Message deleted', 'info');
      }
    } catch {
      addToast(isKa ? 'შეცდომა' : 'Error', 'error');
    }
  };

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await smartApiFetch('/api/admin/smtp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(smtpForm),
      });
      let data: any = {};
      const contentType = res.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        data = { 
          success: false, 
          error: res.status === 405 
            ? (isKa ? 'სტატიკური ჰოსტინგის შეცდომა (405): რეალურ ჰოსტინგზე გაშვებულია მხოლოდ ფრონტენდი backend სერვერის (server.cjs) გარეშე. გააშვით Full-Stack Node.js სერვერი (npm start) ან მიუთითეთ /api რედაირექტი.' : 'Static Hosting Error (405): Your production host is serving static files without running the Node.js backend (server.cjs). Please run as Full-Stack Node.js app (npm start) or configure /api rewrite.')
            : `Server response error (${res.status}): ${text.substring(0, 200) || 'Empty response'}` 
        };
      }
      if (data.success) {
        setHasServerPass(data.smtp?.hasPass ?? true);
        addToast(isKa ? 'Zoho SMTP პარამეტრები წარმატებით შენახულია!' : 'Zoho SMTP settings saved successfully!', 'success');
      } else {
        addToast(data.error || 'Failed to save SMTP settings', 'error');
      }
    } catch {
      addToast('Error saving SMTP settings', 'error');
    }
  };

  const handleTestSmtp = async () => {
    setTestingSmtp(true);
    setSmtpTestResult(null);
    try {
      const res = await smartApiFetch('/api/admin/smtp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(smtpForm),
      });
      let data: any = {};
      const contentType = res.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        data = { 
          success: false, 
          error: res.status === 405 
            ? (isKa ? 'სტატიკური ჰოსტინგის შეცდომა (405): რეალურ ჰოსტინგზე გაშვებულია მხოლოდ ფრონტენდი backend სერვერის (server.cjs) გარეშე. გააშვით Full-Stack Node.js სერვერი (npm start) ან მიუთითეთ /api რედაირექტი.' : 'Static Hosting Error (405): Your production host is serving static files without running the Node.js backend (server.cjs). Please run as Full-Stack Node.js app (npm start) or configure /api rewrite.')
            : `Server response error (${res.status}): ${text.substring(0, 200) || 'Empty response'}` 
        };
      }
      setSmtpTestResult(data);
      if (data.success) {
        setHasServerPass(true);
        addToast(isKa ? 'Zoho Mail SMTP დაკავშირდა წარმატებით! ტესტი გაიგზავნა.' : 'Zoho Mail SMTP connected successfully! Test email sent.', 'success');
      } else {
        addToast(data.error || 'SMTP Connection Test Failed', 'error');
      }
    } catch (err: any) {
      // Verify if the server completed the SMTP verification and auto-saved
      try {
        const checkRes = await smartApiFetch('/api/admin/smtp');
        if (checkRes.ok) {
          const checkData: any = await checkRes.json();
          if (checkData.hasPass) {
            setHasServerPass(true);
            setSmtpTestResult({
              success: true,
              message: isKa
                ? 'Zoho Mail SMTP ტესტი წარმატებით დასრულდა! ტესტ-იმეილი გაიგზავნა support@dbuystore.com-ზე.'
                : 'Zoho Mail SMTP test completed successfully! Test email was dispatched to support@dbuystore.com.',
            });
            addToast(isKa ? 'Zoho Mail SMTP წარმატებით დაკავშირდა!' : 'Zoho Mail SMTP connected successfully!', 'success');
            return;
          }
        }
      } catch {
        // Ignore fallback check failure
      }

      const errMsg = err?.message === 'Failed to fetch'
        ? (isKa 
            ? 'მოთხოვნის გაგზავნისას დაფიქსირდა ქსელის ტაიმაუტი. თუ თქვენს Inbox-ში ტესტ-იმეილი მოვიდა, Zoho Mail SMTP წარმატებით ჩაერთო!' 
            : 'Network timeout during test request. If you received the test email in your Inbox, Zoho Mail SMTP is active and working!')
        : (err?.message || 'Network error during test');

      setSmtpTestResult({ success: false, error: errMsg });
      addToast(isKa ? 'შეტყობინება SMTP ტესტის შესახებ' : 'SMTP Test Note', 'error');
    } finally {
      setTestingSmtp(false);
    }
  };

  // Test Branded Order Email State and Handler
  const [sendingTestOrderEmail, setSendingTestOrderEmail] = useState(false);
  const handleTestOrderEmail = async () => {
    setSendingTestOrderEmail(true);
    try {
      const target = smtpForm.user || 'support@dbuystore.com';
      const res = await smartApiFetch('/api/admin/send-test-order-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: target }),
      });
      const data: any = await res.json();
      if (data.success) {
        addToast(
          isKa 
            ? `პროფესიონალური ორდერის იმეილი წარმატებით გაიგზავნა მისამართზე: ${target}`
            : `Branded order confirmation email sent to ${target}`,
          'success'
        );
      } else {
        addToast(data.message || data.error || 'Failed to send test order email', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Error sending test order email', 'error');
    } finally {
      setSendingTestOrderEmail(false);
    }
  };

  // Product Add / Edit Modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  // Social Media Ad Share Modal (Facebook & Instagram)
  const [socialShareProduct, setSocialShareProduct] = useState<Product | null>(null);
  const [isSocialShareOpen, setIsSocialShareOpen] = useState(false);

  const handleOpenSocialShare = (prod: Product) => {
    setSocialShareProduct(prod);
    setIsSocialShareOpen(true);
  };

  // YouTube Shorts Publisher Modal
  const [youtubeShortsProduct, setYoutubeShortsProduct] = useState<Product | null>(null);
  const [isYouTubeShortsOpen, setIsYouTubeShortsOpen] = useState(false);

  const handleOpenYouTubeShorts = (prod: Product) => {
    setYoutubeShortsProduct(prod);
    setIsYouTubeShortsOpen(true);
  };

  // Kling AI Video Studio Modal
  const [klingStudioProduct, setKlingStudioProduct] = useState<Product | null>(null);
  const [isKlingStudioOpen, setIsKlingStudioOpen] = useState(false);

  const handleOpenKlingStudio = (prod?: Product | null) => {
    setKlingStudioProduct(prod || null);
    setIsKlingStudioOpen(true);
  };

  // Dedicated "Import Reviews" Flow & Compact Modal State (Strictly Reviews Only)
  const [importReviewsProduct, setImportReviewsProduct] = useState<Product | null>(null);
  const [isImportReviewsModalOpen, setIsImportReviewsModalOpen] = useState(false);
  const [isAutoFetchingProductReviews, setIsAutoFetchingProductReviews] = useState(false);
  const [isExtractingManualReviews, setIsExtractingManualReviews] = useState(false);
  const [reviewImportUrlInput, setReviewImportUrlInput] = useState('');
  const [reviewImportHtmlInput, setReviewImportHtmlInput] = useState('');
  const [reviewImportNotice, setReviewImportNotice] = useState<string | null>(null);
  const [reviewImportError, setReviewImportError] = useState<string | null>(null);
  const [existingProductReviewsCount, setExistingProductReviewsCount] = useState<number>(0);
  const [lastReviewsImportSummary, setLastReviewsImportSummary] = useState<{
    addedCount: number;
    duplicateCount: number;
    totalCount: number;
    averageRating: number;
    amazonRating?: number;
    amazonReviewsCount?: number;
    reviews: ExtractedProductReview[];
  } | null>(null);

  const syncImportedRatingToProduct = async (
    prod: Product,
    ratingSummary: { amazonRating?: number; amazonReviewsCount?: number },
    reviewStats: { totalCount: number; averageRating: number }
  ) => {
    const hasLegacyAmazonSummary =
      (typeof prod.amazonRating === 'number' && prod.amazonRating > 0) ||
      (typeof prod.amazonReviewsCount === 'number' && prod.amazonReviewsCount > 0);

    const nextAmazonRating = hasLegacyAmazonSummary
      ? typeof ratingSummary.amazonRating === 'number' && ratingSummary.amazonRating > 0
        ? Math.round(ratingSummary.amazonRating * 10) / 10
        : typeof prod.amazonRating === 'number' && prod.amazonRating > 0
        ? Math.round(prod.amazonRating * 10) / 10
        : undefined
      : undefined;

    const existingAmazonCount = hasLegacyAmazonSummary && typeof prod.amazonReviewsCount === 'number' && prod.amazonReviewsCount > 0
      ? prod.amazonReviewsCount
      : 0;
    const incomingAmazonCount = hasLegacyAmazonSummary && typeof ratingSummary.amazonReviewsCount === 'number' && ratingSummary.amazonReviewsCount > 0
      ? ratingSummary.amazonReviewsCount
      : 0;
    const nextAmazonCount = hasLegacyAmazonSummary
      ? Math.max(incomingAmazonCount, existingAmazonCount, reviewStats.totalCount)
      : 0;

    const nextRating =
      typeof nextAmazonRating === 'number'
        ? nextAmazonRating
        : reviewStats.totalCount > 0 && reviewStats.averageRating > 0
        ? Math.round(reviewStats.averageRating * 10) / 10
        : 0;

    const nextReviewsCount = hasLegacyAmazonSummary
      ? Math.max(nextAmazonCount, reviewStats.totalCount, Number(prod.reviewsCount) || 0)
      : reviewStats.totalCount;

    const metaPatch: Record<string, any> = {
      ...(prod.metadata && typeof prod.metadata === 'object' ? prod.metadata : {}),
    };
    if (typeof nextAmazonRating === 'number') metaPatch.amazonRating = nextAmazonRating;
    if (nextAmazonCount > 0) metaPatch.amazonReviewsCount = nextAmazonCount;

    const patch: Partial<Product> = {
      ...(typeof nextAmazonRating === 'number' ? { amazonRating: nextAmazonRating } : {}),
      ...(nextAmazonCount > 0 ? { amazonReviewsCount: nextAmazonCount } : {}),
      rating: nextRating,
      reviewsCount: nextReviewsCount,
      metadata: metaPatch,
    };

    await patchProduct(prod.id, patch);

    setImportReviewsProduct((prev) =>
      prev && prev.id === prod.id ? { ...prev, ...patch } : prev
    );
    setEditingProduct((prev) =>
      prev && prev.id === prod.id ? { ...prev, ...patch } : prev
    );
    if (editingProduct && editingProduct.id === prod.id) {
      setProdForm((prev) => ({
        ...prev,
        ...(typeof nextAmazonRating === 'number' ? { amazonRating: nextAmazonRating } : {}),
        ...(nextAmazonCount > 0 ? { amazonReviewsCount: nextAmazonCount } : {}),
      }));
    }
  };

  const openCompactReviewImporterModal = async (
    prod: Product,
    prefillUrl: string = '',
    initialNotice: string | null = null
  ) => {
    setImportReviewsProduct(prod);
    setReviewImportUrlInput(prefillUrl);
    setReviewImportHtmlInput('');
    setReviewImportNotice(initialNotice);
    setReviewImportError(null);
    setLastReviewsImportSummary(null);
    setIsImportReviewsModalOpen(true);

    try {
      const existing = await reviewService.fetchProductReviews(prod.id, prod.title || prod.name);
      setExistingProductReviewsCount(existing.totalCount);
    } catch {
      const cached = reviewService.getProductReviews(prod.id);
      setExistingProductReviewsCount(cached.length);
    }
  };

  const handleImportReviewsButtonClick = async (prod: Product) => {
    if (!prod || !prod.id) return;

    // Step 1: Check if this product already has a saved Amazon URL or ASIN code in the database
    const resolvedAmazon = resolveAmazonUrlOrAsinFromProduct(prod, prodForm.sourceUrl);

    if (resolvedAmazon && resolvedAmazon.amazonUrl) {
      setIsAutoFetchingProductReviews(true);
      addToast(
        isKa
          ? `ნაპოვნია შენახული Amazon ბმული/ASIN (${resolvedAmazon.asin || 'Amazon'}). მიმდინარეობს შეფასებების ავტომატური წამოღება...`
          : `Found saved Amazon ${resolvedAmazon.asin ? `ASIN (${resolvedAmazon.asin})` : 'URL'}. Automatically fetching reviews in background...`,
        'info'
      );

      try {
        const response = await smartApiFetch('/api/import-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: resolvedAmazon.amazonUrl,
            reviewsOnly: true,
          }),
        });

        const resData: any = await response.json().catch(() => ({}));
        const fetchedReviews: ExtractedProductReview[] =
          response.ok && resData?.success && Array.isArray(resData?.data?.reviews)
            ? resData.data.reviews
            : [];
        const fetchedAmazonRating =
          typeof resData?.data?.amazonRating === 'number' && resData.data.amazonRating > 0
            ? resData.data.amazonRating
            : undefined;
        const fetchedAmazonCount =
          typeof resData?.data?.amazonReviewsCount === 'number' && resData.data.amazonReviewsCount > 0
            ? resData.data.amazonReviewsCount
            : undefined;

        if (fetchedReviews.length > 0) {
          rememberProductAmazonUrl(prod.id, resolvedAmazon.amazonUrl);
          const stats = await reviewService.saveImportedReviewsWithStats(
            prod.id,
            fetchedReviews,
            prod.title || prod.name
          );
          await syncImportedRatingToProduct(
            prod,
            { amazonRating: fetchedAmazonRating, amazonReviewsCount: fetchedAmazonCount },
            stats
          );

          if (stats.addedCount > 0) {
            addToast(
              isKa
                ? `წარმატებით დაემატა ${stats.addedCount} ახალი შეფასება პროდუქტს "${(prod.title || '').slice(0, 28)}..." (სულ: ${stats.totalCount})!`
                : `Automatically imported ${stats.addedCount} new customer review${stats.addedCount === 1 ? '' : 's'} for "${(prod.title || '').slice(0, 28)}..."${stats.duplicateCount > 0 ? ` (${stats.duplicateCount} duplicate${stats.duplicateCount === 1 ? '' : 's'} skipped)` : ''}! Total: ${stats.totalCount}.`,
              'success'
            );
            return;
          } else {
            // All auto-fetched reviews were already present; inform user and open compact modal in case they want to paste additional Ctrl+U HTML
            await openCompactReviewImporterModal(
              prod,
              resolvedAmazon.amazonUrl,
              isKa
                ? `ავტომატურად ნაპოვნი ${fetchedReviews.length} შეფასება უკვე დამატებულია ამ პროდუქტზე (დუბლიკატების გარეშე). დამატებითი შეფასებებისთვის შეგიძლიათ ჩასვათ Amazon-ის გვერდის HTML კოდი (Ctrl+U) ან სხვა ბმული.`
                : `All ${fetchedReviews.length} automatically fetched reviews are already saved on this product (no duplicates added). You can paste Amazon page HTML (Ctrl+U) or another Amazon link below to import more reviews.`
            );
            return;
          }
        }

        if (fetchedAmazonRating) {
          const existingStats = await reviewService.fetchProductReviews(prod.id, prod.title || prod.name);
          await syncImportedRatingToProduct(
            prod,
            { amazonRating: fetchedAmazonRating, amazonReviewsCount: fetchedAmazonCount },
            existingStats
          );
        }

        // Automatic fetching returned 0 reviews or was bot-blocked -> open compact fallback modal
        await openCompactReviewImporterModal(
          prod,
          resolvedAmazon.amazonUrl,
          isKa
            ? 'Amazon-იდან ავტომატურმა წამოღებამ შეფასებები ვერ დააბრუნა (ან ჩაირთო Captcha დაცვა). გთხოვთ ჩასვათ Amazon-ის გვერდის HTML კოდი (Ctrl+U) ან პირდაპირი Amazon ბმული ქვემოთ.'
            : 'Automatic background fetch could not retrieve reviews directly (Amazon bot verification or 0 reviews in response). Paste the Amazon product page HTML source code (Ctrl+U) or direct Amazon URL below.'
        );
      } catch {
        await openCompactReviewImporterModal(
          prod,
          resolvedAmazon.amazonUrl,
          isKa
            ? 'ავტომატური წამოღება ვერ მოხერხდა. გთხოვთ ჩასვათ Amazon-ის გვერდის HTML კოდი (Ctrl+U) ან Amazon-ის ბმული ქვემოთ.'
            : 'Automatic background fetch failed. Please paste the Amazon product page HTML source code (Ctrl+U) or direct Amazon product URL below.'
        );
      } finally {
        setIsAutoFetchingProductReviews(false);
      }
      return;
    }

    // Step 2: Product has no saved Amazon URL or ASIN -> immediately open compact modal
    await openCompactReviewImporterModal(prod, '');
  };

  const handleManualExtractAndSaveReviews = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!importReviewsProduct || !importReviewsProduct.id) return;

    const rawUrlField = reviewImportUrlInput.trim();
    const rawHtmlField = reviewImportHtmlInput.trim();

    if (!rawUrlField && !rawHtmlField) {
      setReviewImportError(
        isKa
          ? 'გთხოვთ ჩასვათ Amazon-ის პროდუქტის გვერდის HTML კოდი (Ctrl+U) ან პირდაპირი Amazon-ის ბმული.'
          : 'Please paste either the Amazon product page HTML source code (Ctrl+U) or a direct Amazon product URL.'
      );
      return;
    }

    setIsExtractingManualReviews(true);
    setReviewImportError(null);
    setLastReviewsImportSummary(null);

    try {
      // Smartly detect if the user pasted HTML into the URL field or a URL into the HTML field
      const urlFieldIsHtml = /<[a-z][\s\S]*>/i.test(rawUrlField) && rawUrlField.length > 200;
      const htmlFieldIsOnlyUrlOrAsin =
        rawHtmlField.length > 0 &&
        rawHtmlField.length < 300 &&
        !/<[a-z][\s\S]*>/i.test(rawHtmlField) &&
        Boolean(normalizeAmazonUrlOrAsinInput(rawHtmlField));

      const effectiveHtml = urlFieldIsHtml
        ? rawUrlField
        : htmlFieldIsOnlyUrlOrAsin
        ? ''
        : rawHtmlField;

      const effectiveUrlCandidate = urlFieldIsHtml
        ? ''
        : htmlFieldIsOnlyUrlOrAsin
        ? rawHtmlField
        : rawUrlField;

      const normalizedAmazonUrl = normalizeAmazonUrlOrAsinInput(effectiveUrlCandidate) || '';
      if (normalizedAmazonUrl) {
        rememberProductAmazonUrl(importReviewsProduct.id, normalizedAmazonUrl);
      }

      let extractedReviews: ExtractedProductReview[] = [];
      let extractedRatingSummary: { amazonRating?: number; amazonReviewsCount?: number } = {};

      // Case 1: HTML source code (Ctrl+U) was provided
      if (effectiveHtml) {
        // 1A: Extract overall Amazon star rating & total ratings count if present in HTML
        extractedRatingSummary = extractAmazonRatingSummaryFromHtml(effectiveHtml);

        // 1B: Client-side review extraction using the exact same Amazon review parser
        extractedReviews = extractReviewsOnlyFromHtml(effectiveHtml, normalizedAmazonUrl);

        // 1C: If client-side CSS/JSON-LD selectors found 0 reviews, try server fallback with compact review section HTML
        if (extractedReviews.length === 0) {
          const compactReviewSection =
            extractReviewSectionHtmlForAi(effectiveHtml) || effectiveHtml.slice(0, 14000);
          if (compactReviewSection.length > 60) {
            try {
              const apiRes = await smartApiFetch('/api/import-product', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  url: normalizedAmazonUrl || 'https://www.amazon.com/dp/B000000000',
                  html: compactReviewSection,
                  reviewSectionHtml: compactReviewSection,
                  reviewsOnly: true,
                }),
              });
              const apiData: any = await apiRes.json().catch(() => ({}));
              if (Array.isArray(apiData?.data?.reviews) && apiData.data.reviews.length > 0) {
                extractedReviews = apiData.data.reviews.slice(0, 10);
              }
              if (!extractedRatingSummary.amazonRating && typeof apiData?.data?.amazonRating === 'number') {
                extractedRatingSummary.amazonRating = apiData.data.amazonRating;
              }
              if (!extractedRatingSummary.amazonReviewsCount && typeof apiData?.data?.amazonReviewsCount === 'number') {
                extractedRatingSummary.amazonReviewsCount = apiData.data.amazonReviewsCount;
              }
            } catch {
              // Ignore server fallback failure if local already ran
            }
          }
        }

        if (extractedReviews.length === 0 && !extractedRatingSummary.amazonRating) {
          setReviewImportError(
            isKa
              ? 'ჩასმულ HTML კოდში შეფასებები ვერ მოიძებნა. დარწმუნდით, რომ Amazon-ის პროდუქტის გვერდზე დააჭირეთ Ctrl+U-ს და სრულად დააკოპირეთ კოდი (Ctrl+A, Ctrl+C).'
              : 'No customer reviews were found in the pasted HTML source. Make sure you opened the Amazon product page, pressed Ctrl+U, and copied the full page source (Ctrl+A, Ctrl+C).'
          );
          return;
        }
      } else {
        // Case 2: Only a direct Amazon URL (or ASIN) was provided
        if (!normalizedAmazonUrl) {
          setReviewImportError(
            isKa
              ? 'გთხოვთ შეიყვანოთ სწორი Amazon-ის პროდუქტის ბმული (amazon.com/dp/..., amzn.to/...) ან ჩასვათ გვერდის HTML კოდი (Ctrl+U).'
              : 'Please enter a valid Amazon product URL (e.g. https://www.amazon.com/dp/...) or paste the Amazon page HTML source code (Ctrl+U).'
          );
          return;
        }

        const response = await smartApiFetch('/api/import-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: normalizedAmazonUrl,
          }),
        });

        const resData: any = await response.json().catch(() => ({}));
        if (response.ok && resData?.success && resData?.data) {
          extractedReviews = Array.isArray(resData.data.reviews) ? resData.data.reviews : [];
          if (typeof resData.data.amazonRating === 'number' && resData.data.amazonRating > 0) {
            extractedRatingSummary.amazonRating = resData.data.amazonRating;
          }
          if (typeof resData.data.amazonReviewsCount === 'number' && resData.data.amazonReviewsCount > 0) {
            extractedRatingSummary.amazonReviewsCount = resData.data.amazonReviewsCount;
          }
        }

        if (extractedReviews.length === 0 && !extractedRatingSummary.amazonRating) {
          setReviewImportError(
            isKa
              ? 'Amazon-ის ბოტებისგან დაცვამ დაბლოკა პირდაპირი ბმულიდან წამოღება. გახსენით ეს Amazon გვერდი ბრაუზერში, დააჭირეთ Ctrl+U-ს, დააკოპირეთ კოდი (Ctrl+A, Ctrl+C) და ჩასვით ქვედა HTML ველში 100%-იანი იმპორტისთვის.'
              : 'Amazon bot protection blocked direct URL extraction (or returned 0 reviews). Open the Amazon product page in your browser, press Ctrl+U, copy all (Ctrl+A, Ctrl+C), and paste the HTML source code in the box below for instant 100% extraction.'
          );
          return;
        }
      }

      extractedReviews = extractedReviews.slice(0, 10);

      // Persist extracted reviews strictly to this specific product ID (capped at 10)
      const stats = await reviewService.saveImportedReviewsWithStats(
        importReviewsProduct.id,
        extractedReviews,
        importReviewsProduct.title || importReviewsProduct.name
      );

      await syncImportedRatingToProduct(importReviewsProduct, extractedRatingSummary, stats);

      const hasLegacyAmazon =
        (typeof importReviewsProduct.amazonRating === 'number' && importReviewsProduct.amazonRating > 0) ||
        (typeof importReviewsProduct.amazonReviewsCount === 'number' && importReviewsProduct.amazonReviewsCount > 0);
      const displayAvgRating =
        hasLegacyAmazon && extractedRatingSummary.amazonRating && extractedRatingSummary.amazonRating > 0
          ? extractedRatingSummary.amazonRating
          : stats.averageRating;

      setExistingProductReviewsCount(stats.totalCount);
      setLastReviewsImportSummary({
        addedCount: stats.addedCount,
        duplicateCount: stats.duplicateCount,
        totalCount: stats.totalCount,
        averageRating: displayAvgRating,
        amazonRating: hasLegacyAmazon ? extractedRatingSummary.amazonRating : undefined,
        amazonReviewsCount: hasLegacyAmazon ? extractedRatingSummary.amazonReviewsCount : undefined,
        reviews: extractedReviews,
      });
      setReviewImportHtmlInput('');

      if (stats.addedCount > 0) {
        addToast(
          isKa
            ? `წარმატებით დაემატა ${stats.addedCount} ახალი შეფასება პროდუქტს "${(importReviewsProduct.title || '').slice(0, 28)}..." (სულ: ${stats.totalCount})!`
            : `Imported ${stats.addedCount} new customer review${stats.addedCount === 1 ? '' : 's'} for "${(importReviewsProduct.title || '').slice(0, 28)}..."${stats.duplicateCount > 0 ? ` (${stats.duplicateCount} duplicate${stats.duplicateCount === 1 ? '' : 's'} skipped)` : ''}! Total: ${stats.totalCount}.`,
          'success'
        );
      } else if (extractedRatingSummary.amazonRating) {
        addToast(
          isKa
            ? `განახლდა Amazon რეიტინგი: ★ ${extractedRatingSummary.amazonRating.toFixed(1)}${extractedRatingSummary.amazonReviewsCount ? ` (${extractedRatingSummary.amazonReviewsCount.toLocaleString()} შეფასება)` : ''}`
            : `Synced Amazon rating ★ ${extractedRatingSummary.amazonRating.toFixed(1)}${extractedRatingSummary.amazonReviewsCount ? ` (${extractedRatingSummary.amazonReviewsCount.toLocaleString()} ratings)` : ''} to "${(importReviewsProduct.title || '').slice(0, 28)}..."!`,
          'success'
        );
      } else {
        addToast(
          isKa
            ? `ამოღებული ${extractedReviews.length} შეფასება უკვე არსებობს ამ პროდუქტზე (დუბლიკატები არ დამატებულა).`
            : `Extracted ${extractedReviews.length} review${extractedReviews.length === 1 ? '' : 's'} — all are already saved on this product (no duplicates added).`,
          'info'
        );
      }
    } catch (err: any) {
      setReviewImportError(
        err?.message ||
          (isKa ? 'შეფასებების ამოღება ვერ მოხერხდა.' : 'Failed to extract reviews from the provided source.')
      );
    } finally {
      setIsExtractingManualReviews(false);
    }
  };

  // Tracking Number & Order Notification Management Modal
  const [trackingModalOrder, setTrackingModalOrder] = useState<Order | null>(null);
  const [trackingForm, setTrackingForm] = useState({
    trackingNumber: '',
    carrier: 'Georgian Post',
    trackingUrl: '',
    status: 'Shipped' as Order['status'],
  });
  const [notifyOnDelivered, setNotifyOnDelivered] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dbuy_notify_on_delivered');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isSavingTracking, setIsSavingTracking] = useState(false);
  const [isResendingEmail, setIsResendingEmail] = useState(false);
  const [orderEmailFeedback, setOrderEmailFeedback] = useState<{
    orderId: string;
    type: 'success' | 'info' | 'error';
    message: string;
    timestamp: string;
  } | null>(null);

  const toggleNotifyOnDelivered = (nextVal: boolean) => {
    setNotifyOnDelivered(nextVal);
    try {
      localStorage.setItem('dbuy_notify_on_delivered', String(nextVal));
    } catch {}
  };

  const openTrackingModal = (order: Order) => {
    setTrackingModalOrder(order);
    setOrderEmailFeedback(null);
    setTrackingForm({
      trackingNumber: order.trackingNumber || '',
      carrier: order.carrier || 'Georgian Post',
      trackingUrl: order.trackingUrl || '',
      status: order.status === 'Processing' ? 'Shipped' : order.status,
    });
  };

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingModalOrder || isSavingTracking) return;
    setIsSavingTracking(true);
    try {
      const res = await updateOrderTracking(trackingModalOrder.id, {
        trackingNumber: trackingForm.trackingNumber,
        carrier: trackingForm.carrier,
        trackingUrl: trackingForm.trackingUrl,
        status: trackingForm.status,
        notifyOnDelivered,
      });

      const notif = res?.notification;
      if (notif?.sent) {
        setOrderEmailFeedback({
          orderId: trackingModalOrder.id,
          type: 'success',
          message: isKa
            ? `თრექინგის ელ-ფოსტა გაეგზავნა მომხმარებელს (${notif.to || trackingModalOrder.email})`
            : `Tracking email sent to customer (${notif.to || trackingModalOrder.email})`,
          timestamp: new Date().toLocaleTimeString(),
        });
        setTrackingModalOrder(null);
      } else if (notif?.triggered && !notif?.sent && notif?.error) {
        setOrderEmailFeedback({
          orderId: trackingModalOrder.id,
          type: 'error',
          message: `Tracking saved, but SMTP failed: ${notif.error}`,
          timestamp: new Date().toLocaleTimeString(),
        });
      } else if (notif?.skipped) {
        setOrderEmailFeedback({
          orderId: trackingModalOrder.id,
          type: 'info',
          message:
            notif.reason ||
            (isKa
              ? 'თრექინგი შენახულია (მომხმარებელს უკვე გაეგზავნა შეტყობინება)'
              : 'Tracking saved (customer already notified for this status)'),
          timestamp: new Date().toLocaleTimeString(),
        });
        setTrackingModalOrder(null);
      } else if (!res?.success && res?.error) {
        setOrderEmailFeedback({
          orderId: trackingModalOrder.id,
          type: 'error',
          message: res.error,
          timestamp: new Date().toLocaleTimeString(),
        });
      } else {
        setTrackingModalOrder(null);
      }
    } finally {
      setIsSavingTracking(false);
    }
  };

  const handleResendTrackingEmail = async () => {
    if (!trackingModalOrder || isResendingEmail) return;
    setIsResendingEmail(true);
    try {
      const res = await resendOrderTrackingEmail(trackingModalOrder.id, {
        trackingNumber: trackingForm.trackingNumber,
        carrier: trackingForm.carrier,
        trackingUrl: trackingForm.trackingUrl,
        status: trackingForm.status,
      });

      if (res.success && res.sent) {
        setTrackingModalOrder((prev) =>
          prev
            ? {
                ...prev,
                trackingNumber: trackingForm.trackingNumber,
                carrier: trackingForm.carrier,
                trackingUrl: trackingForm.trackingUrl,
                status: trackingForm.status,
                lastNotifiedStatus: res.lastNotifiedStatus ?? prev.lastNotifiedStatus,
                trackingNotifiedAt: res.trackingNotifiedAt ?? prev.trackingNotifiedAt,
              }
            : null
        );
        setOrderEmailFeedback({
          orderId: trackingModalOrder.id,
          type: 'success',
          message: isKa
            ? `თრექინგის ელ-ფოსტა ხელახლა გაეგზავნა (${res.to || trackingModalOrder.email})`
            : `Tracking email sent to customer (${res.to || trackingModalOrder.email})`,
          timestamp: new Date().toLocaleTimeString(),
        });
      } else {
        setOrderEmailFeedback({
          orderId: trackingModalOrder.id,
          type: 'error',
          message: res.error || 'Failed to resend tracking email via Zoho SMTP',
          timestamp: new Date().toLocaleTimeString(),
        });
      }
    } finally {
      setIsResendingEmail(false);
    }
  };

  const [imageInputMode, setImageInputMode] = useState<'upload' | 'url'>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [uploadedFileInfo, setUploadedFileInfo] = useState<{ name: string; size: string } | null>(null);
  const [newImageUrl, setNewImageUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [featuresTab, setFeaturesTab] = useState<'en' | 'ka'>('en');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [newVideoTitle, setNewVideoTitle] = useState('');
  const videoFileInputRef = useRef<HTMLInputElement>(null);

  const [prodForm, setProdForm] = useState({
    title: '',
    titleKa: '',
    customSlug: '',
    category: 'Electronics' as Product['category'],
    price: '' as unknown as number,
    origPrice: '' as unknown as number | undefined,
    stock: '' as unknown as number,
    badge: '',
    image: '',
    images: [] as string[],
    videos: [] as ProductVideo[],
    variants: [] as ProductVariant[],
    description: '',
    descriptionKa: '',
    features: ['', '', '', ''] as string[],
    featuresEn: ['', '', '', ''] as string[],
    featuresKa: ['', '', '', ''] as string[],
    sourcePlatform: '' as string,
    productOrigin: '' as '' | 'US' | 'CN',
    sourceUrl: '' as string,
    supplierPrice: undefined as number | undefined,
    specs: [] as string[],
    pendingReviews: [] as ExtractedProductReview[],
    amazonRating: undefined as number | undefined,
    amazonReviewsCount: undefined as number | undefined,
  });

  // Global Product Videos Handlers
  const handleAddYouTubeVideo = () => {
    if (!newVideoUrl.trim()) return;
    const url = newVideoUrl.trim();
    const newVideo: ProductVideo = {
      id: `vid-${Date.now()}`,
      type: 'youtube',
      url,
      title: newVideoTitle.trim() || 'Product Video',
    };
    setProdForm(prev => ({
      ...prev,
      videos: [...parseVideos(prev.videos), newVideo],
    }));
    setNewVideoUrl('');
    setNewVideoTitle('');
    addToast(isKa ? 'YouTube ვიდეო დაემატა!' : 'YouTube video added!', 'success');
  };

  const handleUploadVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    addToast(isKa ? `იტვირთება ვიდეო „${file.name}“ Cloudflare R2-ში...` : `Uploading video "${file.name}" to Cloudflare R2...`, 'info');
    try {
      const r2Url = await uploadImageToR2(file, prodForm.title || 'product-video');
      const newVideo: ProductVideo = {
        id: `vid-${Date.now()}`,
        type: 'upload',
        url: r2Url,
        title: file.name,
      };
      setProdForm(prev => ({
        ...prev,
        videos: [...parseVideos(prev.videos), newVideo],
      }));
      addToast(isKa ? 'ვიდეო ფაილი წარმატებით აიტვირთა R2-ში!' : 'Video file uploaded to R2 successfully!', 'success');
    } catch (err) {
      console.error('Video upload error:', err);
      addToast(isKa ? 'შეცდომა ვიდეოს ატვირთვისას' : 'Failed to upload video file', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleRemoveVideo = (index: number) => {
    setProdForm(prev => ({
      ...prev,
      videos: parseVideos(prev.videos).filter((_, i) => i !== index),
    }));
  };

  // Color & Size variants are handled via AdminVariantBuilder component
  const [isDetectingModalColors, setIsDetectingModalColors] = useState(false);

  const handleAutoDetectModalColors = async () => {
    const imgs = (prodForm.images || []).filter((u) => typeof u === 'string' && u.trim().length > 0);
    if (imgs.length === 0) return;
    setIsDetectingModalColors(true);
    try {
      const detected = await autoDetectColorVariantsFromImages(imgs, prodForm.title || 'Product');
      if (detected.length > 0) {
        setProdForm((prev) => ({
          ...prev,
          variants: mergeDetectedColorVariants(parseVariants(prev.variants), detected),
        }));
        addToast(
          isKa
            ? `სურათებიდან ავტომატურად ამოიცნო ${detected.length} ფერის ვარიანტი!`
            : `Auto-detected ${detected.length} color variants from photos!`,
          'success'
        );
      } else {
        addToast(
          isKa
            ? 'განსხვავებული ფერის ვარიანტები ვერ დადასტურდა (შესაძლოა ერთი ფერის პროდუქტია).'
            : 'No multiple color variants detected (single-color product).',
          'info'
        );
      }
    } catch (err) {
      console.warn('Modal color detection failed:', err);
    } finally {
      setIsDetectingModalColors(false);
    }
  };

  // Product catalog table search & filter
  const [productSearch, setProductSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [productSort, setProductSort] = useState<'default' | 'price_asc' | 'price_desc' | 'stock_desc' | 'stock_asc' | 'title_asc' | 'views_desc'>('default');

  // Admin Products Catalog Pagination (strictly 24 products per page across 174 total products)
  const ADMIN_PRODUCTS_PER_PAGE = 24;
  const [adminProductPage, setAdminProductPage] = useState<number>(1);

  // Real product views map synchronized across all pages & endpoints
  const [productViewsMap, setProductViewsMap] = useState<Record<string, number>>(() => {
    try {
      const cached = localStorage.getItem('dbuy_product_views_map');
      if (cached) return JSON.parse(cached);
    } catch {}
    return {};
  });

  const fetchProductViews = useCallback(async () => {
    try {
      const res = await fetch('/api/analytics');
      if (res.ok) {
        const data = await res.json();
        const map: Record<string, number> = {};
        if (data?.product_views && typeof data.product_views === 'object') {
          Object.assign(map, data.product_views);
        }
        if (data?.productViews && typeof data.productViews === 'object') {
          Object.assign(map, data.productViews);
        }
        if (Array.isArray(data?.topProducts)) {
          data.topProducts.forEach((tp: any) => {
            if (tp.id && typeof tp.views === 'number') {
              map[tp.id] = Math.max(map[tp.id] || 0, tp.views);
            }
          });
        }
        if (Object.keys(map).length > 0) {
          setProductViewsMap(prev => {
            const next = { ...prev, ...map };
            try {
              localStorage.setItem('dbuy_product_views_map', JSON.stringify(next));
            } catch {}
            return next;
          });
        }
      }
    } catch (e) {
      console.warn('Could not fetch product views map:', e);
    }
  }, []);

  // Fetch product views on mount and when navigating pagination or switching tabs
  useEffect(() => {
    fetchProductViews();
  }, [fetchProductViews, adminProductPage]);

  // Sync known view counts from products array into productViewsMap
  useEffect(() => {
    if (Array.isArray(products) && products.length > 0) {
      setProductViewsMap(prev => {
        let changed = false;
        const next = { ...prev };
        products.forEach(p => {
          const direct = Number(p.views ?? (p as any).view_count ?? (p as any).viewCount ?? 0);
          if (direct > 0 && (next[p.id] === undefined || direct > next[p.id])) {
            next[p.id] = direct;
            changed = true;
          }
        });
        if (changed) {
          try {
            localStorage.setItem('dbuy_product_views_map', JSON.stringify(next));
          } catch {}
          return next;
        }
        return prev;
      });
    }
  }, [products]);

  const getProductViews = useCallback((prod: Product | any): number => {
    if (!prod) return 0;
    const id = String(prod.id || '');
    const slug = String(prod.customSlug || prod.slug || '');
    const fromMap = productViewsMap[id] ?? (slug ? productViewsMap[slug] : undefined);
    const direct = Number(prod.views ?? prod.view_count ?? prod.viewCount ?? 0);
    if (typeof fromMap === 'number' && fromMap > 0) {
      return Math.max(fromMap, direct);
    }
    return direct;
  }, [productViewsMap]);

  // Orders table search & status filter
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | Order['status']>('all');

  // Theme Form State
  const [themeForm, setThemeForm] = useState<{
    announcementText: string;
    announcementVisible: boolean;
    primaryColor: string;
    typographyTheme: 'modern' | 'serif' | 'rounded' | 'industrial' | 'tech';
    heroTitle: string;
    heroSubtitle: string;
    eurRate: number;
    gelRate: number;
    logoStyle: LogoOptionId;
    instagramUrl: string;
    instagramVisible: boolean;
    frostThemeEnabled: boolean;
    frostParticlesEnabled: boolean;
  }>({
    announcementText: theme?.announcementText || '',
    announcementVisible: theme?.announcementVisible ?? true,
    primaryColor: theme?.primaryColor || '#2563eb',
    typographyTheme: theme?.typographyTheme || 'modern',
    heroTitle: theme?.heroTitle || '',
    heroSubtitle: theme?.heroSubtitle || '',
    eurRate: theme?.eurRate ?? 0.92,
    gelRate: theme?.gelRate ?? 2.78,
    logoStyle: (theme?.logoStyle as LogoOptionId) || 'bag-cart',
    instagramUrl: theme?.instagramUrl || 'https://www.instagram.com/dbuy.store/',
    instagramVisible: theme?.instagramVisible ?? true,
    frostThemeEnabled: theme?.frostThemeEnabled ?? true,
    frostParticlesEnabled: theme?.frostParticlesEnabled ?? true,
  });

  useEffect(() => {
    if (theme) {
      setThemeForm({
        announcementText: theme.announcementText || '',
        announcementVisible: theme.announcementVisible ?? true,
        primaryColor: theme.primaryColor || '#2563eb',
        typographyTheme: theme.typographyTheme || 'modern',
        heroTitle: theme.heroTitle || '',
        heroSubtitle: theme.heroSubtitle || '',
        eurRate: theme.eurRate ?? 0.92,
        gelRate: theme.gelRate ?? 2.78,
        logoStyle: (theme.logoStyle as LogoOptionId) || 'bag-cart',
        instagramUrl: theme.instagramUrl || 'https://www.instagram.com/dbuy.store/',
        instagramVisible: theme.instagramVisible ?? true,
        frostThemeEnabled: theme.frostThemeEnabled ?? true,
        frostParticlesEnabled: theme.frostParticlesEnabled ?? true,
      });
    }
  }, [theme]);

  // Billboard Management State
  const [isBillboardModalOpen, setIsBillboardModalOpen] = useState(false);
  const [showLogoModal, setShowLogoModal] = useState(false);
  const [editingBillboard, setEditingBillboard] = useState<BillboardSlide | null>(null);
  const [billboardImageMode, setBillboardImageMode] = useState<'upload' | 'url'>('url');
  const [billboardFile, setBillboardFile] = useState<File | null>(null);
  const billboardFileInputRef = useRef<HTMLInputElement>(null);

  // Drag-to-Pan Logic for Hero Banner Image Focal Point (object-position Y)
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [dragStartY, setDragStartY] = useState(0);
  const [dragStartPosY, setDragStartPosY] = useState(50);
  const imagePreviewContainerRef = useRef<HTMLDivElement>(null);

  const handleImageDragStart = (clientY: number) => {
    if (!billboardForm.image) return;
    setIsDraggingImage(true);
    setDragStartY(clientY);
    setDragStartPosY(billboardForm.image_position_y ?? 50);
  };

  const handleImageDragMove = (clientY: number) => {
    if (!isDraggingImage || !imagePreviewContainerRef.current) return;
    const deltaY = clientY - dragStartY;
    const containerHeight = imagePreviewContainerRef.current.clientHeight || 220;
    const newPosY = dragStartPosY - (deltaY / containerHeight) * 100;
    const clampedPos = Math.min(100, Math.max(0, Math.round(newPosY)));
    setBillboardForm(prev => ({ ...prev, image_position_y: clampedPos }));
  };

  const handleImageDragEnd = () => {
    setIsDraggingImage(false);
  };

  // Quick Full-Width Hero Slider Upload Form State (User Admin Panel)
  const [quickSlideTitle, setQuickSlideTitle] = useState('');
  const [quickSlideDesc, setQuickSlideDesc] = useState('');
  const [quickSlideImage, setQuickSlideImage] = useState('');
  const [quickSlideFile, setQuickSlideFile] = useState<File | null>(null);
  const [quickSlideProductId, setQuickSlideProductId] = useState('');
  const [isUploadingQuickSlide, setIsUploadingQuickSlide] = useState(false);
  const quickSlideFileInputRef = useRef<HTMLInputElement>(null);

  const handleQuickSlideImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQuickSlideFile(file);
    
    // Preview locally
    const reader = new FileReader();
    reader.onload = (ev) => {
      setQuickSlideImage(ev.target?.result as string);
    };
    reader.readAsDataURL(file);
    addToast(isKa ? 'სურათი მზადაა ასატვირთად!' : 'Image ready for upload!', 'info');
  };

  const handleQuickSlideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickSlideTitle.trim()) {
      addToast(isKa ? 'გთხოვთ მიუთითოთ სათაური' : 'Please provide a title', 'error');
      return;
    }
    if (!quickSlideDesc.trim()) {
      addToast(isKa ? 'გთხოვთ მიუთითოთ აღწერა' : 'Please provide a description', 'error');
      return;
    }
    if (!quickSlideImage) {
      addToast(isKa ? 'გთხოვთ ატვირთოთ ბანერის სურათი' : 'Please upload a banner image', 'error');
      return;
    }

    setIsUploadingQuickSlide(true);
    try {
      const matchedProd = quickSlideProductId ? products.find(p => p.id === quickSlideProductId) : null;
      
      const payload: any = {
        title: quickSlideTitle.trim(),
        titleKa: quickSlideTitle.trim(),
        subtitle: quickSlideDesc.trim(),
        subtitleKa: quickSlideDesc.trim(),
        bgGradient: 'from-slate-950 via-indigo-950 to-slate-900',
        priceTag: matchedProd ? formatPrice(matchedProd.price) : '$189.00',
        origPriceTag: matchedProd?.origPrice ? formatPrice(matchedProd.origPrice) : '',
        discountTag: matchedProd ? 'FEATURED DEAL' : 'EXCLUSIVE',
        buttonText: matchedProd ? `Shop ${matchedProd.title}` : 'Shop Now',
        buttonTextKa: matchedProd ? `ყიდვა ${matchedProd.titleKa || matchedProd.title}` : 'ყიდვა ახლავე',
        badge: matchedProd ? `${matchedProd.category.toUpperCase()} • ADVERTISED` : 'FEATURED EDIT',
        badgeKa: 'რეკლამირებული პროდუქტი',
        productId: quickSlideProductId || undefined,
        productSlug: matchedProd ? (getStoredCustomSlug(matchedProd) || generateCleanSlug(matchedProd.title)) : undefined,
        category: matchedProd?.category || 'tech',
        isActive: true,
      };

      if (quickSlideFile) {
        payload.file = quickSlideFile;
      }

      await (useStore() as any).addBillboardServer(payload);

      addToast(isKa ? 'სლაიდი წარმატებით დაემატა!' : 'Slide added successfully!', 'success');
      setQuickSlideTitle('');
      setQuickSlideDesc('');
      setQuickSlideImage('');
      setQuickSlideFile(null);
      if (quickSlideFileInputRef.current) {
        quickSlideFileInputRef.current.value = '';
      }
    } catch (err) {
      console.error(err);
      addToast(isKa ? 'სლაიდის დამატება ვერ მოხერხდა' : 'Failed to add slide', 'error');
    } finally {
      setIsUploadingQuickSlide(false);
    }
  };

  const [billboardForm, setBillboardForm] = useState<Omit<BillboardSlide, 'id'>>({
    title: '',
    titleKa: '',
    subtitle: '',
    subtitleKa: '',
    image: '',
    image_position_y: 50,
    bgImage: '',
    bgGradient: 'from-slate-950 via-indigo-950 to-slate-900',
    badge: 'Featured Deal',
    badgeKa: 'რჩეული პროდუქტი',
    discountTag: '-20% OFF',
    priceTag: '$49.99',
    origPriceTag: '$69.99',
    buttonText: 'Shop Now',
    buttonTextKa: 'შეძენა',
    productId: '',
    productSlug: '',
    category: 'tech',
    isActive: true,
  });

  const billboardGradients = [
    { label: 'Deep Indigo Space', value: 'from-slate-950 via-indigo-950 to-slate-900' },
    { label: 'Midnight Cyber Sky', value: 'from-slate-950 via-slate-900 to-sky-950' },
    { label: 'Emerald Forest Tech', value: 'from-slate-950 via-teal-950 to-slate-900' },
    { label: 'Royal Blue Pulse', value: 'from-slate-950 via-blue-950 to-slate-900' },
    { label: 'Dark Crimson Luxury', value: 'from-slate-950 via-rose-950 to-slate-900' },
    { label: 'Obsidian Pure Black', value: 'from-slate-950 via-slate-900 to-slate-950' },
  ];

  const handleOpenAddBillboard = () => {
    setEditingBillboard(null);
    setBillboardForm({
      title: 'New Featured Product Billboard',
      titleKa: 'ახალი რჩეული პროდუქტის ბილბორდი',
      subtitle: 'Discover high quality gear tailored for modern everyday convenience.',
      subtitleKa: 'აღმოაჩინეთ უმაღლესი ხარისხის პროდუქტები თქვენი ყოველდღიური კომფორტისთვის.',
      image: products[0]?.image || 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=80',
      image_position_y: 50,
      bgImage: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1920&q=80',
      bgGradient: 'from-slate-950 via-indigo-950 to-slate-900',
      badge: 'Featured Deal • 2026',
      badgeKa: 'ტოპ შეთავაზება • 2026',
      discountTag: '-25% OFF',
      priceTag: '$79.99',
      origPriceTag: '$99.99',
      buttonText: 'Shop Featured',
      buttonTextKa: 'პროდუქტის შეძენა',
      productId: products[0]?.id || '',
      category: 'tech',
      isActive: true,
    });
    setBillboardFile(null);
    setIsBillboardModalOpen(true);
  };

  const handleOpenEditBillboard = (slide: BillboardSlide) => {
    setEditingBillboard(slide);
    setBillboardForm({
      title: slide.title,
      titleKa: slide.titleKa || '',
      subtitle: slide.subtitle,
      subtitleKa: slide.subtitleKa || '',
      image: slide.image,
      image_position_y: slide.image_position_y ?? slide.imagePositionY ?? 50,
      bgImage: slide.bgImage || '',
      bgGradient: slide.bgGradient || 'from-slate-950 via-indigo-950 to-slate-900',
      badge: slide.badge || '',
      badgeKa: slide.badgeKa || '',
      discountTag: slide.discountTag || '',
      priceTag: slide.priceTag || '',
      origPriceTag: slide.origPriceTag || '',
      buttonText: slide.buttonText || 'Shop Now',
      buttonTextKa: slide.buttonTextKa || 'შეძენა',
      productId: slide.productId || '',
      productSlug: slide.productSlug || '',
      category: slide.category || 'tech',
      isActive: slide.isActive ?? true,
    });
    setBillboardFile(null);
    setIsBillboardModalOpen(true);
  };

  const handleAutoFillFromProduct = (prodId: string) => {
    const prod = products.find(p => p.id === prodId);
    if (!prod) return;
    setBillboardForm(prev => ({
      ...prev,
      productId: prod.id,
      productSlug: getStoredCustomSlug(prod) || generateCleanSlug(prod.title),
      title: prod.title,
      titleKa: prod.titleKa || prod.title,
      subtitle: prod.description,
      subtitleKa: prod.descriptionKa || prod.description,
      image: prod.image,
      category: prod.category,
      priceTag: `$${prod.price.toFixed(2)}`,
      origPriceTag: prod.origPrice ? `$${prod.origPrice.toFixed(2)}` : '',
      discountTag: prod.origPrice ? `-${Math.round((1 - prod.price/prod.origPrice)*100)}% OFF` : (prod.badge || ''),
      badge: prod.badge || 'Best Seller',
      badgeKa: prod.badge || 'რჩეული პროდუქტი',
      buttonText: `Shop ${prod.title.split(' ')[0]}`,
      buttonTextKa: 'პროდუქტის შეძენა',
    }));
    addToast(`Autofilled details from "${prod.title}"!`, 'info');
  };

  const handleSaveBillboardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!billboardForm.image.trim()) {
      addToast(isKa ? 'გთხოვთ მიუთითოთ ბილბორდის სურათი' : 'Please provide a billboard image', 'error');
      return;
    }
    if (!billboardForm.title.trim()) {
      addToast(isKa ? 'გთხოვთ მიუთითოთ ბილბორდის სათაური' : 'Please provide a billboard title', 'error');
      return;
    }

    if (editingBillboard) {
      updateBillboard(editingBillboard.id, { ...billboardForm, file: billboardFile } as any);
    } else {
      (useStore() as any).addBillboardServer({ ...billboardForm, file: billboardFile });
    }
    setIsBillboardModalOpen(false);
  };

  const processBillboardImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      addToast(isKa ? 'გთხოვთ ატვირთოთ ვალიდური სურათის ფაილი' : 'Please upload a valid image file', 'error');
      return;
    }
    setBillboardFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setBillboardForm(prev => ({ ...prev, image: ev.target?.result as string }));
    };
    reader.readAsDataURL(file);
    addToast(isKa ? 'ბილბორდის სურათი მზადაა ასატვირთად!' : 'Billboard image ready for upload!', 'success');
  };

  // Calculate Metrics
  const totalRevenueUSD = orders.reduce((sum, o) => sum + o.total, 0);
  const totalOrdersCount = orders.length;
  const totalProductsCount = Math.max(totalProducts || 0, products.length);
  const registeredCustomersCount = 1 + orders.length;

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const emailToUse = adminEmailInput.trim().toLowerCase();
    const success = loginUser(emailToUse, 'Administrator', pinInput);
    if (success) {
      setAuthError(false);
      setPinInput('');
      setAdminEmailInput('');
    } else {
      setAuthError(true);
      setPinInput('');
    }
  };

  const handlePasswordChangeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordInput !== confirmPasswordInput) {
      addToast(isKa ? 'ახალი პაროლები ერთმანეთს არ ემთხვევა!' : 'New passwords do not match!', 'error');
      return;
    }
    const success = changeAdminPassword(oldPasswordInput, newPasswordInput);
    if (success) {
      setOldPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
    }
  };

  const readImageAsBase64 = (file: File, maxW = 800, maxH = 800): Promise<string> => {
    return compressImageForUpload(file, Math.min(maxW, maxH), 0.78);
  };

  const processImageFiles = (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    const currentCount = prodForm.images.length;
    const availableSlots = 5 - currentCount;
    if (availableSlots <= 0) {
      addToast(isKa ? 'მაქსიმუმ 5 სურათია დაშვებული' : 'Maximum 5 images allowed per product', 'warning');
      return;
    }

    const filesToProcess = fileArray.slice(0, availableSlots);

    filesToProcess.forEach(async (file) => {
      if (!file.type.startsWith('image/')) return;
      try {
        addToast(
          isKa ? `იტვირთება „${file.name}“ Cloudflare R2-ში...` : `Uploading "${file.name}" to Cloudflare R2...`,
          'info'
        );
        const r2Url = await uploadImageToR2(file, prodForm.title || prodForm.name || 'product');
        appendProdImage(r2Url, file.name);
      } catch (err) {
        console.error('Error uploading product image to R2:', err);
        addToast(isKa ? 'შეცდომა სურათის R2-ში ატვირთვისას' : 'Error uploading image to Cloudflare R2', 'error');
      }
    });
  };

  const appendProdImage = (url: string, name?: string) => {
    setProdForm(prev => {
      const currentList = prev.images.length > 0 ? [...prev.images] : (prev.image ? [prev.image] : []);
      if (currentList.length >= 5) {
        addToast(isKa ? 'მაქსიმუმ 5 სურათია დაშვებული' : 'Maximum 5 images allowed', 'warning');
        return prev;
      }
      if (currentList.includes(url)) return prev;

      // If the list only contains a default Unsplash stock photo, replace it with the new custom image.
      // Otherwise, append the new image to the end of the list.
      const hasOnlyUnsplash = currentList.length === 1 && currentList[0].includes('unsplash.com');
      const updated = hasOnlyUnsplash ? [url] : [...currentList, url];

      return {
        ...prev,
        images: updated,
        image: updated[0] || url,
      };
    });

    if (name) {
      setUploadedFileInfo({ name, size: 'Ready' });
      addToast(
        isKa ? `სურათი „${name}“ დაემატა!` : `Image "${name}" added!`,
        'success'
      );
    }
  };

  const removeProdImage = (indexToRemove: number) => {
    setProdForm(prev => {
      const currentList = prev.images.length > 0 ? [...prev.images] : (prev.image ? [prev.image] : []);
      const updated = currentList.filter((_, idx) => idx !== indexToRemove);
      return {
        ...prev,
        images: updated,
        image: updated[0] || '',
      };
    });
  };

  const setPrimaryProdImage = (index: number) => {
    setProdForm(prev => {
      const currentList = prev.images.length > 0 ? [...prev.images] : (prev.image ? [prev.image] : []);
      if (index <= 0 || index >= currentList.length) return prev;
      const target = currentList[index];
      const rest = currentList.filter((_, i) => i !== index);
      const updated = [target, ...rest];

      return {
        ...prev,
        images: updated,
        image: updated[0],
      };
    });
    addToast(isKa ? 'მთავარი სურათი განახლდა' : 'Primary cover image updated', 'success');
  };

  const moveProdImage = (fromIndex: number, direction: 'left' | 'right') => {
    setProdForm(prev => {
      const currentList = prev.images.length > 0 ? [...prev.images] : (prev.image ? [prev.image] : []);
      const toIndex = direction === 'left' ? fromIndex - 1 : fromIndex + 1;
      if (toIndex < 0 || toIndex >= currentList.length) return prev;
      const updated = [...currentList];
      const temp = updated[fromIndex];
      updated[fromIndex] = updated[toIndex];
      updated[toIndex] = temp;

      return {
        ...prev,
        images: updated,
        image: updated[0] || prev.image,
      };
    });
  };

  const handleAddImageUrl = () => {
    if (!newImageUrl.trim()) return;
    if (!newImageUrl.startsWith('http://') && !newImageUrl.startsWith('https://')) {
      addToast(isKa ? 'გთხოვთ შეიყვანოთ სწორი ბმული (https://...)' : 'Please enter a valid URL (https://...)', 'warning');
      return;
    }
    appendProdImage(newImageUrl.trim());
    setNewImageUrl('');
  };

  // AI Product Ad Copywriter & Marketing Description Generator
  const [isGeneratingCopy, setIsGeneratingCopy] = useState(false);
  const [adTone, setAdTone] = useState<'high-converting' | 'tech' | 'luxury'>('high-converting');

  const handleGenerateAdCopy = async (fieldTarget: 'all' | 'descriptionEn' | 'descriptionKa' | 'features' = 'all') => {
    const currentTitle = prodForm.title?.trim() || prodForm.titleKa?.trim();
    if (!currentTitle && prodForm.images.length === 0) {
      addToast(
        isKa
          ? 'გთხოვთ შეიყვანოთ პროდუქტის სათაური ან ატვირთოთ სურათი სარეკლამო აღწერის დასაგენერირებლად'
          : 'Please enter a product title or upload an image to generate advertising copy',
        'warning'
      );
      return;
    }

    setIsGeneratingCopy(true);
    try {
      const result = await generateProductAdCopy({
        title: prodForm.title || '',
        titleKa: prodForm.titleKa || '',
        category: prodForm.category,
        price: prodForm.price,
        images: prodForm.images,
        tone: adTone,
        language: isKa ? 'ka' : 'both',
      });

      setProdForm(prev => {
        const next = { ...prev };
        if (fieldTarget === 'descriptionEn') {
          if (result.descriptionEn) next.description = result.descriptionEn;
        } else if (fieldTarget === 'descriptionKa') {
          if (result.descriptionKa) next.descriptionKa = result.descriptionKa;
        } else if (fieldTarget === 'features') {
          if (result.featuresEn && result.featuresEn.length > 0) {
            next.featuresEn = result.featuresEn.slice(0, 4);
          }
          if (result.featuresKa && result.featuresKa.length > 0) {
            next.featuresKa = result.featuresKa.slice(0, 4);
          }
          next.features = (isKa && next.featuresKa.length > 0) ? next.featuresKa : next.featuresEn;
        } else {
          // all
          if (result.descriptionEn) next.description = result.descriptionEn;
          if (result.descriptionKa) next.descriptionKa = result.descriptionKa;
          if (result.featuresEn && result.featuresEn.length > 0) {
            next.featuresEn = result.featuresEn.slice(0, 4);
          }
          if (result.featuresKa && result.featuresKa.length > 0) {
            next.featuresKa = result.featuresKa.slice(0, 4);
          }
          next.features = (isKa && next.featuresKa.length > 0) ? next.featuresKa : next.featuresEn;
          if (!prev.titleKa && result.titleKa) next.titleKa = result.titleKa;
          if (!prev.title && result.titleEn) next.title = result.titleEn;
          if (!prev.customSlug && result.customSlug) next.customSlug = result.customSlug;
          if (result.badge && (!prev.badge || prev.badge === 'New')) next.badge = result.badge;
        }
        return next;
      });

      addToast(
        isKa
          ? '✨ სარეკლამო აღწერა და მახასიათებლები წარმატებით ჩაისვა!'
          : '✨ High-converting ad copy and selling points generated & inserted!',
        'success'
      );
    } catch (err) {
      console.error('Ad copy generation error:', err);
      addToast(
        isKa ? 'აღწერის გენერირება ვერ მოხერხდა' : 'Failed to generate ad copy',
        'error'
      );
    } finally {
      setIsGeneratingCopy(false);
    }
  };

  // Vision AI Product Auto-Fill from Image
  const [isVisionGenerating, setIsVisionGenerating] = useState(false);

  const handleVisionAutoFill = async () => {
    const primaryImg = prodForm.images[0] || prodForm.image;
    if (!primaryImg) {
      addToast(
        isKa ? 'გთხოვთ ჯერ ატვირთოთ ან აირჩიოთ პროდუქტის სურათი' : 'Please upload or select a primary product image first',
        'warning'
      );
      return;
    }

    setIsVisionGenerating(true);
    try {
      const adminSlug = adminSecretSlug || localStorage.getItem('dbuy_admin_secret_slug') || 'dashboard';
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Slug': adminSlug,
        },
        body: JSON.stringify({
          image: primaryImg,
          title: prodForm.title || prodForm.titleKa || '',
        }),
      });

      if (!res.ok) {
        throw new Error(`Vision AI request failed with status ${res.status}`);
      }

      const json: any = await res.json();
      if (!json.success && !json.data) {
        throw new Error(json.error || 'Failed to generate product details from image');
      }

      const result = json.data || json;

      setProdForm(prev => {
        const titleEn = result.title || prev.title;
        const titleKa = result.titleKa || prev.titleKa || titleEn;
        const descEn = result.description || prev.description;
        const descKa = result.descriptionKa || prev.descriptionKa || descEn;
        const featsEn = Array.isArray(result.features) && result.features.length > 0
          ? result.features.slice(0, 4)
          : prev.featuresEn;
        const featsKa = Array.isArray(result.featuresKa) && result.featuresKa.length > 0
          ? result.featuresKa.slice(0, 4)
          : (Array.isArray(result.features) ? result.features.slice(0, 4) : prev.featuresKa);

        while (featsEn.length < 4) featsEn.push('');
        while (featsKa.length < 4) featsKa.push('');

        return {
          ...prev,
          title: titleEn,
          titleKa: titleKa,
          description: descEn,
          descriptionKa: descKa,
          featuresEn: featsEn,
          featuresKa: featsKa,
          features: isKa ? featsKa : featsEn,
          customSlug: prev.customSlug || generateCleanSlug(titleEn),
        };
      });

      addToast(
        isKa
          ? '✨ სურათის მიხედვით ავტომატურად შევსებულია სათაური, აღწერა და მახასიათებლები!'
          : '✨ Title, description, and features auto-filled from image via Vision AI!',
        'success'
      );
    } catch (err: any) {
      console.error('[VISION-AI-AUTOFILL-ERROR]', err);
      addToast(
        isKa ? 'სურათიდან მონაცემების შევსება ვერ მოხერხდა' : 'Failed to auto-fill details from image',
        'error'
      );
    } finally {
      setIsVisionGenerating(false);
    }
  };

  const handleAutoGenerateFeatures = (targetLang: 'en' | 'ka' = featuresTab) => {
    if (targetLang === 'en') {
      const generated = generateProductFeatures({
        title: prodForm.title || (isKa ? 'ახალი პროდუქტი' : 'New Product'),
        description: prodForm.description || '',
        category: prodForm.category,
        price: prodForm.price,
      }, 'en');

      setProdForm(prev => ({
        ...prev,
        featuresEn: generated.slice(0, 4),
        features: generated.slice(0, 4),
      }));

      addToast(isKa ? '4 ინგლისური მახასიათებელი დაგენერირდა!' : '4 English Key Features auto-generated!', 'success');
    } else {
      const generated = generateProductFeatures({
        title: prodForm.titleKa || prodForm.title || (isKa ? 'ახალი პროდუქტი' : 'New Product'),
        description: prodForm.descriptionKa || prodForm.description || '',
        category: prodForm.category,
        price: prodForm.price,
      }, 'ka');

      setProdForm(prev => ({
        ...prev,
        featuresKa: generated.slice(0, 4),
      }));

      addToast(isKa ? '4 ქართული მახასიათებელი დაგენერირდა!' : '4 Georgian Key Features auto-generated!', 'success');
    }
  };

  const handleFeatureChange = (index: number, value: string, lang: 'en' | 'ka' = featuresTab) => {
    setProdForm(prev => {
      if (lang === 'en') {
        const newFeats = [...(prev.featuresEn || ['', '', '', ''])];
        while (newFeats.length < 4) newFeats.push('');
        newFeats[index] = value;
        return { ...prev, featuresEn: newFeats, features: newFeats };
      } else {
        const newFeats = [...(prev.featuresKa || ['', '', '', ''])];
        while (newFeats.length < 4) newFeats.push('');
        newFeats[index] = value;
        return { ...prev, featuresKa: newFeats };
      }
    });
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processImageFiles(files);
    }
    // reset input so same file can be chosen again if removed
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processImageFiles(files);
    }
  };

  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setUploadedFileInfo(null);
    setImageInputMode('upload');
    setNewImageUrl('');

    setProdForm({
      title: '',
      titleKa: '',
      customSlug: '',
      category: 'Electronics',
      price: '' as unknown as number,
      origPrice: '' as unknown as number | undefined,
      stock: '' as unknown as number,
      badge: '',
      image: '',
      images: [],
      videos: [],
      variants: [],
      description: '',
      descriptionKa: '',
      features: ['', '', '', ''],
      featuresEn: ['', '', '', ''],
      featuresKa: ['', '', '', ''],
      sourcePlatform: '',
      productOrigin: '',
      sourceUrl: '',
      supplierPrice: undefined,
      specs: [],
      pendingReviews: [],
      amazonRating: undefined,
      amazonReviewsCount: undefined,
    });
    setFeaturesTab(isKa ? 'ka' : 'en');
    setIsProductModalOpen(true);
  };

  const handlePopulateFromScraper = (data: ScrapedProductData) => {
    setEditingProduct(null);
    setUploadedFileInfo(null);
    setImageInputMode('url');
    setNewImageUrl('');

    const normImages = (data.images || []).filter(Boolean);
    const coverImg = normImages[0] || '';
    const featuresList = [...(data.features || [])];
    while (featuresList.length < 4) {
      featuresList.push('');
    }

    setFeaturesTab('en'); // Strict English only! Never translate to Georgian

    const detectedOrigin = detectProductOrigin({
      sourcePlatform: data.marketplace,
      sourceUrl: data.sourceUrl,
    });
    const detectedPlatform =
      data.marketplace && data.marketplace !== 'unknown'
        ? data.marketplace
        : detectSourcePlatform({ sourceUrl: data.sourceUrl });

    const cleanTitle = stripAlibabaSuffix(data.title);

    setProdForm({
      title: cleanTitle,
      titleKa: '', // Strict rule 3: English only!
      customSlug: generateCleanSlug(cleanTitle),
      category: normalizeProductCategory(data.category, cleanTitle) as Product['category'],
      price: data.price || 49.99,
      origPrice: data.origPrice || (data.price ? Math.round(data.price * 1.25 * 100) / 100 : undefined),
      stock: 25,
      badge:
        data.marketplace === 'amazon'
          ? 'Amazon Top Pick'
          : data.marketplace === 'ebay'
          ? 'Official eBay Find'
          : data.marketplace === 'alibaba'
          ? 'Direct Factory Pick'
          : data.marketplace === 'aliexpress'
          ? 'Global Choice'
          : data.marketplace === 'temu'
          ? 'Trending Pick'
          : 'Featured',
      image: coverImg,
      images: normImages,
      videos: [],
      variants: Array.isArray(data.variants) ? data.variants.map((v, i) => normalizeVariantItem(v, i)) : [],
      description: data.description,
      descriptionKa: '', // Strict rule 3: English only!
      features: featuresList.slice(0, 4),
      featuresEn: featuresList.slice(0, 4),
      featuresKa: featuresList.slice(0, 4),
      sourcePlatform: detectedPlatform,
      productOrigin: detectedOrigin,
      sourceUrl: data.sourceUrl || '',
      supplierPrice:
        typeof data.supplierPrice === 'number' && data.supplierPrice > 0
          ? data.supplierPrice
          : data.price > 0
          ? data.price
          : undefined,
      specs: Array.isArray(data.specs) ? data.specs : [],
      pendingReviews: Array.isArray(data.reviews) ? data.reviews.slice(0, 10) : [],
      amazonRating: undefined,
      amazonReviewsCount: undefined,
    });

    setIsProductModalOpen(true);
  };

  const handleDirectSaveFromScraper = async (data: ScrapedProductData): Promise<boolean> => {
    const normImages = (data.images || []).filter(Boolean);
    const coverImg = normImages[0] || '';
    const featuresList = (data.features || []).filter(Boolean);

    const cleanTitle = stripAlibabaSuffix(data.title);
    const generatedId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const finalSlug = generateCleanSlug(cleanTitle);
    const detectedPlatform =
      data.marketplace && data.marketplace !== 'unknown'
        ? data.marketplace
        : detectSourcePlatform({ sourceUrl: data.sourceUrl });
    const detectedOrigin = detectProductOrigin({
      sourcePlatform: detectedPlatform,
      sourceUrl: data.sourceUrl,
    });
    const specsWithOrigin = Array.from(
      new Set([
        ...(Array.isArray(data.specs) ? data.specs : []),
        `source:${detectedPlatform}`,
        `origin:${detectedOrigin}`,
      ])
    );

    const importedReviews = Array.isArray(data.reviews) ? data.reviews.slice(0, 10) : [];
    const computedReviewsCount = importedReviews.length;
    const computedRating =
      importedReviews.length > 0
        ? Math.round((importedReviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / importedReviews.length) * 10) / 10
        : 0;

    const rawVariants = Array.isArray(data.variants)
      ? data.variants.map((v, i) => normalizeVariantItem(v, i))
      : [];

    let finalVariants = rawVariants;
    const needsAutoVision =
      normImages.length > 0 &&
      (rawVariants.length === 0 || rawVariants.every((v) => !v.imageUrl));
    if (needsAutoVision) {
      try {
        const autoDetected = await autoDetectColorVariantsFromImages(normImages, cleanTitle);
        if (autoDetected.length > 0) {
          finalVariants = mergeDetectedColorVariants(rawVariants, autoDetected);
        }
      } catch (visionErr) {
        console.warn('Direct save auto color detection skipped:', visionErr);
      }
    }

    const productPayload: Product = {
      id: generatedId,
      title: cleanTitle,
      titleKa: '',
      title_en: cleanTitle,
      title_ka: '',
      customSlug: finalSlug,
      category: normalizeProductCategory(data.category, cleanTitle) as Product['category'],
      price: data.price || 49.99,
      origPrice: data.origPrice || (data.price ? Math.round(data.price * 1.25 * 100) / 100 : undefined),
      stock: 50, // Increased default stock for imported items
      badge:
        data.marketplace === 'amazon'
          ? 'Amazon Top Pick'
          : data.marketplace === 'ebay'
          ? 'Official eBay Find'
          : data.marketplace === 'alibaba'
          ? 'Direct Factory Pick'
          : data.marketplace === 'aliexpress'
          ? 'Global Choice'
          : data.marketplace === 'temu'
          ? 'Trending Pick'
          : 'Featured',
      image: coverImg,
      images: normImages,
      videos: [],
      variants: finalVariants,
      description: data.description,
      descriptionKa: '',
      description_en: data.description,
      description_ka: '',
      features: featuresList,
      features_en: featuresList,
      features_ka: featuresList,
      sourcePlatform: detectedPlatform,
      productOrigin: detectedOrigin,
      sourceUrl: data.sourceUrl,
      specs: specsWithOrigin,
      metadata: {
        sourcePlatform: detectedPlatform,
        productOrigin: detectedOrigin,
        ...(data.sourceUrl ? { sourceUrl: data.sourceUrl } : {}),
      },
      isPublishedGlobally: true,
      publishedAt: new Date().toISOString(),
      rating: computedRating,
      reviewsCount: computedReviewsCount,
      views: 0,
    };

    try {
      // addProduct now handles immediate DB persistence with auth headers
      const success = await addProduct(productPayload);
      if (success) {
        const capturedSupplierPrice =
          typeof data.supplierPrice === 'number' && data.supplierPrice >= 0
            ? data.supplierPrice
            : data.price > 0
            ? data.price
            : null;
        void handleUpdateSupplierVaultEntry(generatedId, {
          source_url: data.sourceUrl || '',
          supplier_price: capturedSupplierPrice,
          source_platform: detectedPlatform,
        });
        if (importedReviews.length > 0) {
          await reviewService.saveImportedReviews(generatedId, importedReviews, data.title);
        }
        addToast(
          isKa 
            ? `პროდუქტი "${data.title.substring(0, 30)}..." წარმატებით დაემატა!${importedReviews.length > 0 ? ` (Imported ${importedReviews.length} customer reviews)` : ''}` 
            : importedReviews.length > 0
            ? `Product "${data.title.substring(0, 32)}..." saved! Imported ${importedReviews.length} customer review${importedReviews.length === 1 ? '' : 's'}.`
            : `Product "${data.title.substring(0, 35)}..." saved & published directly!`, 
          'success'
        );
        return true;
      }
    } catch (err: any) {
      addToast(err?.message || 'Failed to save imported product', 'error');
    }
    return false;
  };

  const handleOpenEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setUploadedFileInfo(prod.image?.startsWith('data:') ? { name: 'Uploaded Image', size: 'Local' } : null);
    setImageInputMode(prod.image?.startsWith('data:') ? 'upload' : 'url');
    setNewImageUrl('');

    const rawProdImages = parseImages(prod.images);
    const prodImages = rawProdImages.length > 0
      ? rawProdImages
      : (prod.image ? [prod.image] : []);

    const parsedVideos: ProductVideo[] = parseVideos(prod.videos);

    const parsedVariants: ProductVariant[] = parseVariants(prod.variants).map((v, i) =>
      normalizeVariantItem(
        {
          ...v,
          images: parseImages((v as any)?.images),
        },
        i
      )
    );

    const rawFeaturesEn = parseStringArray(prod.features_en);
    const rawFeaturesKa = parseStringArray(prod.features_ka);
    const rawFeatures = parseStringArray(prod.features);

    const prodFeaturesEn = rawFeaturesEn.length >= 3
      ? [...rawFeaturesEn.slice(0, 4)]
      : (rawFeatures.length >= 3 && !isGeorgianText(rawFeatures.join(' ')))
      ? [...rawFeatures.slice(0, 4)]
      : generateProductFeatures({
          title: prod.title_en || prod.title,
          description: prod.description_en || prod.description,
          category: prod.category,
          price: prod.price,
        }, 'en');

    while (prodFeaturesEn.length < 4) {
      prodFeaturesEn.push('');
    }

    const prodFeaturesKa = rawFeaturesKa.length >= 3
      ? [...rawFeaturesKa.slice(0, 4)]
      : (rawFeatures.length >= 3 && isGeorgianText(rawFeatures.join(' ')))
      ? [...rawFeatures.slice(0, 4)]
      : generateProductFeatures({
          title: prod.title_ka || prod.titleKa || prod.title,
          description: prod.description_ka || prod.descriptionKa || prod.description,
          category: prod.category,
          price: prod.price,
        }, 'ka');

    while (prodFeaturesKa.length < 4) {
      prodFeaturesKa.push('');
    }

    setFeaturesTab(isKa ? 'ka' : 'en');

    setProdForm({
      title: prod.title_en || prod.title,
      titleKa: prod.title_ka || prod.titleKa || '',
      customSlug: getStoredCustomSlug(prod),
      category: normalizeProductCategory(prod.category, prod.title),
      price: prod.price,
      origPrice: prod.origPrice || 0,
      stock: prod.stock,
      badge: resolveEffectiveProductBadge(prod, promotionConfig),
      image: prodImages[0] || prod.image,
      images: prodImages,
      videos: parsedVideos,
      variants: parsedVariants,
      description: prod.description_en || prod.description,
      descriptionKa: prod.description_ka || prod.descriptionKa || '',
      features: isKa ? prodFeaturesKa : prodFeaturesEn,
      featuresEn: prodFeaturesEn,
      featuresKa: prodFeaturesKa,
      sourcePlatform: prod.sourcePlatform || detectSourcePlatform(prod),
      productOrigin: prod.productOrigin || detectProductOrigin(prod),
      sourceUrl: prod.sourceUrl || supplierVault[prod.id]?.source_url || '',
      supplierPrice:
        supplierVault[prod.id]?.supplier_price !== null &&
        supplierVault[prod.id]?.supplier_price !== undefined
          ? supplierVault[prod.id]?.supplier_price ?? undefined
          : undefined,
      specs: Array.isArray(prod.specs) ? prod.specs : [],
      pendingReviews: [],
      amazonRating:
        typeof prod.amazonRating === 'number' && prod.amazonRating > 0
          ? prod.amazonRating
          : typeof prod.metadata?.amazonRating === 'number' && prod.metadata.amazonRating > 0
          ? prod.metadata.amazonRating
          : undefined,
      amazonReviewsCount:
        typeof prod.amazonReviewsCount === 'number' && prod.amazonReviewsCount > 0
          ? prod.amazonReviewsCount
          : typeof prod.metadata?.amazonReviewsCount === 'number' && prod.metadata.amazonReviewsCount > 0
          ? prod.metadata.amazonReviewsCount
          : undefined,
    });
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveTitle = stripAlibabaSuffix((prodForm.title || prodForm.titleKa || '').trim());
    if (!effectiveTitle) {
      addToast(isKa ? 'პროდუქტის სათაური აუცილებელია' : 'Product title is required', 'warning');
      return;
    }

    const finalSlug = prodForm.customSlug?.trim() || (editingProduct ? '' : generateCleanSlug(effectiveTitle));

    // Prepare valid images array ensuring persistent URLs (never insert stock/placeholder images)
    const validImages = (prodForm.images || [])
      .map(img => ensurePersistentAbsoluteUrl(img, ''))
      .filter(img => img.length > 0)
      .slice(0, 10);

    const fallbackSingleImg = ensurePersistentAbsoluteUrl(prodForm.image || '', '');
    const finalImages = validImages.length > 0
      ? validImages
      : fallbackSingleImg
      ? [fallbackSingleImg]
      : [];

    // Convert any remaining Base64 images to R2 URLs before saving
    const imagesToSave = (await Promise.all(finalImages.map(async (img) => {
      if (img.startsWith('data:')) {
        const mimeType = img.match(/^data:([a-zA-Z0-9-+/.]+);base64,/)?.[1] || 'image/webp';
        const byteCharacters = atob(img.split(',')[1]);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
        return await uploadImageToR2(blob, prodForm.title || 'product');
      }
      return img;
    }))).filter(Boolean);

    // Prepare 4 Key Features for English and Georgian
    let finalFeaturesEn = (prodForm.featuresEn || [])
      .map(f => (f || '').trim())
      .filter(f => f.length > 0);

    let finalFeaturesKa = (prodForm.featuresKa || [])
      .map(f => (f || '').trim())
      .filter(f => f.length > 0);

    const isNewHtmlImportedProduct = !editingProduct && Boolean(prodForm.sourceUrl || prodForm.sourcePlatform);

    // Auto-generate English features only if empty (never overwrite or pad individualized imported features with generic filler)
    if ((!isNewHtmlImportedProduct && finalFeaturesEn.length < 4) || finalFeaturesEn.length === 0) {
      const generatedEn = generateProductFeatures({
        title: prodForm.title || effectiveTitle,
        description: prodForm.description,
        category: prodForm.category,
        price: Number(prodForm.price) || 0,
      }, 'en');

      while (finalFeaturesEn.length < 4 && generatedEn.length > 0) {
        const nextFeat = generatedEn.shift();
        if (nextFeat && !finalFeaturesEn.includes(nextFeat)) {
          finalFeaturesEn.push(nextFeat);
        }
      }
    }

    // Auto-generate Georgian features if empty (reuse individualized English features on new English imports instead of generic filler)
    if (finalFeaturesKa.length === 0 && isNewHtmlImportedProduct && finalFeaturesEn.length > 0) {
      finalFeaturesKa = [...finalFeaturesEn];
    } else if ((!isNewHtmlImportedProduct && finalFeaturesKa.length < 4) || finalFeaturesKa.length === 0) {
      const generatedKa = generateProductFeatures({
        title: prodForm.titleKa || prodForm.title || effectiveTitle,
        description: prodForm.descriptionKa || prodForm.description,
        category: prodForm.category,
        price: Number(prodForm.price) || 0,
      }, 'ka');

      while (finalFeaturesKa.length < 4 && generatedKa.length > 0) {
        const nextFeat = generatedKa.shift();
        if (nextFeat && !finalFeaturesKa.includes(nextFeat)) {
          finalFeaturesKa.push(nextFeat);
        }
      }
    }

    const finalFeatures = (isKa && finalFeaturesKa.length > 0) ? finalFeaturesKa : (finalFeaturesEn.length > 0 ? finalFeaturesEn : finalFeaturesKa);

    const numPrice = Number(prodForm.price) || 0;
    const numOrigPrice = prodForm.origPrice !== '' && prodForm.origPrice !== undefined ? Number(prodForm.origPrice) : undefined;
    const numStock = prodForm.stock !== '' && prodForm.stock !== undefined ? Number(prodForm.stock) : 0;

    setIsSavingProduct(true);
    let success = false;
    const pendingReviews = Array.isArray(prodForm.pendingReviews) ? prodForm.pendingReviews.slice(0, 10) : [];
    const generatedNewId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const newReviewsCount = pendingReviews.length;
    const newRating =
      pendingReviews.length > 0
        ? Math.round((pendingReviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) / pendingReviews.length) * 10) / 10
        : 0;

    const existingAmazonRating =
      editingProduct && typeof editingProduct.amazonRating === 'number' && editingProduct.amazonRating > 0
        ? editingProduct.amazonRating
        : undefined;
    const existingAmazonCount =
      editingProduct && typeof editingProduct.amazonReviewsCount === 'number' && editingProduct.amazonReviewsCount > 0
        ? editingProduct.amazonReviewsCount
        : undefined;

    try {
      const mergedMetadata: Record<string, any> = {
        ...(editingProduct?.metadata && typeof editingProduct.metadata === 'object' ? editingProduct.metadata : {}),
        ...(prodForm.sourcePlatform || prodForm.productOrigin
          ? {
              sourcePlatform: prodForm.sourcePlatform || detectSourcePlatform({ badge: prodForm.badge, sourceUrl: prodForm.sourceUrl }),
              productOrigin: prodForm.productOrigin || detectProductOrigin({ sourcePlatform: prodForm.sourcePlatform, badge: prodForm.badge, sourceUrl: prodForm.sourceUrl }),
              ...(prodForm.sourceUrl ? { sourceUrl: prodForm.sourceUrl } : {}),
            }
          : {}),
        ...(typeof existingAmazonRating === 'number' ? { amazonRating: existingAmazonRating } : {}),
        ...(typeof existingAmazonCount === 'number' ? { amazonReviewsCount: existingAmazonCount } : {}),
      };

      const productPayload = {
        id: editingProduct ? editingProduct.id : generatedNewId,
        title: prodForm.title || prodForm.titleKa || 'Product',
        titleKa: prodForm.titleKa,
        title_en: prodForm.title || prodForm.titleKa || 'Product',
        title_ka: prodForm.titleKa,
        customSlug: finalSlug,
        category: prodForm.category,
        price: numPrice,
        origPrice: numOrigPrice,
        stock: numStock,
        badge: prodForm.badge || undefined,
        image: imagesToSave[0] || '',
        images: imagesToSave,
        videos: parseVideos(prodForm.videos),
        variants: parseVariants(prodForm.variants).map((v, i) => normalizeVariantItem(v, i)),
        description: prodForm.description || prodForm.descriptionKa,
        descriptionKa: prodForm.descriptionKa,
        description_en: prodForm.description,
        description_ka: prodForm.descriptionKa,
        features: finalFeatures.slice(0, 4),
        features_en: finalFeaturesEn.slice(0, 4),
        features_ka: finalFeaturesKa.slice(0, 4),
        ...(prodForm.sourcePlatform ? { sourcePlatform: prodForm.sourcePlatform } : {}),
        ...(prodForm.productOrigin ? { productOrigin: prodForm.productOrigin } : {}),
        ...(prodForm.sourceUrl ? { sourceUrl: prodForm.sourceUrl } : {}),
        ...(Array.isArray(prodForm.specs) && prodForm.specs.length > 0 ? { specs: prodForm.specs } : {}),
        ...(Object.keys(mergedMetadata).length > 0 ? { metadata: mergedMetadata } : {}),
        isPublishedGlobally: true,
        publishedAt: new Date().toISOString(),
        ...(typeof existingAmazonRating === 'number' ? { amazonRating: existingAmazonRating } : {}),
        ...(typeof existingAmazonCount === 'number' ? { amazonReviewsCount: existingAmazonCount } : {}),
        rating: editingProduct ? (typeof editingProduct.rating === 'number' ? editingProduct.rating : 0) : newRating,
        reviewsCount: editingProduct ? (typeof editingProduct.reviewsCount === 'number' ? editingProduct.reviewsCount : 0) : newReviewsCount,
        views: editingProduct ? (editingProduct.views || 0) : 0,
      };

      const adminSlug = adminSecretSlug || 
        localStorage.getItem('dbuy_admin_secret_slug') || 
        localStorage.getItem('admin_token') || 
        sessionStorage.getItem('admin_token') || 
        sessionStorage.getItem('admin_slug') || 
        localStorage.getItem('admin_slug') || 
        'dashboard';

      console.log('PAYLOAD:', productPayload);
      console.log('[BEARER TOKEN CHECK]: Bearer Token Header:', `Bearer ${adminSlug}`);

      if (editingProduct) {
        success = await updateProduct(productPayload);
      } else {
        success = await addProduct(productPayload);
        if (success && pendingReviews.length > 0) {
          await reviewService.saveImportedReviews(generatedNewId, pendingReviews, productPayload.title);
          addToast(
            `Imported ${pendingReviews.length} customer review${pendingReviews.length === 1 ? '' : 's'} for "${productPayload.title.substring(0, 30)}..."`,
            'success'
          );
        }
      }
      if (success) {
        const savedId = editingProduct ? editingProduct.id : generatedNewId;
        setSingleProductBadge(savedId, prodForm.badge || '');
        if (prodForm.sourceUrl || typeof prodForm.supplierPrice === 'number') {
          void handleUpdateSupplierVaultEntry(savedId, {
            ...(prodForm.sourceUrl ? { source_url: prodForm.sourceUrl } : {}),
            ...(typeof prodForm.supplierPrice === 'number' && Number.isFinite(prodForm.supplierPrice)
              ? { supplier_price: prodForm.supplierPrice }
              : {}),
            ...(prodForm.sourcePlatform ? { source_platform: prodForm.sourcePlatform } : {}),
          });
        }
      }
      console.log('[PRODUCT SAVE RESULT]: success =', success);
    } catch (err: any) {
      console.error('Error in handleSaveProduct:', err);
      alert('Save failed: ' + err.message);
    } finally {
      setIsSavingProduct(false);
    }

    if (success) {
      setIsProductModalOpen(false);
      setEditingProduct(null);
      setUploadedFileInfo(null);
      setProdForm({
        title: '',
        titleKa: '',
        customSlug: '',
        category: 'Electronics',
        price: '' as unknown as number,
        origPrice: '' as unknown as number | undefined,
        stock: '' as unknown as number,
        badge: '',
        image: '',
        images: [],
        videos: [],
        variants: [],
        description: '',
        descriptionKa: '',
        features: ['', '', '', ''],
        featuresEn: ['', '', '', ''],
        featuresKa: ['', '', '', ''],
        sourcePlatform: '',
        productOrigin: '',
        sourceUrl: '',
        supplierPrice: undefined,
        specs: [],
        pendingReviews: [],
        amazonRating: undefined,
        amazonReviewsCount: undefined,
      });
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm(isKa ? 'დარწმუნებული ხართ, რომ გსურთ პროდუქტის წაშლა?' : 'Are you sure you want to delete this product?')) {
      return;
    }
    // Delete immediately in local state and store context
    deleteProduct(id);
    try {
      const adminSlug = adminSecretSlug || 
        localStorage.getItem('dbuy_admin_secret_slug') || 
        localStorage.getItem('admin_token') || 
        sessionStorage.getItem('admin_token') || 
        sessionStorage.getItem('admin_slug') || 
        localStorage.getItem('admin_slug') || 
        'dashboard';

      await fetch(`/api/products?id=${id}`, {
        method: 'DELETE',
        headers: {
          'X-Admin-Slug': adminSlug,
          'Authorization': `Bearer ${adminSlug}`,
          'x-admin-key': adminSlug
        }
      });
    } catch (err: any) {
      console.warn('API delete notice:', err);
    }
  };

  const handleDuplicateProduct = async (duplicated: any) => {
    try {
      const uniqueId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const payload = { ...duplicated, id: uniqueId };

      const adminSlug = adminSecretSlug || 
        localStorage.getItem('dbuy_admin_secret_slug') || 
        localStorage.getItem('admin_token') || 
        sessionStorage.getItem('admin_token') || 
        sessionStorage.getItem('admin_slug') || 
        localStorage.getItem('admin_slug') || 
        'dashboard';

      const res = await fetch('/api/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Slug': adminSlug,
          'Authorization': `Bearer ${adminSlug}`,
          'x-admin-key': adminSlug
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(errorText || 'Server responded with status ' + res.status);
      }
      const json: any = await res.json();
      if (json && json.success === false) {
        throw new Error(json.error || 'Response indicated failure');
      }
      await addProduct(payload);
    } catch (err: any) {
      alert('Duplicate failed: ' + err.message);
    }
  };

  const handleSaveTheme = async () => {
    await updateTheme(themeForm);
    addToast(
      isKa
        ? 'საიტის თემა და დიზაინი წარმატებით შეინახა და გავრცელდა ყველა მოწყობილობაზე!'
        : 'Store visual design saved and broadcast live to all devices!',
      'success'
    );
  };

  // Filtered & sorted products in admin table
  const filteredProducts = products.filter(p => {
    if (
      categoryFilter !== 'all' &&
      normalizeProductCategory(p.category, p.title) !== categoryFilter &&
      p.category !== categoryFilter &&
      !matchesCategory(p, categoryFilter)
    ) {
      return false;
    }
    if (productSearch.trim()) {
      const q = productSearch.toLowerCase();
      const matchTitle = p.title.toLowerCase().includes(q);
      const matchTitleKa = p.titleKa?.toLowerCase().includes(q);
      const matchId = String(p.id).toLowerCase().includes(q);
      const matchBadge = p.badge?.toLowerCase().includes(q);
      if (!matchTitle && !matchTitleKa && !matchId && !matchBadge) return false;
    }
    if (stockFilter === 'in_stock' && p.stock <= 0) return false;
    if (stockFilter === 'low_stock' && (p.stock <= 0 || p.stock > 5)) return false;
    if (stockFilter === 'out_of_stock' && p.stock > 0) return false;
    return true;
  }).sort((a, b) => {
    if (productSort === 'price_asc') return a.price - b.price;
    if (productSort === 'price_desc') return b.price - a.price;
    if (productSort === 'stock_desc') return b.stock - a.stock;
    if (productSort === 'stock_asc') return a.stock - b.stock;
    if (productSort === 'title_asc') return a.title.localeCompare(b.title);
    if (productSort === 'views_desc') return getProductViews(b) - getProductViews(a);
    return 0;
  });

  // Reset pagination to page 1 whenever filters or search query changes
  useEffect(() => {
    setAdminProductPage(1);
  }, [productSearch, categoryFilter, stockFilter, productSort]);

  const totalAdminPages = Math.max(1, Math.ceil(filteredProducts.length / ADMIN_PRODUCTS_PER_PAGE));

  const paginatedAdminProducts = React.useMemo(() => {
    const safePage = Math.min(Math.max(1, adminProductPage), totalAdminPages);
    const start = (safePage - 1) * ADMIN_PRODUCTS_PER_PAGE;
    return filteredProducts.slice(start, start + ADMIN_PRODUCTS_PER_PAGE);
  }, [filteredProducts, adminProductPage, totalAdminPages]);

  // Filtered orders in admin table
  const filteredOrders = orders.filter(o => {
    if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase();
      const matchId = o.id.toLowerCase().includes(q);
      const matchCust = o.customerName.toLowerCase().includes(q);
      const matchEmail = o.email.toLowerCase().includes(q);
      const matchTrack = (o.trackingNumber || '').toLowerCase().includes(q);
      if (!matchId && !matchCust && !matchEmail && !matchTrack) return false;
    }
    return true;
  });

  // Preset image choices
  const presetImages = [
    { label: 'Smart Bottle', url: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80' },
    { label: 'Keyboard', url: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=800&q=80' },
    { label: 'Fitness Band', url: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=800&q=80' },
    { label: 'Microphone', url: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80' },
    { label: 'Flashlight', url: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80' },
    { label: 'Headphones', url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80' },
  ];

  // 1. Gate if not authenticated as admin
  if (!isAdmin) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white transition-colors">
        <div className="w-full max-w-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl p-8 shadow-2xl space-y-6 text-center">
          <div className="inline-flex p-4 rounded-2xl bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              {isKa ? 'ადმინისტრატორის ავტორიზაცია' : 'Administrator Authorization'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isKa 
                ? 'ადმინ პანელზე წვდომა დაცულია. შეიყვანეთ ავტორიზაციის მონაცემები.' 
                : 'Admin panel access is protected. Please enter your administrator credentials.'}
            </p>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isKa ? 'ადმინისტრატორის ელ-ფოსტა' : 'Administrator Email'}
              </label>
              <input type="email"
                required
                autoComplete="username"
                value={adminEmailInput}
                onChange={e => {
                  setAdminEmailInput(e.target.value);
                  setAuthError(false);
                }}
                placeholder={isKa ? 'შეიყვანეთ ელ-ფოსტა...' : 'Enter administrator email...'}
                className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isKa ? 'ადმინისტრატორის პაროლი' : 'Admin Password'}
              </label>
              <div className="relative">
                <input type={showPinPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={pinInput ?? ''}
                  onMouseDown={e => {
                    (e.target as HTMLInputElement).placeholder = "";
                  }}
                  onFocus={e => {
                    (e.target as HTMLInputElement).placeholder = "";
                    e.target.select();
                  }}
                  onClick={e => {
                    (e.target as HTMLInputElement).placeholder = "";
                    (e.target as HTMLInputElement).select();
                  }}
                  onBlur={e => {
                    (e.target as HTMLInputElement).placeholder = isKa ? 'შეიყვანეთ პაროლი...' : 'Enter password...';
                  }}
                  onChange={e => {
                    setPinInput(e.target.value);
                    setAuthError(false);
                  }}
                  placeholder={isKa ? 'შეიყვანეთ პაროლი...' : 'Enter password...'}
                  className="w-full pl-4 pr-16 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:transition-opacity focus:placeholder:opacity-0 focus:placeholder:text-transparent"
                />
                <div className="absolute right-2.5 top-2.5 flex items-center space-x-1">
                  {pinInput.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPinInput('')}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title={isKa ? 'გასუფთავება' : 'Clear'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPinPassword(!showPinPassword)}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title={showPinPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPinPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              {authError && (
                <p className="text-xs text-red-500 dark:text-red-400 font-medium mt-1.5">
                  {isKa ? 'ელ-ფოსტა ან პაროლი არასწორია! გთხოვთ სცადოთ თავიდან.' : 'Invalid email or password! Please try again.'}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition-colors flex items-center justify-center space-x-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>{isKa ? 'ადმინ პანელში შესვლა' : 'Sign in to Admin Panel'}</span>
            </button>
          </form>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-700/80">
            <button
              onClick={() => setCurrentPage('home')}
              className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              {isKa ? '← მაღაზიის მთავარ გვერდზე დაბრუნება' : '← Return to Store Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Authenticated Admin Dashboard
  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-16 transition-colors">
      {/* Top Admin Header */}
      <div className="bg-slate-900 text-white border-b border-slate-800 shadow-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <BrandLogo size="sm" variant="dark" showText={false} />
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-medium text-slate-400">DBUY</span>
                <span className="text-slate-600 dark:text-slate-300">/</span>
                <h1 className="text-sm font-bold text-white tracking-tight">
                  {isKa ? 'ადმინის მართვის ცენტრი' : 'Command Center'}
                </h1>
              </div>
              <div className="flex items-center space-x-2 mt-0.5">
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{isKa ? 'ცოცხალი სისტემა' : 'Production Live'}</span>
                </span>
                <span className="hidden sm:inline-flex items-center text-[10px] text-slate-400 space-x-1">
                  <Truck className="w-3 h-3 text-blue-400" />
                  <span>Georgian Post</span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-3">
            <button
              onClick={handleOpenAddProduct}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isKa ? 'პროდუქტის დამატება' : 'Add Product'}</span>
            </button>



            <a
              href="/api/download-zip"
              download="dbuy-store-project.zip"
              className="px-3 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 text-xs font-semibold flex items-center space-x-1.5 border border-emerald-700/50 transition-colors cursor-pointer"
              title={isKa ? 'მთელი საიტის ZIP ფაილად ჩამოტვირთვა' : 'Download full site project as ZIP archive'}
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden lg:inline">{isKa ? 'ZIP გადმოწერა' : 'Export ZIP'}</span>
            </a>

            <button
              onClick={() => setCurrentPage('home')}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-1.5 border border-slate-700 transition-colors cursor-pointer"
              title="Open customer storefront"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">Storefront</span>
            </button>

            {/* Admin Profile & Logout */}
            <div className="flex items-center pl-2 border-l border-slate-800 space-x-2">
              <div className="hidden xl:flex flex-col text-right">
                <span className="text-[11px] font-bold text-slate-200 leading-none">Lasha Arsiashvili</span>
                <span className="text-[9px] text-slate-400 leading-tight">Master Admin</span>
              </div>
              <button
                onClick={() => {
                  logoutUser();
                  setCurrentPage('home');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-semibold border border-red-500/20 transition-colors cursor-pointer flex items-center space-x-1"
                title="Lock / Logout from Admin Panel"
              >
                <Lock className="w-3 h-3 text-red-400" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 pt-6 space-y-6">
        
        {/* Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Revenue */}
          <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-md transition-all flex items-center space-x-3.5">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Revenue</p>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">{formatPrice(totalRevenueUSD)}</h3>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center space-x-1 mt-0.5">
                <TrendingUp className="w-3 h-3" />
                <span>Verified Orders</span>
              </p>
            </div>
          </div>

          {/* Orders */}
          <div 
            onClick={() => setActiveTab('orders')}
            className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs hover:border-blue-400 hover:shadow-md transition-all flex items-center space-x-3.5 cursor-pointer group"
          >
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shrink-0 group-hover:scale-105 transition-transform">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Orders Placed</p>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">{totalOrdersCount}</h3>
              <p className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold mt-0.5 group-hover:underline">
                {orders.filter(o => o.status === 'Processing').length} pending fulfillment
              </p>
            </div>
          </div>

          {/* Products & Inventory Health */}
          <div 
            onClick={() => setActiveTab('products')}
            className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex items-center space-x-3.5 cursor-pointer hover:border-amber-400 hover:shadow-md transition-all group"
          >
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 shrink-0 group-hover:scale-105 transition-transform">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                {isKa ? 'პროდუქტების კატალოგი' : 'Catalog Products'}
              </p>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">{totalProductsCount}</h3>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                {products.filter(p => p.stock > 0).length} In Stock
              </p>
            </div>
          </div>
        </div>

        {/* Tab Navigation - Modern Segmented Control with Wrapping */}
        <div className="bg-slate-200/75 dark:bg-slate-900 p-1.5 rounded-2xl flex flex-wrap items-center gap-1.5 border border-slate-300/60 dark:border-slate-800 shadow-xs">
          <button
            onClick={() => setActiveTab('homepage')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'homepage'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'მთავარი გვერდი (Hero & კატეგორიები)' : 'Homepage (Hero Slider & Categories)'}</span>
          </button>

          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'analytics'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'ტრაფიკი & ანალიტიკა' : 'Traffic & Analytics'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'analytics' ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {analyticsData.totalVisitorsToday}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('products')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'products'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'პროდუქტების კატალოგი' : 'Products Catalog'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'products' ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {totalProductsCount}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('descriptions')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'descriptions'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'აღწერები (Descriptions)' : 'Descriptions Studio'}</span>
          </button>

          <button
            onClick={() => setActiveTab('promotions')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'promotions'
                ? 'bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-400 shadow-sm border border-rose-200/80 dark:border-rose-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Tag className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>{isKa ? 'აქციები / სეილები' : 'Sales / Promotions'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
              activeTab === 'promotions' ? 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {products.filter(p => Boolean(resolveEffectiveProductBadge(p, promotionConfig))).length}/{products.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('theme')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'theme'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'ვიზუალური თემა' : 'Theme & Styles'}</span>
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'orders'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'შეკვეთები' : 'Orders'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'orders' ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {orders.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'users'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'იუზერები' : 'Users'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'users' ? 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {usersLoading && !usersHydrated ? '…' : registeredUsers.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('security')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'security'
                ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 shadow-sm border border-amber-200/80 dark:border-amber-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-amber-800 dark:hover:text-amber-300 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>{isKa ? 'უსაფრთხოება' : 'Security'}</span>
          </button>

          <button
            onClick={() => setActiveTab('messages')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'messages'
                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isKa ? 'შეტყობინებები & Zoho Email' : 'Messages & Zoho Email'}</span>
            {contactMessages.filter(m => m.status === 'unread').length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-red-500 text-white animate-pulse">
                {contactMessages.filter(m => m.status === 'unread').length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'reviews'
                ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 shadow-sm border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
          >
            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
            <span>{isKa ? 'შეფასებები' : 'Reviews'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'reviews' ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {reviewService.getAllReviews().length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('supplier_vault')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 shrink-0 ${
              activeTab === 'supplier_vault'
                ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm border border-emerald-200/80 dark:border-emerald-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-white/50 dark:hover:bg-slate-800/50'
            }`}
            title={isKa ? 'Supplier Vault & მოგების კალკულატორი' : `${linkedVaultCount} linked source URLs out of ${products.length} synced products`}
          >
            <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{isKa ? 'Supplier Vault & მოგება' : 'Supplier Vault'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'supplier_vault'
                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {linkedVaultCount}/{products.length}
            </span>
          </button>
        </div>

        {/* TAB: HOMEPAGE (HERO SLIDER & FEATURED CATEGORIES) */}
        {activeTab === 'homepage' && <AdminHomepageManager />}

        {/* TAB 0: TRAFFIC & COUNTRY ANALYTICS */}
        {activeTab === 'analytics' && <AdminAnalytics />}
        {activeTab === 'descriptions' && <AdminDescriptionsTab isKa={isKa} />}
        {activeTab === 'promotions' && <AdminPromotionsTab isKa={isKa} />}
        {activeTab === 'theme' && <ThemeCustomizer />}

        {/* TAB 1: PRODUCTS CATALOG */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            {/* 1-Click Amazon & eBay URL Importer Module */}
            <ProductUrlImporter
              onPopulateForm={handlePopulateFromScraper}
              onDirectSave={handleDirectSaveFromScraper}
              isKa={isKa}
              formatPrice={formatPrice}
              addToast={addToast}
            />

            {/* Inventory Overview Ribbon (Shopify Style) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'სულ პროდუქტი' : 'Total Listed'}
                  </span>
                  <p className="text-lg font-black text-slate-900 dark:text-white leading-tight">{totalProductsCount}</p>
                </div>
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Package className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'მარაგშია' : 'In Stock'}
                  </span>
                  <p className="text-lg font-black text-emerald-600 leading-tight">
                    {products.filter(p => p.stock > 0).length}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'მწირი მარაგი (≤5)' : 'Low Stock (≤5)'}
                  </span>
                  <p className="text-lg font-black text-amber-600 leading-tight">
                    {products.filter(p => p.stock > 0 && p.stock <= 5).length}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'მარაგის ჯამი' : 'Inventory Value'}
                  </span>
                  <p className="text-lg font-black text-slate-900 dark:text-white leading-tight">
                    {formatPrice(products.reduce((sum, p) => sum + (p.price * (p.stock || 0)), 0))}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
              {/* Action & Filter Bar */}
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3.5">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  {/* Search Input with Clear Button */}
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <input type="text"
                      value={productSearch}
                      onChange={e => setProductSearch(e.target.value)}
                      placeholder={isKa ? 'ძიება: სახელი, ID, ბეიჯი...' : 'Search title, ID, badge...'}
                      className="w-full pl-8.5 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                    {productSearch && (
                      <button
                        type="button"
                        onClick={() => setProductSearch('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:text-slate-300 dark:hover:text-slate-200 cursor-pointer"
                        title="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Category Filter */}
                  <select
                    value={categoryFilter}
                    onChange={e => setCategoryFilter(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden cursor-pointer"
                  >
                    <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'ყველა კატეგორია' : 'All Categories'}</option>
                    {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        {cat}
                      </option>
                    ))}
                  </select>

                  {/* Stock Status Filter */}
                  <select
                    value={stockFilter}
                    onChange={e => setStockFilter(e.target.value as typeof stockFilter)}
                    className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden cursor-pointer"
                  >
                    <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'სრული მარაგი' : 'All Stock Status'}</option>
                    <option value="in_stock" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'მარაგშია (>0)' : 'In Stock (>0)'}</option>
                    <option value="low_stock" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'მწირი მარაგი (≤5)' : 'Low Stock (≤5)'}</option>
                    <option value="out_of_stock" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'გამოლეულია (0)' : 'Out of Stock (0)'}</option>
                  </select>

                  {/* Sort Order */}
                  <select
                    value={productSort}
                    onChange={e => setProductSort(e.target.value as typeof productSort)}
                    className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden cursor-pointer"
                  >
                    <option value="default" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'დალაგება: სტანდარტული' : 'Sort: Default'}</option>
                    <option value="price_asc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'ფასი: ზრდადი' : 'Price: Low to High'}</option>
                    <option value="price_desc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'ფასი: კლებადი' : 'Price: High to Low'}</option>
                    <option value="stock_desc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'მარაგი: მაღალი' : 'Stock: High to Low'}</option>
                    <option value="stock_asc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'მარაგი: დაბალი' : 'Stock: Low to High'}</option>
                    <option value="title_asc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'სახელი: A-Z' : 'Title: A to Z'}</option>
                    <option value="views_desc" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">{isKa ? 'ნახვები: კლებადი' : 'Views: High to Low'}</option>
                  </select>
                </div>

                {/* Right Action Buttons */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleOpenKlingStudio(null)}
                    className="px-3 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:opacity-95 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
                    title={isKa ? 'Kling AI 9:16 ვიდეო სტუდია' : 'Kling AI 9:16 Video Studio'}
                  >
                    <Video className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isKa ? 'Kling AI ვიდეო' : 'Kling AI Video'}</span>
                  </button>

                  <button
                    onClick={() => setIsImportModalOpen(true)}
                    className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                    title="Import products from Payhip or CSV file"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{isKa ? 'Payhip / CSV' : 'Payhip / CSV'}</span>
                  </button>

                  <button
                    onClick={handleOpenAddProduct}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isKa ? 'ახალი პროდუქტი' : 'Add Product'}</span>
                  </button>
                </div>
              </div>

              {/* Products Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-900 dark:text-gray-100">
                  <thead className="bg-slate-50 dark:bg-slate-800/90 text-slate-500 dark:text-gray-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-4">{isKa ? 'სურათი' : 'Image'}</th>
                      <th className="p-4">{isKa ? 'დასახელება & ID' : 'Title & Identifier'}</th>
                      <th className="p-4">{isKa ? 'უნიკალური ბმული' : 'Direct Link'}</th>
                      <th className="p-4">{isKa ? 'კატეგორია' : 'Category'}</th>
                      <th className="p-4">{isKa ? 'ფასი' : 'Price'}</th>
                      <th className="p-4">{isKa ? 'მარაგი' : 'Stock'}</th>
                      <th className="p-4">{isKa ? 'ბეიჯი' : 'Badge'}</th>
                      <th className="p-4">{isKa ? 'ნახვები' : 'Views'}</th>
                      <th className="p-4 text-right">{isKa ? 'მოქმედებები' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-12 text-center text-slate-400 dark:text-gray-400">
                          <Package className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-gray-500" />
                          <p className="font-semibold text-slate-700 dark:text-gray-100">
                            {isKa ? 'პროდუქტი ვერ მოიძებნა' : 'No products match your criteria'}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-gray-400 mt-1">
                            {isKa ? 'სცადეთ შეცვალოთ ფილტრი ან საძიებო სიტყვა' : 'Try clearing search or adjusting your filters'}
                          </p>
                          {(productSearch || categoryFilter !== 'all' || stockFilter !== 'all') && (
                            <button
                              type="button"
                              onClick={() => {
                                setProductSearch('');
                                setCategoryFilter('all');
                                setStockFilter('all');
                                setProductSort('default');
                              }}
                              className="mt-3 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-xs hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                            >
                              {isKa ? 'ფილტრების გასუფთავება' : 'Reset All Filters'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      paginatedAdminProducts.map(prod => (
                        <tr key={prod.id} className="bg-white dark:bg-slate-900 odd:bg-white even:bg-slate-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-800/60 hover:bg-slate-50/80 dark:hover:bg-slate-800 transition-colors">
                          <td className="p-4">
                            <div className="relative group/thumb w-12 h-12 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                              <CachedImage
                                src={prod.image}
                                alt={prod.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover transition-transform group-hover/thumb:scale-110"
                              />
                            </div>
                          </td>
                          <td className="p-4 max-w-xs">
                            <div className="flex items-center space-x-1.5">
                              <a
                                href={getSmartSupplierLink(prod, supplierVault[prod.id])}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-slate-900 dark:text-white line-clamp-1 hover:text-blue-600 dark:hover:text-blue-400 hover:underline transition-colors inline-flex items-center gap-1 group/titlelink"
                                title={supplierVault[prod.id]?.source_url ? `Open supplier page directly` : `Search supplier for "${prod.title}"`}
                              >
                                <span>{prod.title}</span>
                                <ExternalLink className="w-3 h-3 text-slate-400 group-hover/titlelink:text-blue-500 shrink-0 inline opacity-70 group-hover/titlelink:opacity-100 transition-opacity" />
                              </a>
                              {prod.isPublishedGlobally && (
                                <span className="inline-flex items-center space-x-0.5 px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 shrink-0" title="Published globally across all devices">
                                  <Globe className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 animate-pulse" />
                                  <span>{isKa ? 'გლობალური' : 'Global'}</span>
                                </span>
                              )}
                            </div>
                            {prod.titleKa && (
                              <div className="text-[11px] text-slate-500 dark:text-gray-300 line-clamp-1">{prod.titleKa}</div>
                            )}
                            <div className="text-[10px] text-slate-400 dark:text-gray-400 font-mono mt-0.5">
                              ID: {prod.id}
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="flex items-center space-x-1.5">
                              <code 
                                className="text-[11px] bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md font-mono text-slate-700 dark:text-gray-200 select-all max-w-[180px] truncate block cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                                onClick={() => copyProductUrl(prod.id)}
                                title={getProductUrl(prod.id)}
                              >
                                {getCanonicalProductPath(prod)}
                              </code>
                              <button
                                onClick={() => copyProductUrl(prod.id)}
                                className="p-1 rounded-md text-slate-500 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                                title="Copy full unique product URL"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="p-4 font-semibold text-[10px] text-blue-600 dark:text-blue-300">
                            <span className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60">
                              {normalizeProductCategory(prod.category, prod.title)}
                            </span>
                          </td>
                          <td className="p-4 font-black text-slate-900 dark:text-white">
                            {formatPrice(prod.price)}
                            {prod.origPrice && (
                              <span className="text-[10px] text-slate-400 dark:text-gray-400 line-through ml-1.5 font-normal">
                                {formatPrice(prod.origPrice)}
                              </span>
                            )}
                          </td>
                          <td className="p-4">
                            <div className="flex items-center space-x-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const newStock = Math.max(0, prod.stock - 1);
                                  updateProduct({ ...prod, stock: newStock });
                                }}
                                className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-gray-100 font-bold flex items-center justify-center text-xs transition-colors cursor-pointer select-none"
                                title={isKa ? 'მარაგის შემცირება (-1)' : 'Decrease stock (-1)'}
                              >
                                -
                              </button>
                              <span className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full font-bold text-[10px] border ${
                                prod.stock > 5
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : prod.stock > 0
                                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                  : 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                              }`}>
                                {prod.stock <= 5 && prod.stock > 0 && <AlertTriangle className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />}
                                <span>{prod.stock} {isKa ? 'ცალი' : 'units'}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const newStock = prod.stock + 1;
                                  updateProduct({ ...prod, stock: newStock });
                                }}
                                className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-gray-100 font-bold flex items-center justify-center text-xs transition-colors cursor-pointer select-none"
                                title={isKa ? 'მარაგის გაზრდა (+1)' : 'Increase stock (+1)'}
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="p-4">
                            {(() => {
                              const liveBadge = resolveEffectiveProductBadge(prod, promotionConfig);
                              return liveBadge ? (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-gray-200 font-bold text-[10px] border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                  {liveBadge}
                                </span>
                              ) : (
                                <span className="text-slate-300 dark:text-gray-500 text-[10px]">—</span>
                              );
                            })()}
                          </td>
                          <td className="p-4 font-bold text-slate-800 dark:text-gray-100">
                            <div className="flex items-center space-x-1">
                              <Eye className="w-3.5 h-3.5 text-slate-400 dark:text-gray-400 shrink-0" />
                              <span>{getProductViews(prod)}</span>
                            </div>
                          </td>
                          <td className="p-4 text-right space-x-1">
                            <button
                              type="button"
                              onClick={() => publishProductGlobally(prod.id)}
                              className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer inline-flex items-center space-x-1 shadow-xs border ${
                                prod.isPublishedGlobally
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border-emerald-300 dark:border-emerald-700'
                                  : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600'
                              }`}
                              title={isKa ? 'პროდუქტის გლობალზე გამოქვეყნება (ყველა მოწყობილობისთვის)' : 'Publish product globally across all devices'}
                            >
                              <Globe className={`w-3.5 h-3.5 ${prod.isPublishedGlobally ? 'animate-pulse text-emerald-600 dark:text-emerald-400' : 'text-white'}`} />
                              <span>
                                {prod.isPublishedGlobally 
                                  ? (isKa ? 'გამოქვეყნებულია' : 'Published') 
                                  : (isKa ? 'გლობალზე გამოქვეყნება' : 'Publish Globally')}
                              </span>
                            </button>
                            <button
                              onClick={() => navigateToProduct(prod.id)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                              title={isKa ? 'მაღაზიის გვერდის ნახვა' : 'View Live Product Page'}
                            >
                              <ExternalLink className="w-4 h-4" />
                            </button>
                            {(() => {
                              const vaultSourceUrl = normalizeExternalUrl(
                                supplierVault[prod.id]?.source_url || prod.sourceUrl || prod.metadata?.sourceUrl || ''
                              );
                              return (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleJumpToSupplierVault(prod.id)}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                      vaultSourceUrl
                                        ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                    }`}
                                    title={isKa ? 'გახსნა Supplier Vault-ში (მოგების კალკულატორი)' : 'Open in Supplier Vault & Profit'}
                                  >
                                    <Calculator className="w-4 h-4" />
                                  </button>
                                  {vaultSourceUrl && (
                                    <a
                                      href={vaultSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => handleJumpToSupplierVault(prod.id)}
                                      className="px-2 py-1 rounded-lg text-[10px] font-bold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors inline-flex items-center gap-0.5"
                                      title={isKa ? 'მომწოდებლის ბმულის გახსნა და Vault-ში გადასვლა' : 'Open Source Link & Jump to Supplier Vault'}
                                    >
                                      <span>Source ↗</span>
                                    </a>
                                  )}
                                </>
                              );
                            })()}
                             <button
                              onClick={() => {
                                const duplicated: Omit<Product, 'id'> = {
                                  ...prod,
                                  title: `${prod.title} (Copy)`,
                                  titleKa: prod.titleKa ? `${prod.titleKa} (ასლი)` : undefined,
                                  customSlug: `${getStoredCustomSlug(prod) || generateCleanSlug(prod.title)}-copy-${Math.floor(100 + Math.random() * 900)}`,
                                };
                                handleDuplicateProduct(duplicated);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                              title={isKa ? 'პროდუქტის დუბლირება (ასლი)' : 'Duplicate Product'}
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                              <button
                                onClick={() => handleOpenSocialShare(prod)}
                                className="p-1.5 rounded-lg text-pink-600 dark:text-pink-400 bg-pink-50 dark:bg-pink-950/40 hover:bg-pink-100 dark:hover:bg-pink-900/60 transition-colors cursor-pointer"
                                title={isKa ? 'სარეკლამო პოსტი & გაზიარება (Facebook & Instagram)' : 'Social Ad Post & Share (FB & IG)'}
                              >
                                <Share2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleOpenYouTubeShorts(prod)}
                                className="px-2 py-1 rounded-lg text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 transition-colors cursor-pointer inline-flex items-center gap-1 text-[11px] font-bold"
                                title={isKa ? 'YouTube Shorts პუბლიკატორი' : 'YouTube Shorts Publisher'}
                              >
                                <YouTubeShortsLogo size="xs" showHoverEffect={false} />
                                <span className="hidden xl:inline">Shorts</span>
                              </button>
                              <button
                                onClick={() => handleOpenKlingStudio(prod)}
                                className="px-2 py-1 rounded-lg text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/60 transition-colors cursor-pointer inline-flex items-center gap-1 text-[11px] font-bold"
                                title={isKa ? 'Kling AI 9:16 ვიდეო გენერატორი' : 'Generate 9:16 Video with Kling AI'}
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">Kling AI</span>
                              </button>
                              <button
                                onClick={() => handleOpenEditProduct(prod)}
                                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition-colors cursor-pointer"
                                title={isKa ? 'რედაქტირება' : 'Edit Product Details & Images'}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            <button
                              onClick={() => handleDeleteProduct(prod.id)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                              title={isKa ? 'წაშლა' : 'Delete Product'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Clean Admin Pagination Controls - Strictly 24 Products Per Page */}
              {filteredProducts.length > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isKa ? 'ნაჩვენებია გვერდი' : 'Showing page'}{' '}
                    <span className="font-bold text-slate-800 dark:text-slate-200">{adminProductPage}</span>{' '}
                    {isKa ? '-დან' : 'of'}{' '}
                    <span className="font-bold text-slate-800 dark:text-slate-200">{totalAdminPages}</span>{' '}
                    ({filteredProducts.length} {isKa ? 'პროდუქტი' : 'products'}
                    {filteredProducts.length !== totalProductsCount ? ` ${isKa ? 'გაფილტრული' : 'filtered'} / ${totalProductsCount} ${isKa ? 'სულ' : 'total'}` : ''})
                  </p>

                  {totalAdminPages > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap justify-center">
                      <button
                        type="button"
                        disabled={adminProductPage <= 1}
                        onClick={() => {
                          setAdminProductPage(prev => Math.max(1, prev - 1));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>{isKa ? 'წინა' : 'Previous'}</span>
                      </button>

                      {Array.from({ length: Math.min(7, totalAdminPages) }, (_, i) => {
                        let pNum = i + 1;
                        if (totalAdminPages > 7) {
                          if (adminProductPage > 4 && adminProductPage < totalAdminPages - 3) {
                            pNum = adminProductPage - 3 + i;
                          } else if (adminProductPage >= totalAdminPages - 3) {
                            pNum = totalAdminPages - 6 + i;
                          }
                        }
                        const isCurrent = adminProductPage === pNum;
                        return (
                          <button
                            key={pNum}
                            type="button"
                            onClick={() => setAdminProductPage(pNum)}
                            className={`w-8 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              isCurrent
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            {pNum}
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        disabled={adminProductPage >= totalAdminPages}
                        onClick={() => {
                          setAdminProductPage(prev => Math.min(totalAdminPages, prev + 1));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        <span>{isKa ? 'შემდეგი' : 'Next'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: HERO BILLBOARDS & BANNER MANAGEMENT */}
        {activeTab === 'billboards' && (
          <div className="space-y-6">
            {/* Top Control Header Card */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="p-2 rounded-xl bg-blue-50 text-blue-600 font-bold">
                      <Layers className="w-5 h-5" />
                    </span>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      Hero Billboards & Banners Management
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                    მართეთ მაღაზიის მთავარ გვერდზე განთავსებული სარეკლამო ბილბორდები. სლაიდები იცვლება ავტომატურად (ნაგულისხმევად ყოველ 2 წუთში).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={handleOpenAddBillboard}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-600/20 transition-all flex items-center space-x-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>ახალი ბილბორდის დამატება</span>
                  </button>

                  <button
                    onClick={() => {
                      if (window.confirm('გსურთ ბილბორდების საწყის მდგომარეობაში დაბრუნება?')) {
                        resetBillboards();
                      }
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>საწყისზე დაბრუნება</span>
                  </button>
                </div>
              </div>

              {/* Rotation Timer Configuration */}
              <div className="mt-5 p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      ავტომატური როტაციის ინტერვალი (Auto-Rotation Timer)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      განსაზღვრეთ რა დროის შემდეგ გადავა ბილბორდი შემდეგ პროდუქტზე (ნაგულისხმევი: 120 წამი = 2 წუთი).
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <div className="flex bg-white rounded-xl border border-slate-200 p-1">
                    {[
                      { label: '1 წთ (60s)', sec: 60 },
                      { label: '2 წთ (120s)', sec: 120 },
                      { label: '3 წთ (180s)', sec: 180 },
                      { label: '5 წთ (300s)', sec: 300 },
                    ].map(preset => (
                      <button
                        key={preset.sec}
                        onClick={() => {
                          setBillboardIntervalSeconds(preset.sec);
                          addToast(`როტაციის ინტერვალი დაყენდა: ${preset.label}`, 'success');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          billboardIntervalSeconds === preset.sec
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 dark:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center space-x-1 pl-2">
                    <input type="number"
                      min="10"
                      max="1800"
                      value={billboardIntervalSeconds}
                      onChange={e => setBillboardIntervalSeconds(Math.max(10, Number(e.target.value) || 120))}
                      className="w-16 px-2 py-1.5 text-xs text-center font-bold bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-500 font-semibold">წმ</span>
                  </div>
                </div>
              </div>
            </div>

            {/* User Requested Slider Admin Panel */}
            <div 
              className="admin-panel shadow-xl"
              style={{
                background: '#1e293b',
                padding: '24px',
                borderRadius: '16px',
                color: '#fff',
                marginTop: '10px',
                border: '1px solid #334155'
              }}
            >
              <div className="flex items-center space-x-2.5 mb-5 pb-3 border-b border-slate-700">
                <Sliders className="w-5 h-5 text-blue-400" />
                <h3 className="text-lg font-bold text-white tracking-tight">
                  სლაიდერის მართვა (ადმინი)
                </h3>
              </div>

              <form id="slideUploadForm" onSubmit={handleQuickSlideSubmit} className="space-y-4">
                <div>
                  <label htmlFor="quickSlideProduct" className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider flex items-center justify-between">
                    <span>{isKa ? 'მიაბით რეკლამირებული პროდუქტი:' : 'Attach Advertised Store Product:'}</span>
                    <span className="text-[10px] text-blue-400 font-normal">{isKa ? 'არჩევისას ავტომატურად შეავსებს სათაურს' : 'Auto-fills title and description'}</span>
                  </label>
                  <select
                    id="quickSlideProduct"
                    value={quickSlideProductId}
                    onChange={e => {
                      const pid = e.target.value;
                      setQuickSlideProductId(pid);
                      if (pid) {
                        const selProd = products.find(p => p.id === pid);
                        if (selProd) {
                          setQuickSlideTitle(selProd.titleKa || selProd.title);
                          setQuickSlideDesc(selProd.descriptionKa || selProd.description);
                          if (selProd.image) {
                            setQuickSlideImage(selProd.image);
                          }
                        }
                      }
                    }}
                    className="w-full text-xs rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-all cursor-pointer font-medium"
                    style={{
                      padding: '10px 14px',
                      background: '#0b0f19',
                      color: '#fff',
                      border: '1px solid #334155'
                    }}
                  >
                    <option value="">{isKa ? '-- ზოგადი ბანერი (პროდუქტი არ არის მიბმული) --' : '-- General Banner (No linked product) --'}</option>
                    {products.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.titleKa || p.title} ({formatPrice(p.price)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="slideTitle" className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                    სათაური:
                  </label>
                  <input type="text" 
                    id="slideTitle" 
                    required 
                    value={quickSlideTitle}
                    onChange={e => setQuickSlideTitle(e.target.value)}
                    placeholder="მაგ: Quality Products for Modern Living"
                    className="w-full text-sm rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-all"
                    style={{
                      padding: '10px 14px',
                      background: '#0b0f19',
                      color: '#fff',
                      border: '1px solid #334155'
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="slideDesc" className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                    აღწერა:
                  </label>
                  <textarea
                    id="slideDesc" 
                    required 
                    rows={3}
                    value={quickSlideDesc}
                    onChange={e => setQuickSlideDesc(e.target.value)}
                    placeholder="მაგ: Discover premium lifestyle, fitness, and tech accessories."
                    className="w-full text-sm rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-all resize-y"
                    style={{
                      padding: '10px 14px',
                      background: '#0b0f19',
                      color: '#fff',
                      border: '1px solid #334155'
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="slideImageFile" className="block text-xs font-bold text-slate-300 mb-1.5 uppercase tracking-wider">
                    ატვირთეთ ბანერის სურათი (მთელი სიგანე):
                  </label>
                  <input 
                    type="file" 
                    id="slideImageFile" 
                    accept="image/*" 
                    required={!quickSlideImage}
                    ref={quickSlideFileInputRef}
                    onChange={handleQuickSlideImageChange}
                    className="w-full text-sm text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer dark:bg-slate-800 dark:text-white dark:border-slate-700 dark:placeholder-slate-400"
                    style={{ color: '#fff' }}
                  />

                  {/* Image Preview if selected */}
                  {quickSlideImage && (
                    <div className="mt-3 relative w-full h-40 rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                      <img 
                        src={quickSlideImage} 
                        alt="Banner Preview" 
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setQuickSlideImage('');
                          if (quickSlideFileInputRef.current) {
                            quickSlideFileInputRef.current.value = '';
                          }
                        }}
                        className="absolute top-2 right-2 px-2 py-1 bg-red-600/80 hover:bg-red-600 text-white text-xs font-bold rounded-md"
                      >
                        წაშლა
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <button 
                    type="submit" 
                    disabled={isUploadingQuickSlide}
                    className="hover:scale-102 active:scale-98 transition-all font-bold text-sm shadow-md shadow-blue-500/20 cursor-pointer flex items-center space-x-2"
                    style={{
                      background: '#3b82f6',
                      color: 'white',
                      padding: '12px 24px',
                      border: 'none',
                      borderRadius: '8px'
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isUploadingQuickSlide ? 'იტვირთება...' : 'სლაიდის დამატება'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Billboards Slides Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {billboards.map((slide, index) => {
                const linked = slide.productId ? products.find(p => p.id === slide.productId) : null;
                return (
                  <div 
                    key={slide.id}
                    className={`bg-white rounded-3xl border overflow-hidden shadow-xs transition-all flex flex-col justify-between ${
                      slide.isActive 
                        ? 'border-slate-200 hover:border-blue-400 hover:shadow-md' 
                        : 'border-slate-200 opacity-60 bg-slate-50/50'
                    }`}
                  >
                    <div>
                      {/* Card Header */}
                      <div className="p-4 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-bold">
                            #{index + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            {slide.badge || 'Featured Slide'}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => {
                              updateBillboard(slide.id, { isActive: !slide.isActive });
                              addToast(`ბილბორდი #${index + 1} ${slide.isActive ? 'გაითიშა' : 'გააქტიურდა'}`, 'info');
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                              slide.isActive
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                : 'bg-slate-200 text-slate-600 dark:text-slate-300 hover:bg-slate-300'
                            }`}
                          >
                            {slide.isActive ? '✓ აქტიურია' : 'გათიშულია'}
                          </button>
                        </div>
                      </div>

                      {/* Visual Preview Area */}
                      <div className="p-5">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                          {/* Image Box */}
                          <div className="sm:col-span-5 h-44 rounded-2xl overflow-hidden bg-slate-950 relative border border-slate-200 shadow-inner group">
                            <CachedImage
                              src={slide.image}
                              alt={slide.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            {slide.discountTag && (
                              <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-black uppercase shadow-xs">
                                {slide.discountTag}
                              </span>
                            )}
                            <div className="absolute bottom-2 left-2 px-2 py-1 rounded-md bg-slate-900/80 backdrop-blur-xs text-[11px] font-bold text-white">
                              {slide.priceTag || (linked ? formatPrice(linked.price) : '')}
                            </div>
                          </div>

                          {/* Text Specs */}
                          <div className="sm:col-span-7 space-y-2">
                            <div>
                              <p className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">
                                {slide.category || 'Featured Product'}
                              </p>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                                {slide.titleKa || slide.title}
                              </h4>
                              {slide.titleKa && slide.title && (
                                <p className="text-xs text-slate-500 line-clamp-1 italic">
                                  EN: {slide.title}
                                </p>
                              )}
                            </div>

                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                              {slide.subtitleKa || slide.subtitle}
                            </p>

                            {linked && (
                              <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-100">
                                <span>🔗 პროდუქტი:</span>
                                <span className="font-bold truncate max-w-[140px]">{linked.title}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Actions Bar */}
                    <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400 font-mono">
                        ID: {slide.id}
                      </span>

                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => handleOpenEditBillboard(slide)}
                          className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{isKa ? 'რედაქტირება' : 'Edit Slide'}</span>
                        </button>

                        <button
                          onClick={() => {
                            deleteBillboard(slide.id);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-xs transition-colors flex items-center space-x-1 cursor-pointer"
                          title={isKa ? 'წაშლა' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isKa ? 'წაშლა' : 'Delete'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: VISUAL & THEME CUSTOMIZER */}
        {activeTab === 'theme' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6 max-w-4xl">
            <div className="border-b border-slate-100 pb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                🎨 Visual Customizer & Global Storefront Settings
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Customize banner announcements, hero headlines, and currency exchange multipliers in real-time.
              </p>
            </div>

            <div className="space-y-5">
              {/* Brand Logo Selection Showcase */}
              <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center space-x-1.5">
                      <Sparkles className="w-4 h-4 text-purple-600" />
                      <span>DBUY ლოგოს სტილის არჩევა (5 ვარიანტი)</span>
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      დააჭირეთ სასურველ ლოგოს მის ასარჩევად ან გახსენით სრული გადახედვის ფანჯარა.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLogoModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold shadow-xs transition-all flex items-center space-x-1.5 cursor-pointer shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>5-ვე ლოგოს შედარება</span>
                  </button>
                </div>

                {/* 5 Quick Selection Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[
                    { id: 'bag-cart', name: '⭐ 1. ოფიციალური — Smart Commerce', desc: 'ოფიციალური ლოგო: ლურჯი ჩანთის ემბლემა + Shop ბეიჯი' },
                    { id: 'geometric-tech', name: '2. Clean DBuy Wordmark', desc: 'სუფთა DBuy ლოგო ჩარჩოების გარეშე' },
                    { id: 'cyber-d', name: '3. Cyber Dynamic D', desc: 'აეროდინამიკური ენერგია + ისარი' },
                    { id: 'infinity-loop', name: '4. Infinity Loop D-B', desc: 'D და B-ს უსასრულო მარყუჟი' },
                    { id: 'circle-monogram', name: '5. Luxury Obsidian Badge', desc: 'შავი ობსიდიანის წრიული ემბლემა' },
                  ].map((logoOpt) => {
                    const isSelected = (themeForm.logoStyle || 'bag-cart') === logoOpt.id;
                    return (
                      <button
                        key={logoOpt.id}
                        type="button"
                        onClick={() => {
                          const newStyle = logoOpt.id as any;
                          setThemeForm(prev => ({ ...prev, logoStyle: newStyle }));
                          updateTheme({ logoStyle: newStyle });
                        }}
                        className={`p-3 rounded-2xl border text-left flex items-center space-x-3 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-purple-950 border-purple-500 ring-2 ring-purple-500/30 text-white shadow-md'
                            : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700 hover:bg-slate-850'
                        }`}
                      >
                        <div className="p-1.5 rounded-xl bg-slate-950 border border-slate-800 shrink-0">
                          <BrandLogo size="sm" variant="dark" showText={false} styleOverride={logoOpt.id as any} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold truncate">{logoOpt.name}</span>
                            {isSelected && (
                              <span className="text-[10px] font-black text-emerald-400 shrink-0 ml-1">✓ აქტიური</span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 truncate">{logoOpt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Brand Accent / Theme Primary Color Picker */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                      🎨 საიტის ძირითადი ფერი / Brand Theme Color
                    </label>
                    <p className="text-[11px] text-slate-500">
                      ეს ფერი ავტომატურად აისახება ყველა მომხმარებლისთვის (ღილაკები, ბანერები, ძებნა)
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="w-5 h-5 rounded-full border border-slate-300 shadow-xs" style={{ backgroundColor: themeForm.primaryColor || '#2563eb' }} />
                    <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">{themeForm.primaryColor || '#2563eb'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {[
                    { color: '#2563eb', name: 'Cobalt Blue' },
                    { color: '#4f46e5', name: 'Electric Indigo' },
                    { color: '#7c3aed', name: 'Cyber Purple' },
                    { color: '#059669', name: 'Emerald' },
                    { color: '#e11d48', name: 'Rose Red' },
                    { color: '#d97706', name: 'Amber Gold' },
                    { color: '#0f172a', name: 'Obsidian' },
                  ].map(preset => (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => setThemeForm(prev => ({ ...prev, primaryColor: preset.color }))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-2 border transition-all cursor-pointer ${
                        themeForm.primaryColor === preset.color
                          ? 'border-slate-900 bg-white text-slate-900 dark:text-white shadow-sm ring-2 ring-blue-500/40'
                          : 'border-slate-200 bg-white text-slate-600 dark:text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs" style={{ backgroundColor: preset.color }} />
                      <span>{preset.name}</span>
                    </button>
                  ))}

                  <div className="flex items-center space-x-1.5 ml-auto">
                    <span className="text-[11px] text-slate-500 font-semibold">Custom:</span>
                    <input type="color"
                      value={themeForm.primaryColor || '#2563eb'}
                      onChange={e => setThemeForm(prev => ({ ...prev, primaryColor: e.target.value }))}
                      className="w-8 h-8 rounded-lg cursor-pointer border border-slate-300 p-0.5 bg-white"
                      title="Custom color picker"
                    />
                  </div>
                </div>
              </div>

              {/* Typography / Font Theme Settings */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                    🔤 საიტის შრიფტების სტილი / Typography Theme
                  </label>
                  <p className="text-[11px] text-slate-500">
                    აირჩიეთ საიტის ტიპოგრაფიული დიზაინი, რომელიც შეესაბამება თქვენი ბრენდის ხასიათს
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1">
                  {[
                    { id: 'modern', name: 'Modern Sans', font: 'Plus Jakarta Sans', desc: 'თანამედროვე, ელეგანტური' },
                    { id: 'tech', name: 'High-Tech Inter', font: 'Inter', desc: 'სუფთა, მინიმალისტური' },
                    { id: 'serif', name: 'Classic Serif', font: 'Lora', desc: 'კლასიკური, ძვირადღირებული' },
                    { id: 'rounded', name: 'Cozy Outfit', font: 'Outfit', desc: 'რბილი, მეგობრული' },
                    { id: 'industrial', name: 'Space Grotesk', font: 'Space Grotesk', desc: 'ინდუსტრიული, თამამი' },
                  ].map(fontOption => (
                    <button
                      key={fontOption.id}
                      type="button"
                      onClick={() => setThemeForm(prev => ({ ...prev, typographyTheme: fontOption.id as any }))}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                        themeForm.typographyTheme === fontOption.id
                          ? 'border-slate-900 bg-white shadow-sm ring-2 ring-blue-500/40 text-slate-900 dark:text-white'
                          : 'border-slate-200 bg-white text-slate-600 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-[13px] font-bold block" style={{ fontFamily: fontOption.font }}>
                        {fontOption.name}
                      </span>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        {fontOption.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Announcement text & toggle */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    📢 Top Announcement Banner
                  </label>
                  <label className="flex items-center space-x-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={themeForm.announcementVisible}
                      onChange={e => setThemeForm(prev => ({ ...prev, announcementVisible: e.target.checked }))}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                    />
                    <span>ჩართულია (Visible)</span>
                  </label>
                </div>
                <input type="text"
                  value={themeForm.announcementText ?? ''}
                  onChange={e => setThemeForm({ ...themeForm, announcementText: e.target.value })}
                  placeholder="მაგალითად: ⚡ FLASH SALE: მიიღეთ 25% ფასდაკლება..."
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              {/* Hero Title & Subtitle */}
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🌟 Hero Section Main Headline
                  </label>
                  <input type="text"
                    value={themeForm.heroTitle ?? ''}
                    onChange={e => setThemeForm({ ...themeForm, heroTitle: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🌟 Hero Section Subtitle
                  </label>
                  <textarea 
                    rows={2}
                    value={themeForm.heroSubtitle ?? ''}
                    onChange={e => setThemeForm({ ...themeForm, heroSubtitle: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Currency Multipliers */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  💱 Currency Multiplier Rates (Base: 1 USD)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      EUR Rate (€ per $1 USD)
                    </label>
                    <input type="number"
                      step="0.01"
                      value={themeForm.eurRate ?? ''}
                      onChange={e => setThemeForm({ ...themeForm, eurRate: e.target.value === '' ? 0 : Number(e.target.value) })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      GEL Rate (₾ per $1 USD)
                    </label>
                    <input type="number"
                      step="0.01"
                      value={themeForm.gelRate ?? ''}
                      onChange={e => setThemeForm({ ...themeForm, gelRate: e.target.value === '' ? 0 : Number(e.target.value) })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Instagram Profile & Logo Integration */}
              <div className="p-5 bg-gradient-to-br from-pink-50/70 via-rose-50/40 to-purple-50/70 rounded-2xl border border-pink-200/80 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-pink-200/60 pb-3">
                  <div className="flex items-center space-x-3">
                    <InstagramOriginalLogo size="md" />
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                        <span>{isKa ? 'Instagram გვერდის დაკავშირება' : 'Instagram Profile Integration'}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-pink-100 text-pink-700">
                          {isKa ? 'ოფიციალური ლოგო' : 'Official Logo'}
                        </span>
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {isKa
                          ? 'საიტის ქვედა მარჯვენა კუთხეში (ფუტერში) დასმული Instagram ლოგო პირდაპირ გადაიყვანს მომხმარებელს თქვენს Instagram გვერდზე.'
                          : 'Connect your Instagram profile so visitors clicking the Instagram logo at the bottom-right corner of the store open your profile directly.'}
                      </p>
                    </div>
                  </div>

                  <label className="flex items-center space-x-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer self-start sm:self-center shrink-0 bg-white/90 px-3 py-1.5 rounded-xl border border-pink-200 shadow-2xs">
                    <input
                      type="checkbox"
                      checked={themeForm.instagramVisible}
                      onChange={e => setThemeForm(prev => ({ ...prev, instagramVisible: e.target.checked }))}
                      className="rounded text-pink-600 focus:ring-pink-500 w-4 h-4 cursor-pointer"
                    />
                    <span>{isKa ? 'ლოგო ჩართულია საიტზე' : 'Show Logo on Site'}</span>
                  </label>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                      {isKa ? 'Instagram პროფილის ბმული ან Username' : 'Instagram Profile URL or Username'}
                    </label>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative flex-1">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                          <Instagram className="w-4 h-4 text-pink-500" />
                        </div>
                        <input type="text"
                          value={themeForm.instagramUrl ?? ''}
                          onChange={e => setThemeForm(prev => ({ ...prev, instagramUrl: e.target.value }))}
                          placeholder={isKa ? "მაგ: https://www.instagram.com/თქვენი_გვერდი ან @თქვენი_გვერდი" : "e.g. https://www.instagram.com/yourprofile or @yourprofile"}
                          className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-white border border-pink-200 rounded-xl focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 focus:outline-hidden text-slate-800 dark:text-slate-100 font-mono shadow-2xs"
                        />
                      </div>

                      {/* Test link button */}
                      <a
                        href={formatInstagramUrl(themeForm.instagramUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-pink-50 text-pink-700 font-bold text-xs border border-pink-200 transition-colors flex items-center justify-center space-x-1.5 shrink-0 shadow-2xs cursor-pointer"
                        title={isKa ? 'გახსნა და შემოწმება' : 'Test Instagram Link'}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isKa ? 'ბმულის შემოწმება' : 'Test Link'}</span>
                      </a>
                    </div>
                  </div>

                  {/* Real-time formatted preview info & quick save */}
                  <div className="p-3 bg-white/90 rounded-xl border border-pink-200/60 flex flex-col sm:flex-row sm:items-center justify-between text-[11px] gap-2">
                    <div className="flex items-center space-x-2 text-slate-600 dark:text-slate-300 overflow-hidden">
                      <span className="font-semibold text-slate-500 shrink-0">{isKa ? 'საბოლოო ბმული:' : 'Resolved URL:'}</span>
                      <code className="text-pink-700 font-mono bg-pink-50 px-2 py-0.5 rounded-md border border-pink-100 text-[11px] truncate">
                        {formatInstagramUrl(themeForm.instagramUrl)}
                      </code>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await updateTheme({
                          instagramUrl: themeForm.instagramUrl,
                          instagramVisible: themeForm.instagramVisible,
                        });
                        addToast(
                          isKa
                            ? 'Instagram-ის ბმული წარმატებით განახლდა და დაკავშირდა საიტის ლოგოსთან!'
                            : 'Instagram link connected successfully!',
                          'success'
                        );
                      }}
                      className="px-3.5 py-1.5 bg-gradient-to-r from-[#f09433] via-[#dc2743] to-[#bc1888] hover:opacity-90 text-white font-bold rounded-lg shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer shrink-0"
                    >
                      <Save className="w-3.5 h-3.5 text-white" />
                      <span>{isKa ? 'Instagram-ის შენახვა' : 'Save Instagram'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Save Theme button */}
              <div className="flex items-center space-x-3 pt-2">
                <button
                  type="button"
                  onClick={handleSaveTheme}
                  className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-colors flex items-center space-x-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Visual Settings</span>
                </button>
                <button
                  type="button"
                  onClick={resetTheme}
                  className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Reset Defaults
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ORDERS MANAGEMENT */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Orders KPI Ribbon */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'სულ შეკვეთა' : 'Total Orders'}
                  </span>
                  <p className="text-lg font-black text-slate-900 dark:text-white leading-tight">{orders.length}</p>
                </div>
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <ShoppingBag className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'მუშავდება' : 'Processing'}
                  </span>
                  <p className="text-lg font-black text-amber-600 leading-tight">
                    {orders.filter(o => o.status === 'Processing').length}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <Clock className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'გაგზავნილი / გზაში' : 'Shipped'}
                  </span>
                  <p className="text-lg font-black text-blue-600 leading-tight">
                    {orders.filter(o => o.status === 'Shipped').length}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Truck className="w-4 h-4" />
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'შემოსავალი' : 'Gross Sales'}
                  </span>
                  <p className="text-lg font-black text-emerald-600 leading-tight">
                    {formatPrice(orders.filter(o => o.status !== 'Cancelled').reduce((sum, o) => sum + (o.total || 0), 0))}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              {/* Header & Filter Controls */}
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  {/* Search orders */}
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <input type="text"
                      value={orderSearch}
                      onChange={e => setOrderSearch(e.target.value)}
                      placeholder={isKa ? 'ძიება: ID, მომხმარებელი, იმეილი, ქალაქი...' : 'Search ID, customer, email, city...'}
                      className="w-full pl-8.5 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:transition-opacity focus:placeholder:opacity-0 focus:placeholder:text-transparent"
                    />
                    {orderSearch && (
                      <button
                        type="button"
                        onClick={() => setOrderSearch('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:text-slate-300 cursor-pointer"
                        title="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Status filter */}
                  <select
                    value={orderStatusFilter}
                    onChange={e => setOrderStatusFilter(e.target.value as typeof orderStatusFilter)}
                    className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden cursor-pointer"
                  >
                    <option value="all">{isKa ? 'ყველა სტატუსი' : 'All Statuses'}</option>
                    <option value="Processing">Processing</option>
                    <option value="Shipped">Shipped</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>

                  {/* Optional Delivered Email Toggle */}
                  <label className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={notifyOnDelivered}
                      onChange={e => toggleNotifyOnDelivered(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isKa ? 'Delivered-ზე მეილის გაგზავნა' : 'Email on Delivered'}</span>
                  </label>
                </div>

                {orders.length > 0 && (
                  <button
                    onClick={clearOrderHistory}
                    className="px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100 font-semibold text-xs transition-colors shrink-0 cursor-pointer"
                  >
                    {isKa ? 'ისტორიის გასუფთავება' : 'Clear Order History'}
                  </button>
                )}
              </div>

              {orderEmailFeedback && !trackingModalOrder && (
                <div
                  className={`mx-4 mt-4 p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
                    orderEmailFeedback.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : orderEmailFeedback.type === 'error'
                      ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                      : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    {orderEmailFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : orderEmailFeedback.type === 'error' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                    ) : (
                      <Mail className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    )}
                    <div>
                      <span className="font-bold mr-1.5">#{orderEmailFeedback.orderId}:</span>
                      <span>{orderEmailFeedback.message}</span>
                      <span className="ml-2 opacity-70 text-[10px]">({orderEmailFeedback.timestamp})</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOrderEmailFeedback(null)}
                    className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-900 dark:text-gray-100">
                  <thead className="bg-slate-50 dark:bg-slate-800/90 text-slate-500 dark:text-gray-300 font-semibold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-4">{isKa ? 'შეკვეთის ID' : 'Order ID'}</th>
                      <th className="p-4">{isKa ? 'მომხმარებელი' : 'Customer'}</th>
                      <th className="p-4">{isKa ? 'თარიღი' : 'Date'}</th>
                      <th className="p-4">{isKa ? 'პროდუქტები' : 'Items'}</th>
                      <th className="p-4">{isKa ? 'ჯამი' : 'Total'}</th>
                      <th className="p-4">{isKa ? 'სტატუსი' : 'Status'}</th>
                      <th className="p-4">{isKa ? 'თრექინგი / გადამზიდი' : 'Tracking & Courier'}</th>
                      <th className="p-4 text-right">{isKa ? 'მოქმედებები' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-12 text-center text-slate-400 dark:text-gray-400">
                          <ShoppingBag className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-gray-500" />
                          <p className="font-semibold text-slate-700 dark:text-gray-100">
                            {orders.length === 0 
                              ? (isKa ? 'შეკვეთები ჯერ არ არის დაფიქსირებული' : 'No orders recorded yet')
                              : (isKa ? 'შეკვეთები ვერ მოიძებნა მითითებული ფილტრით' : 'No orders match your search criteria')}
                          </p>
                          {(orderSearch || orderStatusFilter !== 'all') && (
                            <button
                              type="button"
                              onClick={() => {
                                setOrderSearch('');
                                setOrderStatusFilter('all');
                              }}
                              className="mt-3 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-xs hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                            >
                              {isKa ? 'ფილტრის გასუფთავება' : 'Reset Filters'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map(order => (
                        <tr key={order.id} className="bg-white dark:bg-slate-900 odd:bg-white even:bg-slate-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-800/60 hover:bg-slate-50/80 dark:hover:bg-slate-800 transition-colors">
                          <td className="p-4 font-mono font-bold text-blue-700 dark:text-blue-300">
                            <div>{order.id}</div>
                            {order.paypalTransactionId && (
                              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal mt-0.5">
                                PP: {order.paypalTransactionId}
                              </div>
                            )}
                          </td>
                          <td className="p-4">
                            <div className="font-bold text-slate-900 dark:text-white">{order.customerName}</div>
                            <div className="text-[11px] text-slate-500 dark:text-gray-300">{order.email}</div>
                            <div className="text-[10px] text-slate-400 dark:text-gray-400">{order.city}, {order.country}</div>
                          </td>
                          <td className="p-4 text-slate-500 dark:text-gray-300 whitespace-nowrap">
                            {order.date}
                          </td>
                          <td className="p-4">
                            <div className="space-y-1 max-w-xs">
                              {order.items.map((it, idx) => (
                                <div key={idx} className="text-[11px] text-slate-700 dark:text-gray-100 truncate flex items-center gap-1">
                                  <span>•</span>
                                  <span className="font-semibold shrink-0">{it.quantity}x</span>
                                  <a
                                    href={getItemSmartSupplierLink(it, products, supplierVault)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate inline-flex items-center gap-1 group/itemlink"
                                    title={`Open supplier page or search for "${it.title}"`}
                                  >
                                    <span className="truncate">{it.title}</span>
                                    <ExternalLink className="w-2.5 h-2.5 text-slate-400 group-hover/itemlink:text-blue-500 shrink-0 opacity-70 group-hover/itemlink:opacity-100" />
                                  </a>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="p-4 font-black text-slate-900 dark:text-white whitespace-nowrap">
                            {formatPrice(order.total)}
                          </td>
                          <td className="p-4">
                            <select
                              value={order.status}
                              onChange={async e => {
                                const nextStatus = e.target.value as Order['status'];
                                const res = await updateOrderStatus(order.id, nextStatus, { notifyOnDelivered });
                                if (res?.notification?.sent) {
                                  setOrderEmailFeedback({
                                    orderId: order.id,
                                    type: 'success',
                                    message: isKa
                                      ? `${nextStatus} შეტყობინება გაეგზავნა მომხმარებელს (${res.notification.to || order.email})`
                                      : `${nextStatus} notification email sent to customer (${res.notification.to || order.email})`,
                                    timestamp: new Date().toLocaleTimeString(),
                                  });
                                } else if (res?.notification?.triggered && !res?.notification?.sent && res?.notification?.error) {
                                  setOrderEmailFeedback({
                                    orderId: order.id,
                                    type: 'error',
                                    message: `Status updated, but SMTP failed: ${res.notification.error}`,
                                    timestamp: new Date().toLocaleTimeString(),
                                  });
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer border ${
                                order.status === 'Delivered'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : order.status === 'Shipped'
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                  : order.status === 'Cancelled'
                                  ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              <option value="Processing">Processing</option>
                              <option value="Shipped">Shipped</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </td>
                          <td className="p-4">
                            <div className="flex flex-col space-y-1">
                              <div className="flex items-center space-x-1.5">
                                <span className="font-mono text-xs font-bold text-slate-800 dark:text-gray-100 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                  {order.trackingNumber || 'Pending'}
                                </span>
                              </div>
                              {order.carrier && (
                                <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 flex items-center space-x-1">
                                  <Truck className="w-3 h-3" />
                                  <span>{order.carrier}</span>
                                </span>
                              )}
                              {order.trackingNotifiedAt && (
                                <span
                                  title={`Notified at ${order.trackingNotifiedAt}`}
                                  className="inline-flex items-center space-x-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.5 rounded w-fit"
                                >
                                  <Mail className="w-2.5 h-2.5" />
                                  <span>Emailed ({order.lastNotifiedStatus || 'Shipped'})</span>
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => openTrackingModal(order)}
                                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline flex items-center space-x-1 pt-0.5 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{isKa ? 'დეტალები და თრექინგი' : 'Order Details & Tracking'}</span>
                              </button>
                            </div>
                          </td>
                          <td className="p-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Delete order ${order.id}?`)) {
                                  deleteOrder(order.id);
                                }
                              }}
                              className="p-1.5 rounded-lg text-slate-400 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                              title="Delete order"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4.5: REGISTERED USERS MANAGEMENT */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            {/* Top Cards & Privacy Notice */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3.5">
                <div className="p-3 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'სულ რეგისტრირებული' : 'Total Accounts'}
                  </p>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">{registeredUsers.length}</h3>
                </div>
              </div>

              <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3.5">
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'მყიდველები (Customers)' : 'Active Customers'}
                  </p>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">
                    {registeredUsers.filter(u => u.role !== 'admin' && u.email?.toLowerCase().trim() !== 'lashaarsiashvili@gmail.com').length}
                  </h3>
                </div>
              </div>

              <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center space-x-3.5">
                <div className="p-3 rounded-xl bg-amber-50 text-amber-600 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {isKa ? 'ადმინისტრატორი' : 'Admin Accounts'}
                  </p>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">
                    {registeredUsers.filter(u => u.role === 'admin' || u.email?.toLowerCase().trim() === 'lashaarsiashvili@gmail.com').length || 1}
                  </h3>
                </div>
              </div>

              <div className="p-5 bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl border border-slate-700 shadow-xs flex items-center space-x-3.5">
                <div className="p-3 rounded-xl bg-slate-800 text-amber-400 border border-slate-700 shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                    {isKa ? 'პაროლების დაცვა' : 'Password Security'}
                  </p>
                  <p className="text-xs font-semibold text-slate-200 truncate">
                    {isKa ? '🔒 Salted SHA-256 (დაფარულია)' : '🔒 Salted SHA-256 (Hidden)'}
                  </p>
                </div>
              </div>
            </div>

            {/* Privacy & Confidentiality Guarantee Banner */}
            <div className="p-4 bg-blue-50/70 border border-blue-200/80 rounded-2xl flex items-start space-x-3 text-xs text-blue-900">
              <ShieldAlert className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">
                  {isKa ? 'უსაფრთხოების გარანტია: ' : 'Security & Privacy Guarantee: '}
                </span>
                <span>
                  {isKa 
                    ? 'მომხმარებელთა პაროლები კრიპტოგრაფიულად დაშიფრულია და არ ჩანს არცერთ ადმინისტრატორულ ინტერფეისში. ადმინისტრატორს შეუძლია იხილოს მხოლოდ მომხმარებლის საკონტაქტო ელ-ფოსტა, მიწოდების მისამართი და შეკვეთების ისტორია.'
                    : 'Customer passwords are cryptographically salted & hashed. They are completely hidden and never displayed to administrators. Only email, delivery location, and order history are accessible for fulfillment.'}
                </span>
              </div>
            </div>

            {/* D1 Persistence Status Banner for Users */}
            <div
              className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                usersError
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : usersLoading || usersSaving
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                  : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {usersError ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                ) : usersLoading || usersSaving ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
                ) : (
                  <Database className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <div className="min-w-0">
                  <span className="font-bold">
                    {usersError
                      ? usersError
                      : usersSaving
                      ? isKa ? 'ინახება მომხმარებელი D1-ში...' : 'Saving user changes to D1...'
                      : usersLoading
                      ? isKa ? 'იტვირთება მომხმარებლები D1-დან...' : 'Loading users from Cloudflare D1...'
                      : usersHydrated
                      ? isKa
                        ? `სინქრონიზებულია Cloudflare D1-თან (${registeredUsers.length} ანგარიში)`
                        : `Synced with Cloudflare D1 (${registeredUsers.length} accounts — persists across incognito)`
                      : isKa ? 'D1 სინქრონიზაცია მოსალოდნელია' : 'Waiting for Cloudflare D1 sync'}
                  </span>
                  {usersLastSyncedAt && !usersError && (
                    <span className="ml-2 text-[10px] opacity-75 font-mono">
                      {new Date(usersLastSyncedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshRegisteredUsers(true)}
                  disabled={usersLoading}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-white/80 dark:bg-slate-900/70 border border-current/20 hover:bg-white dark:hover:bg-slate-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                  <span>{isKa ? 'განახლება' : 'Refresh D1'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingUserEmail(null);
                    setUserFormError(null);
                    setUserForm({
                      name: '',
                      email: '',
                      role: 'customer',
                      city: 'Tbilisi',
                      country: 'Georgia',
                      address: '',
                      phone: '',
                    });
                    setIsUserModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isKa ? 'დამატება' : 'Add User'}</span>
                </button>
              </div>
            </div>

            {/* Registered Users Table Container */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              {/* Table Action Bar */}
              <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center space-x-3 w-full sm:w-auto">
                  <input type="text"
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    placeholder={isKa ? 'ძიება: სახელი, ელ-ფოსტა, ქალაქი...' : 'Search: Name, email, city...'}
                    className="w-full sm:w-80 px-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                  {userSearch && (
                    <button
                      onClick={() => setUserSearch('')}
                      className="px-2.5 py-2 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-100 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                    >
                      {isKa ? 'გასუფთავება' : 'Clear'}
                    </button>
                  )}
                </div>

                <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
                  <span className="text-xs text-slate-500 font-medium">
                    {isKa ? `ნაჩვენებია: ${registeredUsers.length} მომხმარებელი` : `Showing: ${registeredUsers.length} users`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const headers = ['Name', 'Email', 'Role', 'City', 'Country', 'Address', 'Phone', 'Created At'];
                      const rows = registeredUsers.map(u => [
                        `"${(u.name || '').replace(/"/g, '""')}"`,
                        `"${(u.email || '').replace(/"/g, '""')}"`,
                        `"${(u.role || 'customer').replace(/"/g, '""')}"`,
                        `"${(u.city || '').replace(/"/g, '""')}"`,
                        `"${(u.country || '').replace(/"/g, '""')}"`,
                        `"${(u.address || '').replace(/"/g, '""')}"`,
                        `"${(u.phone || '').replace(/"/g, '""')}"`,
                        `"${u.createdAt || ''}"`,
                      ]);
                      const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
                      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `dbuy_users_${new Date().toISOString().slice(0, 10)}.csv`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      addToast(isKa ? 'მომხმარებელთა სია ექსპორტირებულია CSV ფაილში!' : 'Customer list exported to CSV!', 'success');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                    title={isKa ? 'მომხმარებელთა სიის გადმოწერა (CSV)' : 'Export Users List to CSV'}
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>{isKa ? 'CSV ექსპორტი' : 'Export CSV'}</span>
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse text-slate-900 dark:text-gray-100">
                  <thead>
                    <tr className="bg-slate-50/80 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-gray-300 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3.5 px-4">{isKa ? 'მომხმარებელი' : 'Customer'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'ელ-ფოსტა (Email)' : 'Email'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'ავტორიზაცია' : 'Auth Provider'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'მისამართი / ქალაქი' : 'Location & Address'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'რეგისტრაციის თარიღი' : 'Registered Date'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'როლი' : 'Role'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'შეკვეთები' : 'Orders'}</th>
                      <th className="py-3.5 px-4">{isKa ? 'პაროლის სტატუსი' : 'Password Status'}</th>
                      <th className="py-3.5 px-4 text-right">{isKa ? 'მოქმედება' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-gray-100">
                    {registeredUsers
                      .filter(u => {
                        if (!userSearch.trim()) return true;
                        const query = userSearch.toLowerCase().trim();
                        return (
                          u.name?.toLowerCase().includes(query) ||
                          u.email?.toLowerCase().includes(query) ||
                          u.city?.toLowerCase().includes(query) ||
                          u.country?.toLowerCase().includes(query) ||
                          u.phone?.toLowerCase().includes(query)
                        );
                      })
                      .map((u, idx) => {
                        const isPrimaryAdmin = u.email?.toLowerCase().trim() === 'lashaarsiashvili@gmail.com' || u.role === 'admin';
                        const userOrdersCount = orders.filter(o => o.email?.toLowerCase().trim() === u.email?.toLowerCase().trim()).length;
                        const initials = u.name ? u.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'U';

                        return (
                          <tr key={u.email || idx} className="bg-white dark:bg-slate-900 odd:bg-white even:bg-slate-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-800/60 hover:bg-slate-50/60 dark:hover:bg-slate-800 transition-colors">
                            {/* User Name + Avatar */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center space-x-3">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                  isPrimaryAdmin 
                                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                                    : 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                }`}>
                                  {initials}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900 dark:text-white truncate">{u.name}</p>
                                  {u.phone && <p className="text-[11px] text-slate-400 dark:text-gray-400 font-mono">{u.phone}</p>}
                                </div>
                              </div>
                            </td>

                            {/* Email */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center space-x-1.5">
                                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-gray-100 select-all">
                                  {u.email}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(u.email);
                                    setCopiedEmail(u.email);
                                    setTimeout(() => setCopiedEmail(null), 2000);
                                    addToast(isKa ? 'ელ-ფოსტა დაკოპირდა' : 'Email copied to clipboard', 'info');
                                  }}
                                  className="p-1 rounded text-slate-400 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                                  title="Copy Email"
                                >
                                  {copiedEmail === u.email ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <span className="text-[10px] px-1 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-slate-600 dark:text-gray-300 hover:bg-slate-200 dark:hover:bg-slate-700">Copy</span>
                                  )}
                                </button>
                              </div>
                            </td>

                            {/* Auth Provider */}
                            <td className="py-3.5 px-4">
                              {(u.authProvider === 'google' || u.provider === 'google') ? (
                                <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                  <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24">
                                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                                  </svg>
                                  <span>Google OAuth</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-gray-300 border border-slate-200 dark:border-slate-700">
                                  <Mail className="w-3 h-3 text-slate-500 dark:text-gray-400" />
                                  <span>Standard Email</span>
                                </span>
                              )}
                            </td>

                            {/* Location & Address */}
                            <td className="py-3.5 px-4 max-w-[200px]">
                              <p className="text-slate-900 dark:text-white font-medium truncate">
                                {[u.city, u.country].filter(Boolean).join(', ') || 'Tbilisi, Georgia'}
                              </p>
                              {u.address && (
                                <p className="text-[11px] text-slate-400 dark:text-gray-400 truncate" title={u.address}>
                                  {u.address}
                                </p>
                              )}
                            </td>

                            {/* Registered Date */}
                            <td className="py-3.5 px-4 text-slate-600 dark:text-gray-300 text-xs">
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString(language === 'ka' ? 'ka-GE' : 'en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              }) : '—'}
                            </td>

                            {/* Role */}
                            <td className="py-3.5 px-4">
                              {isPrimaryAdmin ? (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                  👑 {isKa ? 'ადმინისტრატორი' : 'Admin'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-gray-200 border border-slate-200 dark:border-slate-700">
                                  👤 {isKa ? 'მომხმარებელი' : 'Customer'}
                                </span>
                              )}
                            </td>

                            {/* Orders Placed */}
                            <td className="py-3.5 px-4">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-bold ${
                                userOrdersCount > 0 ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800' : 'text-slate-400 dark:text-gray-400'
                              }`}>
                                {userOrdersCount} {isKa ? 'შეკვეთა' : 'orders'}
                              </span>
                            </td>

                            {/* Password Status (Strictly Hidden & Protected) */}
                            <td className="py-3.5 px-4">
                              <div className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span>{isKa ? '🔒 დაშიფრული (არ ჩანს)' : '🔒 Encrypted (Hidden)'}</span>
                              </div>
                            </td>

                            {/* Actions */}
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end space-x-2">
                                <button
                                  type="button"
                                  onClick={() => setInspectingUser(u)}
                                  className="px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold text-xs flex items-center space-x-1 transition-colors cursor-pointer border border-blue-200 dark:border-blue-800 shadow-2xs"
                                  title={isKa ? 'მომხმარებლის შეკვეთების და კალათის ნახვა' : 'Inspect user orders & live cart'}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{isKa ? 'შემოწმება' : 'Inspect'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingUserEmail(u.email);
                                    setUserFormError(null);
                                    setUserForm({
                                      name: u.name || '',
                                      email: u.email || '',
                                      role: isPrimaryAdmin ? 'admin' : 'customer',
                                      city: u.city || 'Tbilisi',
                                      country: u.country || 'Georgia',
                                      address: u.address || '',
                                      phone: u.phone || '',
                                    });
                                    setIsUserModalOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer"
                                  title={isKa ? 'მომხმარებლის რედაქტირება' : 'Edit user in D1'}
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {!isPrimaryAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => setUserToDelete(u.email)}
                                    className="p-1.5 rounded-lg text-slate-400 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                                    title={isKa ? 'მომხმარებლის წაშლა' : 'Delete user'}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                    {registeredUsers.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-slate-400">
                          <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                          <p className="font-bold text-slate-600 dark:text-slate-300">
                            {isKa ? 'დარეგისტრირებული მომხმარებლები არ მოიძებნა' : 'No registered users found'}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {isKa 
                              ? 'ახალი მომხმარებლები რეგისტრაციისთანავე ავტომატურად გამოჩნდებიან ამ სიაში.'
                              : 'Newly registered users will appear here automatically.'}
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: SECURITY & PASSWORD SETTINGS */}
        {activeTab === 'security' && (
          <div className="space-y-6">
            
            {/* 1. SECRET STEALTH ADMIN GATEWAY & CLOAKING FIREWALL */}
            <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 rounded-3xl border border-indigo-900/50 shadow-xl p-6 sm:p-8 text-white">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800 mb-6">
                <div className="flex items-center space-x-3.5">
                  <div className="p-3 rounded-2xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                    <Key className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-base font-black text-white">
                        {isKa ? '🔐 საიდუმლო ადმინ URL და Stealth Firewall' : '🔐 Secret Admin Gateway & Stealth Firewall'}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center space-x-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>{isKa ? 'აქტიურია & დაცულია' : 'Active & Stealth Protected'}</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {isKa 
                        ? 'საჯარო /admin ბმული სრულად დაბლოკილია. ადმინ პანელში შესასვლელად გამოიყენეთ მხოლოდ თქვენი პირადი საიდუმლო URL.' 
                        : 'Public /admin route is completely cloaked & firewalled. Access is restricted exclusively to your unique secret gateway URL.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      copyAdminUrl();
                      setIsCopiedSlugUrl(true);
                      setTimeout(() => setIsCopiedSlugUrl(false), 2500);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg transition-all flex items-center space-x-2 cursor-pointer"
                  >
                    {isCopiedSlugUrl ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                    <span>{isCopiedSlugUrl ? (isKa ? 'დაკოპირდა!' : 'Copied!') : (isKa ? 'საიდუმლო URL-ის კოპირება' : 'Copy Secret Gateway URL')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const newSlug = generateRandomAdminSlug();
                      setSlugInputValue(newSlug);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors flex items-center space-x-1.5 cursor-pointer"
                    title={isKa ? 'ახალი შემთხვევითი კრიპტოგრაფიული URL-ის გენერირება' : 'Generate new cryptographic high-entropy slug'}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isKa ? 'ახალი კოდი' : 'Generate Token'}</span>
                  </button>
                </div>
              </div>

              {/* Active Gateway URL Display & Customizer */}
              <div className="bg-slate-950/80 border border-slate-800/90 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider">
                      {isKa ? 'მიმდინარე უნიკალური საიდუმლო მისამართი (Full Gateway URL)' : 'Current Active Secret Gateway URL'}
                    </p>
                    <p className="text-xs sm:text-sm font-mono font-bold text-white break-all bg-slate-900 px-3.5 py-2 rounded-xl border border-slate-800 select-all">
                      {getAdminUrl()}
                    </p>
                  </div>
                </div>

                {/* Custom Slug Input */}
                <div className="pt-3 border-t border-slate-800/80">
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    {isKa ? 'მისამართის Slug-ის მორგება (Customize Secret Slug):' : 'Customize Secret Slug:'}
                  </label>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <span className="text-xs font-mono text-slate-500 select-none hidden sm:inline">
                      {typeof window !== 'undefined' ? `${window.location.origin}/` : '/'}
                    </span>
                    <input type="text"
                      value={slugInputValue}
                      onChange={e => setSlugInputValue(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
                      placeholder="e.g. portal-sec-9x8f7"
                      className="flex-1 px-3.5 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-xl text-indigo-200 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => updateAdminSecretSlug(slugInputValue)}
                      disabled={slugInputValue.trim() === adminSecretSlug}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-indigo-600 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      {isKa ? 'შენახვა' : 'Save Slug'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {isKa 
                      ? '💡 რჩევა: შეინახეთ ეს მისამართი თქვენს ბრაუზერის Bookmark-ებში. საჯარო /admin ბმულით საიტზე ვერავინ შემოვა.'
                      : '💡 Tip: Bookmark this private URL in your browser. Public bots attempting to scan /admin are instantly cloaked and redirected.'}
                  </p>
                </div>
              </div>

              {/* Stealth Defense Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
                <div className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80 space-y-1">
                  <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isKa ? 'Stealth Honeypot' : 'Stealth Honeypot'}</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {isKa ? '/admin და /administrator ბმულები გადამისამართებულია მაღაზიაზე.' : 'Scanners trying /admin are cloaked and sent to storefront.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80 space-y-1">
                  <div className="flex items-center space-x-1.5 text-indigo-400 text-xs font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isKa ? 'Entropy 2^128 Token' : 'High Entropy Token'}</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {isKa ? 'უნიკალური 18-სიმბოლოიანი კოდი შეუძლებელს ხდის გამოცნობას.' : 'Cryptographic pseudo-random tokens prevent URL guessing.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80 space-y-1">
                  <div className="flex items-center space-x-1.5 text-amber-400 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{isKa ? 'Session Shield' : 'Session Shield'}</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {isKa ? 'მოითხოვს დაცულ პაროლს ადმინისტრატორის ანგარიშისთვის.' : 'Enforces cryptographic authentication for admin account.'}
                  </p>
                </div>
              </div>
            </div>

            {/* 2. ADMINISTRATOR PASSWORD MANAGEMENT */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8">
              <div className="flex items-center space-x-3 pb-5 border-b border-slate-100 mb-6">
                <div className="p-3 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200">
                  <Lock className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {isKa ? 'ადმინისტრატორის პაროლის მართვა' : 'Administrator Password Management'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isKa ? 'აქედან შეგიძლიათ შეცვალოთ ადმინ პანელის უსაფრთხოების პაროლი ნებისმიერ დროს.' : 'You can change the admin panel security password at any time.'}
                  </p>
                </div>
              </div>

              {/* Current Account Information Card */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {isKa ? 'ადმინის ელ-ფოსტა' : 'Admin Email'}
                  </p>
                  <p className="text-xs font-mono font-bold text-slate-900 dark:text-white">{user.email || 'admin@dbuystore.com'}</p>
                </div>
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {isKa ? 'სტატუსი' : 'Status'}
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                    {isKa ? '✓ ავტორიზებული ადმინი' : '✓ Authorized Admin'}
                  </span>
                </div>
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {isKa ? 'პაროლის სტატუსი' : 'Password Status'}
                  </p>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {isKa ? '🔒 დაცული პაროლი' : '🔒 Protected Password'}
                  </p>
                </div>
              </div>

              {/* Password Change Form */}
              <form onSubmit={handlePasswordChangeSubmit} className="max-w-xl space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isKa ? 'ძველი პაროლი (Current Password) *' : 'Current Password *'}
                  </label>
                  <input type="password"
                    required
                    value={oldPasswordInput}
                    onFocus={e => e.target.select()}
                    onClick={e => (e.target as HTMLInputElement).select()}
                    onChange={e => setOldPasswordInput(e.target.value)}
                    placeholder={isKa ? 'შეიყვანეთ მიმდინარე პაროლი...' : 'Enter current password...'}
                    className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:transition-opacity focus:placeholder:opacity-0 focus:placeholder:text-transparent"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {isKa ? 'ახალი პაროლი (New Password) *' : 'New Password *'}
                    </label>
                    <input type="password"
                      required
                      value={newPasswordInput}
                      onFocus={e => e.target.select()}
                      onClick={e => (e.target as HTMLInputElement).select()}
                      onChange={e => setNewPasswordInput(e.target.value)}
                      placeholder={isKa ? 'ახალი პაროლი...' : 'New password...'}
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:transition-opacity focus:placeholder:opacity-0 focus:placeholder:text-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {isKa ? 'გაიმეორეთ ახალი პაროლი *' : 'Confirm New Password *'}
                    </label>
                    <input type="password"
                      required
                      value={confirmPasswordInput}
                      onFocus={e => e.target.select()}
                      onClick={e => (e.target as HTMLInputElement).select()}
                      onChange={e => setConfirmPasswordInput(e.target.value)}
                      placeholder={isKa ? 'გაიმეორეთ ახალი პაროლი...' : 'Confirm new password...'}
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-amber-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:transition-opacity focus:placeholder:opacity-0 focus:placeholder:text-transparent"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md transition-colors flex items-center space-x-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isKa ? 'პაროლის განახლება' : 'Update Password'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Platform Security Defense Status */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 sm:p-8">
              <div className="flex items-center space-x-3 pb-4 border-b border-slate-100 mb-6">
                <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {isKa ? 'აქტიური უსაფრთხოების მექანიზმები (Security Defenses)' : 'Active Platform Security Defenses'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isKa ? 'საიტზე ჩართულია რეალურ დროში დაცვისა და გატეხვის საწინააღმდეგო სისტემები' : 'Real-time defense and attack prevention systems are active'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start space-x-3">
                  <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 mt-0.5">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      {isKa ? 'ბრუტფორსის (Brute-Force) საწინააღმდეგო ბლოკირება' : 'Anti-Brute Force Protection'}
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {isKa ? 'ავტორიზაციის 5 არასწორი მცდელობის შემდეგ სისტემა ავტომატურად ბლოკავს შემომავალ მოთხოვნებს 60 წამით.' : 'After 5 incorrect authorization attempts, incoming requests are blocked for 60 seconds.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start space-x-3">
                  <div className="p-2 rounded-xl bg-blue-100 text-blue-700 mt-0.5">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      {isKa ? 'უსაფრთხო ავთენტიფიკაცია & პაროლის აღდგენა' : 'Secure Authentication & Password Recovery'}
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {isKa ? 'მომხმარებლის მონაცემები დაცულია დაშიფვრით და პაროლის აღდგენის სისტემით.' : 'User credentials are secured with encryption and recovery verification.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start space-x-3">
                  <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 mt-0.5">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      {isKa ? 'XSS & Script Injection სანიტიზაცია' : 'XSS & Script Injection Sanitization'}
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {isKa ? 'ყველა შეყვანილი მონაცემი (სახელი, მისამართი, ელ-ფოსტა) იფილტრება მავნე კოდის ინექციისგან.' : 'All user input fields (name, address, email) are sanitized against malicious code injections.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start space-x-3">
                  <div className="p-2 rounded-xl bg-purple-100 text-purple-700 mt-0.5">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      {isKa ? 'ადმინ პანელის სრული იზოლაცია' : 'Admin Panel Isolation'}
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {isKa ? 'ადმინის მართვის პანელი და ლინკები სრულად დამალულია საიტის გარედან და მოითხოვს ადმინის სესიას.' : 'Admin control panel and routes are isolated and require an active admin session.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: MESSAGES & ZOHO EMAIL SETTINGS */}
        {activeTab === 'messages' && (
          <div className="space-y-8">
            
            {/* ZOHO MAIL SMTP CONFIGURATION PANEL */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center space-x-3.5">
                  <div className="p-3 rounded-2xl bg-blue-50 text-blue-600 border border-blue-200">
                    <Mail className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-base font-black text-slate-900 dark:text-white">
                        {isKa ? '📧 Zoho Mail (support@dbuystore.com) პარამეტრები' : '📧 Zoho Mail (support@dbuystore.com) Setup'}
                      </h3>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border flex items-center space-x-1 ${
                        hasServerPass ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${hasServerPass ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
                        <span>{hasServerPass ? (isKa ? 'აქტიურია (პაროლი შეყვანილია)' : 'Active (Password Saved)') : (isKa ? 'საჭიროებს პაროლს' : 'Password Required')}</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isKa 
                        ? 'პაროლის აღდგენის დროებითი კოდები და მომხმარებლის კითხვები იგზავნება ოფიციალური support@dbuystore.com ფოსტით.'
                        : 'Temporary recovery passwords and customer inquiry updates are dispatched via support@dbuystore.com.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestSmtp}
                    disabled={testingSmtp}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50"
                  >
                    {testingSmtp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>{testingSmtp ? (isKa ? 'მოწმდება...' : 'Testing...') : (isKa ? '⚡ Zoho SMTP კავშირის შემოწმება' : '⚡ Test Zoho SMTP Connection')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestOrderEmail}
                    disabled={sendingTestOrderEmail}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50"
                    title={isKa ? 'გააგზავნეთ სატესტო პროფესიონალური შეკვეთის დადასტურების ელ-ფოსტა' : 'Send a sample branded order receipt email to verify styling'}
                  >
                    {sendingTestOrderEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingBag className="w-4 h-4" />}
                    <span>{sendingTestOrderEmail ? (isKa ? 'იგზავნება...' : 'Sending...') : (isKa ? '🛍️ შეკვეთის იმეილის ტესტი' : '🛍️ Send Test Order Email')}</span>
                  </button>
                </div>
              </div>

              {/* SMTP Connection Result Banner */}
              {smtpTestResult && (
                <div className={`p-4 rounded-2xl border text-xs leading-relaxed transition-all ${
                  smtpTestResult.success 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}>
                  <div className="flex items-start space-x-2.5">
                    {smtpTestResult.success ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <p className="font-bold text-sm">
                        {smtpTestResult.success 
                          ? (isKa ? '✅ Zoho Mail SMTP წარმატებით დაკავშირდა!' : '✅ Zoho Mail SMTP Connected Successfully!')
                          : (isKa ? '❌ Zoho Mail-თან დაკავშირება ვერ მოხერხდა' : '❌ Zoho Mail Connection Failed')}
                      </p>
                      <p className="text-xs opacity-90">{smtpTestResult.message || smtpTestResult.error}</p>
                      {smtpTestResult.error && (
                        <p className="text-[11px] font-mono bg-white/60 p-2 rounded-lg mt-2 border border-red-200/60">
                          {smtpTestResult.error}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveSmtp} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* SMTP Host */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      {isKa ? 'SMTP სერვერის ჰოსტი (SMTP Host)' : 'SMTP Host'}
                    </label>
                    <select
                      value={['smtppro.zoho.com', 'smtppro.zoho.eu', 'smtp.zoho.com', 'smtp.zoho.eu', 'smtp.gmail.com', 'smtp-relay.brevo.com', 'smtp.resend.com'].includes(smtpForm.host) ? smtpForm.host : 'custom'}
                      onChange={e => {
                        if (e.target.value === 'custom') {
                          setSmtpForm({ ...smtpForm, host: '' });
                        } else {
                          setSmtpForm({ ...smtpForm, host: e.target.value });
                        }
                      }}
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono"
                    >
                      <option value="smtppro.zoho.com">smtppro.zoho.com (Zoho Workplace / Domain - Global)</option>
                      <option value="smtppro.zoho.eu">smtppro.zoho.eu (Zoho Workplace / Domain - Europe)</option>
                      <option value="smtp.zoho.com">smtp.zoho.com (Zoho Personal)</option>
                      <option value="smtp.zoho.eu">smtp.zoho.eu (Zoho Personal - Europe)</option>
                      <option value="smtp-relay.brevo.com">smtp-relay.brevo.com (Brevo / Sendinblue - 300 Free/Day)</option>
                      <option value="smtp.gmail.com">smtp.gmail.com (Google / Gmail App Password)</option>
                      <option value="smtp.resend.com">smtp.resend.com (Resend)</option>
                      <option value="custom">✏️ {isKa ? 'სხვა სერვერის ჩაწერა...' : 'Custom SMTP Host...'}</option>
                    </select>

                    {!['smtppro.zoho.com', 'smtppro.zoho.eu', 'smtp.zoho.com', 'smtp.zoho.eu', 'smtp.gmail.com', 'smtp-relay.brevo.com', 'smtp.resend.com'].includes(smtpForm.host) && (
                      <input type="text"
                        value={smtpForm.host}
                        onChange={e => setSmtpForm({ ...smtpForm, host: e.target.value })}
                        placeholder="e.g. smtp.example.com"
                        className="w-full mt-2 px-4 py-2 text-xs bg-white border border-blue-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>

                  {/* SMTP Port */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      {isKa ? 'SMTP პორტი (Port)' : 'SMTP Port'}
                    </label>
                    <select
                      value={smtpForm.port}
                      onChange={e => setSmtpForm({ ...smtpForm, port: parseInt(e.target.value, 10) })}
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono"
                    >
                      <option value={465}>465 (SSL / Secure Encrypted)</option>
                      <option value={587}>587 (TLS / STARTTLS)</option>
                    </select>
                  </div>

                  {/* Zoho Email User */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      {isKa ? 'გამომგზავნი ელ-ფოსტის მისამართი' : 'Sender Email Address'}
                    </label>
                    <input type="email"
                      required
                      value={smtpForm.user}
                      onChange={e => setSmtpForm({ ...smtpForm, user: e.target.value })}
                      placeholder="support@dbuystore.com"
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono font-bold text-slate-800 dark:text-slate-100"
                    />
                  </div>

                  {/* Zoho Mail Password or App Password */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      {isKa ? 'Zoho Mail-ის პაროლი / აპლიკაციის პაროლი (App Password) *' : 'Zoho Mail Password / App Password *'}
                    </label>
                    <div className="relative">
                      <input type={showSmtpPass ? 'text' : 'password'}
                        value={smtpForm.pass}
                        onChange={e => setSmtpForm({ ...smtpForm, pass: e.target.value })}
                        placeholder={hasServerPass ? '•••••••••••••••• (Saved on Server)' : (isKa ? 'შეიყვანეთ Zoho პაროლი...' : 'Enter Zoho password...')}
                        className="w-full pl-4 pr-10 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSmtpPass(!showSmtpPass)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        {showSmtpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <div className="text-[11px] text-slate-500 flex items-center space-x-1">
                    <span>💡 {isKa ? 'თუ Zoho-ში ჩართული გაქვთ 2FA, შეიყვანეთ App Password' : 'If Zoho 2FA is enabled, generate an App Password in Zoho Security settings.'}</span>
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-colors flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isKa ? 'SMTP პარამეტრების შენახვა' : 'Save SMTP Settings'}</span>
                  </button>
                </div>
              </form>

              {/* Zoho Instructions & Solutions Banner */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
                  <span>ℹ️</span>
                  <span>{isKa ? 'რატომ წერს Zoho "554 5.7.8 Access Restricted" და რა არის გამოსავალი?' : 'Why does Zoho return "554 5.7.8 Access Restricted" & Solution Options'}</span>
                </p>
                
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-[11px] text-amber-900 leading-relaxed">
                  <p className="font-bold text-amber-950">
                    {isKa 
                      ? '📌 Zoho-ს ოფიციალური შეზღუდვა:' 
                      : '📌 Zoho Mail Official Limitation:'}
                  </p>
                  <p>
                    {isKa 
                      ? 'Zoho Mail-ის უფასო (Forever Free) ტარიფზე 2021 წლის შემდეგ შექმნილ დომენურ ფოსტებზე (მაგ. support@dbuystore.com) Zoho-მ სრულად დაბლოკა გარეგანი SMTP/POP/IMAP წვდომა და ითხოვს $1-იან Paid Plan-ს.' 
                      : 'Zoho Mail has disabled external SMTP/IMAP/POP access on Free plans created after Dec 2021 for custom domains.'}
                  </p>
                </div>

                <div className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-200">
                  <p className="font-bold text-slate-900 dark:text-white">{isKa ? '💡 3 მარტივი გზა პრობლემის გადასაჭრელად:' : '💡 3 Simple Solutions:'}</p>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <li>
                      <strong>1. Brevo (Sendinblue) - {isKa ? '100% უფასო (300 იმეილი/დღეში)' : '100% Free (300 emails/day)'}:</strong> {isKa ? 'დარეგისტრირდით brevo.com-ზე (1 წუთში), აიღეთ უფასო SMTP key, აირჩიეთ ზემოთ smtp-relay.brevo.com და გააგზავნეთ support@dbuystore.com-ის სახელით.' : 'Sign up at brevo.com, copy your free SMTP key, select smtp-relay.brevo.com above and send from support@dbuystore.com.'}
                    </li>
                    <li>
                      <strong>2. Zoho Paid Plan ($1 / {isKa ? 'თვეში' : 'month'}):</strong> {isKa ? 'Zoho-ს $1-იან Mail Lite ტარიფზე გადასვლისას Zoho ავტომატურად ხსნის SMTP წვდომას.' : 'Upgrading Zoho to the $1/mo plan unlocks full SMTP access.'}
                    </li>
                    <li>
                      <strong>3. Google / Gmail App Password ({isKa ? 'უფასო' : 'Free'}):</strong> {isKa ? 'აირჩიეთ smtp.gmail.com (465) და გამოიყენეთ ნებისმიერი Gmail-ის 16-ნიშნა App Password.' : 'Select smtp.gmail.com and use a 16-character Gmail App Password.'}
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* CUSTOMER CONTACT MESSAGES INBOX */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center space-x-3">
                  <div className="p-3 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200">
                    <MessageSquare className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-base font-black text-slate-900 dark:text-white">
                        {isKa ? '📥 მომხმარებელთა შეტყობინებები (Contact Inbox)' : '📥 Customer Inquiries Inbox'}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:text-slate-200">
                        {contactMessages.length} {isKa ? 'წერილები' : 'total'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isKa ? 'საკონტაქტო ფორმიდან შემოსული ყველა კითხვა და შეტყობინება' : 'All inquiry forms submitted by users from the Contact page.'}
                    </p>
                  </div>
                </div>

                {/* Message Search */}
                <div className="relative min-w-[240px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type="text"
                    value={messageSearch}
                    onChange={e => setMessageSearch(e.target.value)}
                    placeholder={isKa ? 'ძებნა სახელით, ფოსტით, თემით...' : 'Search messages...'}
                    className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Messages Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse text-slate-900 dark:text-gray-100">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-gray-300 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3 px-4">{isKa ? 'თარიღი' : 'Date'}</th>
                      <th className="py-3 px-4">{isKa ? 'მომხმარებელი' : 'Customer'}</th>
                      <th className="py-3 px-4">{isKa ? 'თემა / შეკვეთა #' : 'Subject / Order #'}</th>
                      <th className="py-3 px-4">{isKa ? 'შეტყობინების ტექსტი' : 'Message Preview'}</th>
                      <th className="py-3 px-4">{isKa ? 'სტატუსი' : 'Status'}</th>
                      <th className="py-3 px-4 text-right">{isKa ? 'მოქმედება' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-gray-100">
                    {contactMessages
                      .filter(m => {
                        if (!messageSearch.trim()) return true;
                        const q = messageSearch.toLowerCase();
                        return (
                          m.name?.toLowerCase().includes(q) ||
                          m.email?.toLowerCase().includes(q) ||
                          m.subject?.toLowerCase().includes(q) ||
                          m.message?.toLowerCase().includes(q) ||
                          m.orderNumber?.toLowerCase().includes(q)
                        );
                      })
                      .map(msg => (
                        <tr key={msg.id} className={`hover:bg-slate-50/80 dark:hover:bg-slate-800 transition-colors ${msg.status === 'unread' ? 'bg-blue-50/30 dark:bg-blue-950/35 font-semibold' : 'bg-white dark:bg-slate-900 odd:bg-white even:bg-slate-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-800/60'}`}>
                          <td className="py-3.5 px-4 text-slate-500 dark:text-gray-300 whitespace-nowrap text-[11px]">
                            {new Date(msg.createdAt).toLocaleString(isKa ? 'ka-GE' : 'en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-slate-900 dark:text-white">{msg.name}</p>
                            <a href={`mailto:${msg.email}`} className="text-blue-600 dark:text-blue-400 font-mono text-[11px] hover:underline">
                              {msg.email}
                            </a>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-slate-800 dark:text-gray-100">{msg.subject}</p>
                            {msg.orderNumber && (
                              <span className="inline-block text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-gray-300 font-mono mt-0.5">
                                #{msg.orderNumber}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 max-w-[280px]">
                            <p className="line-clamp-2 text-slate-600 dark:text-gray-300 text-xs">
                              {msg.message}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {msg.status === 'unread' ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700">
                                🔴 {isKa ? 'წაუკითხავი' : 'Unread'}
                              </span>
                            ) : msg.status === 'replied' ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700">
                                ✅ {isKa ? 'უპასუხა' : 'Replied'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-gray-200 border border-slate-200 dark:border-slate-700">
                                👁️ {isKa ? 'წაკითხული' : 'Read'}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMessage(msg);
                                if (msg.status === 'unread') handleMarkMessageRead(msg.id, 'read');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-gray-200 text-xs font-bold transition-colors cursor-pointer"
                            >
                              {isKa ? 'ნახვა' : 'View'}
                            </button>
                            <a
                              href={`mailto:${msg.email}?subject=Re: ${encodeURIComponent(msg.subject)} [DBUY Support]`}
                              onClick={() => handleMarkMessageRead(msg.id, 'replied')}
                              className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-bold transition-colors"
                            >
                              <Send className="w-3 h-3 mr-1" />
                              <span>{isKa ? 'პასუხი' : 'Reply'}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="p-1.5 rounded-lg text-slate-400 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                              title="Delete Message"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}

                    {contactMessages.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400">
                          <MessageSquare className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                          <p className="font-bold text-slate-600 dark:text-slate-300">
                            {isKa ? 'შეტყობინებები ჯერ არ არის' : 'No contact messages yet'}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {isKa ? 'საკონტაქტო გვერდიდან გამოგზავნილი წერილები გამოჩნდება აქ.' : 'Messages sent from the Contact page will appear here.'}
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* MESSAGE DETAIL MODAL */}
            {selectedMessage && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
                <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden p-6 sm:p-8 space-y-6">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                    <div className="flex items-center space-x-3">
                      <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-black text-slate-900 dark:text-white">{selectedMessage.subject}</h3>
                        <p className="text-xs text-slate-500">
                          {new Date(selectedMessage.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedMessage(null)}
                      className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-4 text-xs text-slate-700 dark:text-slate-200">
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2">
                      <p><strong>{isKa ? 'გამომგზავნი:' : 'From:'}</strong> {selectedMessage.name} (&lt;<a href={`mailto:${selectedMessage.email}`} className="text-blue-600 hover:underline">{selectedMessage.email}</a>&gt;)</p>
                      {selectedMessage.orderNumber && (
                        <p><strong>{isKa ? 'შეკვეთის ნომერი:' : 'Order #:'}</strong> #{selectedMessage.orderNumber}</p>
                      )}
                      <p><strong>{isKa ? 'ოფიციალური მიმღები:' : 'Delivered to:'}</strong> support@dbuystore.com</p>
                    </div>

                    <div className="space-y-2">
                      <p className="font-bold text-slate-900 dark:text-white">{isKa ? 'შეტყობინების ტექსტი:' : 'Message Body:'}</p>
                      <div className="p-4 rounded-2xl bg-white border border-slate-200 text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed font-sans shadow-xs">
                        {selectedMessage.message}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(selectedMessage.id)}
                      className="px-4 py-2 rounded-xl text-red-600 hover:bg-red-50 text-xs font-bold transition-colors cursor-pointer"
                    >
                      {isKa ? 'წაშლა' : 'Delete'}
                    </button>

                    <a
                      href={`mailto:${selectedMessage.email}?subject=Re: ${encodeURIComponent(selectedMessage.subject)} [DBUY Support]`}
                      onClick={() => handleMarkMessageRead(selectedMessage.id, 'replied')}
                      className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-colors flex items-center space-x-2"
                    >
                      <Send className="w-4 h-4" />
                      <span>{isKa ? 'პასუხის გაგზავნა (Email Reply)' : 'Reply via Email'}</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* TAB 7: REVIEWS MODERATION & STORE PERFORMANCE */}
        {activeTab === 'reviews' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <UnifiedAdminPanel products={products} />
          </div>
        )}

        {/* TAB 8: SUPPLIER VAULT & NET PROFIT CALCULATOR */}
        {activeTab === 'supplier_vault' && (
          <SupplierVaultTab
            products={products}
            vault={supplierVault}
            globalTaxFeePercent={globalTaxFeePercent}
            onGlobalTaxFeePercentChange={handleGlobalTaxFeePercentChange}
            onUpdateEntry={handleUpdateSupplierVaultEntry}
            onBulkUpdateVault={setSupplierVault}
            highlightedProductId={highlightedVaultProductId}
            onClearHighlight={handleClearVaultHighlight}
            onJumpToCatalogProduct={(productId) => {
              setProductSearch(productId);
              setActiveTab('products');
            }}
            isKa={isKa}
            isHydrating={isVaultHydrating}
            isHydrated={isVaultHydrated}
            loadError={vaultLoadError}
            saveStatus={vaultSaveStatus}
            saveError={vaultSaveError}
            lastSavedAt={vaultLastSavedAt}
            rowStatuses={vaultRowStatuses}
            rowErrors={vaultRowErrors}
            onRetryHydrate={() => hydrateSupplierVaultFromD1()}
          />
        )}

      </div>

      {/* Add / Edit Billboard Modal */}
      {isBillboardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setIsBillboardModalOpen(false)} />

          <div className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden z-10 p-6 sm:p-8 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto space-y-6">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    {editingBillboard
                      ? (isKa ? 'ბილბორდის რედაქტირება' : 'Edit Billboard')
                      : (isKa ? 'ახალი ბილბორდის დამატება' : 'Add New Billboard')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isKa ? 'შეცვალეთ ბილბორდის სურათი, სათაურები, ფასდაკლების აქცია და დაკავშირებული პროდუქტი.' : 'Customize billboard image, headlines, discount promotions, and linked store product.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsBillboardModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBillboardSubmit} className="space-y-5">
              
              {/* 1. Quick Store Product Picker (Autofill) */}
              <div className="p-4 bg-blue-50/70 rounded-2xl border border-blue-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900 flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>{isKa ? 'სწრაფი არჩევა მაღაზიის პროდუქტებიდან (Autofill)' : 'Quick Store Product Picker (Autofill)'}</span>
                  </span>
                  <span className="text-[11px] text-blue-600">{isKa ? 'დააჭირეთ პროდუქტს მონაცემების გადმოსატანად' : 'Click a product to auto-fill billboard details'}</span>
                </div>
                <div className="flex items-center space-x-2 overflow-x-auto pb-1.5">
                  {products.slice(0, 10).map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => handleAutoFillFromProduct(prod.id)}
                      className={`shrink-0 flex items-center space-x-2 p-1.5 rounded-xl border bg-white text-left transition-all cursor-pointer ${
                        billboardForm.productId === prod.id
                          ? 'border-blue-600 ring-2 ring-blue-500/30'
                          : 'border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <CachedImage
                        src={prod.image}
                        alt={prod.title}
                        className="w-8 h-8 rounded-lg object-cover bg-slate-950 shrink-0"
                      />
                      <div className="max-w-[100px]">
                        <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">{prod.title}</p>
                        <p className="text-[10px] text-blue-600 font-black">{formatPrice(prod.price)}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Main Product Image Setting */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                    🖼️ {isKa ? 'ბილბორდის მთავარი სურათი (Main Product Showcase Image) *' : 'Main Product Showcase Image *'}
                  </label>
                  <div className="flex items-center space-x-1 bg-slate-100 p-0.5 rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => setBillboardImageMode('url')}
                      className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                        billboardImageMode === 'url' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isKa ? 'URL ბმული' : 'URL Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillboardImageMode('upload')}
                      className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                        billboardImageMode === 'upload' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isKa ? 'ფაილის ატვირთვა' : 'Upload File'}
                    </button>
                  </div>
                </div>

                {billboardImageMode === 'upload' ? (
                  <div
                    onClick={() => billboardFileInputRef.current?.click()}
                    className="p-6 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl bg-slate-50 hover:bg-blue-50/20 text-center cursor-pointer transition-colors"
                  >
                    <input
                      ref={billboardFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden dark:bg-slate-800 dark:text-white dark:border-slate-700 dark:placeholder-slate-400"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) processBillboardImageFile(file);
                      }}
                    />
                    <UploadCloud className="w-8 h-8 text-blue-500 mx-auto mb-2" />
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{isKa ? 'დააჭირეთ სურათის ასატვირთად' : 'Click to upload image'}</p>
                    <p className="text-[11px] text-slate-500">{isKa ? 'PNG, JPG, WEBP (ავტომატური ოპტიმიზაცია)' : 'PNG, JPG, WEBP (Auto optimized)'}</p>
                  </div>
                ) : (
                  <input type="text"
                    required
                    value={billboardForm.image}
                    onChange={e => setBillboardForm({ ...billboardForm, image: e.target.value })}
                    placeholder="https://images.unsplash.com/photo-..."
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                )}

                {/* Interactive Drag-to-Pan Image Preview Canvas */}
                {billboardForm.image && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
                        <Eye className="w-4 h-4 text-blue-600" />
                        <span>{isKa ? 'სურათის პოზიცია & ცოცხალი გადახედვა (Focal Point)' : 'Image Focal Point & Live Interactive Preview'}</span>
                      </span>
                      <span className="text-[11px] font-mono font-bold bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full border border-blue-200">
                        {isKa ? `ვერტიკალური პოზიცია: ${billboardForm.image_position_y ?? 50}%` : `Vertical Position: ${billboardForm.image_position_y ?? 50}%`}
                      </span>
                    </div>

                    <div
                      ref={imagePreviewContainerRef}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleImageDragStart(e.clientY);
                      }}
                      onMouseMove={(e) => {
                        handleImageDragMove(e.clientY);
                      }}
                      onMouseUp={handleImageDragEnd}
                      onMouseLeave={handleImageDragEnd}
                      onTouchStart={(e) => {
                        if (e.touches.length > 0) {
                          handleImageDragStart(e.touches[0].clientY);
                        }
                      }}
                      onTouchMove={(e) => {
                        if (e.touches.length > 0) {
                          handleImageDragMove(e.touches[0].clientY);
                        }
                      }}
                      onTouchEnd={handleImageDragEnd}
                      className={`relative w-full h-56 rounded-2xl overflow-hidden bg-slate-950 border-2 select-none transition-colors ${
                        isDraggingImage
                          ? 'cursor-grabbing border-blue-500 ring-4 ring-blue-500/20'
                          : 'cursor-grab border-slate-700 hover:border-blue-400'
                      }`}
                    >
                      <CachedImage
                        src={billboardForm.image}
                        alt="Billboard Live Focal Preview"
                        className="w-full h-full object-cover pointer-events-none transition-none"
                        style={{
                          objectPosition: `center ${billboardForm.image_position_y ?? 50}%`
                        }}
                      />

                      {/* Semi-transparent Overlay Badge */}
                      <div className="absolute inset-0 bg-black/20 pointer-events-none flex items-center justify-center">
                        <div className={`px-4 py-2 rounded-full backdrop-blur-md border text-xs font-bold transition-all shadow-lg flex items-center space-x-2 ${
                          isDraggingImage
                            ? 'bg-blue-600/90 text-white border-blue-300 scale-105'
                            : 'bg-black/60 text-white border-white/30 hover:bg-black/80'
                        }`}>
                          <span className="text-base leading-none">↕</span>
                          <span>
                            {isDraggingImage
                              ? (isKa ? 'გადააადგილეთ...' : 'Dragging...')
                              : (isKa ? '↕ Drag to reposition (გადააადგილეთ)' : '↕ Drag to reposition')}
                          </span>
                        </div>
                      </div>

                      {/* Live Badge in Top-Left */}
                      <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-3 py-1 rounded-xl text-[11px] font-mono font-bold text-white border border-white/20 shadow-md pointer-events-none">
                        Y: {billboardForm.image_position_y ?? 50}%
                      </div>
                    </div>

                    {/* Quick Focal Presets */}
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-500">
                        {isKa ? 'სწრაფი პოზიციონირება:' : 'Quick Focal Presets:'}
                      </span>
                      <div className="flex items-center space-x-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setBillboardForm(prev => ({ ...prev, image_position_y: 0 }))}
                          className={`px-2.5 py-1 rounded-lg border font-bold transition-all cursor-pointer ${
                            (billboardForm.image_position_y ?? 50) === 0
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 dark:text-slate-200 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {isKa ? 'ზედა (0%)' : 'Top (0%)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBillboardForm(prev => ({ ...prev, image_position_y: 50 }))}
                          className={`px-2.5 py-1 rounded-lg border font-bold transition-all cursor-pointer ${
                            (billboardForm.image_position_y ?? 50) === 50
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 dark:text-slate-200 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {isKa ? 'ცენტრი (50%)' : 'Center (50%)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBillboardForm(prev => ({ ...prev, image_position_y: 100 }))}
                          className={`px-2.5 py-1 rounded-lg border font-bold transition-all cursor-pointer ${
                            (billboardForm.image_position_y ?? 50) === 100
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-100 text-slate-700 dark:text-slate-200 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {isKa ? 'ქვედა (100%)' : 'Bottom (100%)'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Background Gradient / Preset Colors */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-2">
                  🎨 {isKa ? 'ფონის გრადიენტი (Background Atmosphere Gradient)' : 'Background Atmosphere Gradient'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {billboardGradients.map((grad, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setBillboardForm({ ...billboardForm, bgGradient: grad.value })}
                      className={`p-2.5 rounded-xl border text-left flex items-center space-x-2.5 transition-all cursor-pointer ${
                        billboardForm.bgGradient === grad.value
                          ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/50'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-gradient-to-br ${grad.value} shrink-0 border border-slate-700 shadow-xs`} />
                      <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">{grad.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Ambient Background Texture URL */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  🌌 {isKa ? 'ფონის ბუნდოვანი სურათი (Ambient Lifestyle Background URL - Optional)' : 'Ambient Lifestyle Background URL (Optional)'}
                </label>
                <input type="text"
                  value={billboardForm.bgImage || ''}
                  onChange={e => setBillboardForm({ ...billboardForm, bgImage: e.target.value })}
                  placeholder={isKa ? 'https://images.unsplash.com/... (ფონის მსუბუქი ეფექტისთვის)' : 'https://images.unsplash.com/... (for subtle mood overlay)'}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              {/* 5. Bilingual Titles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    🇬🇪 ქართული სათაური (Georgian Headline) *
                  </label>
                  <input type="text"
                    required
                    value={billboardForm.titleKa}
                    onChange={e => setBillboardForm({ ...billboardForm, titleKa: e.target.value })}
                    placeholder="მაგ: ფლაგმანი უკაბელო ყურსასმენი"
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    🇬🇧 ინგლისური სათაური (English Headline) *
                  </label>
                  <input type="text"
                    required
                    value={billboardForm.title}
                    onChange={e => setBillboardForm({ ...billboardForm, title: e.target.value })}
                    placeholder="e.g. Next-Gen ANC Wireless Headphones"
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-semibold"
                  />
                </div>
              </div>

              {/* 6. Bilingual Subtitles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    🇬🇪 ქართული აღწერა (Georgian Subtitle)
                  </label>
                  <textarea 
                    rows={2}
                    value={billboardForm.subtitleKa}
                    onChange={e => setBillboardForm({ ...billboardForm, subtitleKa: e.target.value })}
                    placeholder="მოკლე სარეკლამო აღწერა ქართულად..."
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100 mb-1">
                    🇬🇧 ინგლისური აღწერა (English Subtitle)
                  </label>
                  <textarea 
                    rows={2}
                    value={billboardForm.subtitle}
                    onChange={e => setBillboardForm({ ...billboardForm, subtitle: e.target.value })}
                    placeholder="Short promotional subtitle in English..."
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* 7. Badges, Pricing & Discounts */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🏷️ Badge (EN)
                  </label>
                  <input type="text"
                    value={billboardForm.badge || ''}
                    onChange={e => setBillboardForm({ ...billboardForm, badge: e.target.value })}
                    placeholder="Flagship Audio"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🏷️ Badge (KA)
                  </label>
                  <input type="text"
                    value={billboardForm.badgeKa || ''}
                    onChange={e => setBillboardForm({ ...billboardForm, badgeKa: e.target.value })}
                    placeholder="ტოპ შეთავაზება"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🔥 Discount Tag
                  </label>
                  <input type="text"
                    value={billboardForm.discountTag || ''}
                    onChange={e => setBillboardForm({ ...billboardForm, discountTag: e.target.value })}
                    placeholder="-27% OFF"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-bold text-rose-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    💰 Display Price
                  </label>
                  <input type="text"
                    value={billboardForm.priceTag || ''}
                    onChange={e => setBillboardForm({ ...billboardForm, priceTag: e.target.value })}
                    placeholder="$79.99"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-bold"
                  />
                </div>
              </div>

              {/* 8. Button Labels & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🔘 {isKa ? 'ღილაკის ტექსტი (KA)' : 'Button Label (KA)'}
                  </label>
                  <input type="text"
                    value={billboardForm.buttonTextKa || ''}
                    onChange={e => setBillboardForm({ ...billboardForm, buttonTextKa: e.target.value })}
                    placeholder="ყურსასმენის შეძენა"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    🔘 {isKa ? 'ღილაკის ტექსტი (EN)' : 'Button Label (EN)'}
                  </label>
                  <input type="text"
                    value={billboardForm.buttonText || ''}
                    onChange={e => setBillboardForm({ ...billboardForm, buttonText: e.target.value })}
                    placeholder="Shop Now"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    📂 {isKa ? 'კატეგორია' : 'Category'}
                  </label>
                  <select
                    value={normalizeProductCategory(billboardForm.category)}
                    onChange={e => setBillboardForm({ ...billboardForm, category: e.target.value as any })}
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-semibold"
                  >
                    {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 9. Active Status Toggle */}
              <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {isKa ? 'სტატუსი: აქტიური ბილბორდი' : 'Status: Active Billboard'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isKa ? 'თუ გათიშავთ, ეს სლაიდი როტაციაში არ გამოჩნდება' : 'If deactivated, this slide will not appear in storefront rotation'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={billboardForm.isActive}
                  onChange={e => setBillboardForm({ ...billboardForm, isActive: e.target.checked })}
                  className="w-5 h-5 rounded-md text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
              </div>

              {/* Form Buttons */}
              <div className="pt-2 flex items-center justify-end space-x-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsBillboardModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
                >
                  {isKa ? 'გაუქმება' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-600/30 transition-all flex items-center space-x-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {editingBillboard
                      ? (isKa ? 'ცვლილებების შენახვა' : 'Save Changes')
                      : (isKa ? 'ბილბორდის დამატება' : 'Add Billboard')}
                  </span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setIsProductModalOpen(false)} />

          <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden z-10 p-6 sm:p-8 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsProductModalOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-slate-700 dark:text-slate-200 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pr-10">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingProduct
                  ? (isKa ? 'პროდუქტის რედაქტირება' : 'Edit Product')
                  : (isKa ? 'ახალი პროდუქტის დამატება' : 'Add New Product')}
              </h3>

              {editingProduct && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenSocialShare(editingProduct)}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-pink-600 hover:opacity-95 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
                    title={isKa ? 'სარეკლამო პოსტი (Facebook & Instagram)' : 'Social Ad Post (FB & IG)'}
                  >
                    <Megaphone className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isKa ? 'სარეკლამო პოსტი (FB/IG)' : 'Social Ad Post'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenYouTubeShorts(editingProduct)}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:opacity-95 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
                    title={isKa ? 'YouTube Shorts პუბლიკატორი' : 'YouTube Shorts Publisher'}
                  >
                    <YouTubeShortsLogo size="xs" showHoverEffect={false} />
                    <span>YouTube Shorts</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenKlingStudio(editingProduct)}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:opacity-95 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
                    title={isKa ? 'Kling AI 9:16 ვიდეო გენერატორი' : 'Generate 9:16 Video with Kling AI'}
                  >
                    <Video className="w-3.5 h-3.5 text-amber-300" />
                    <span>Kling AI Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleImportReviewsButtonClick(editingProduct)}
                    disabled={isAutoFetchingProductReviews}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
                    title={isKa ? 'Amazon-ის შეფასებების იმპორტი (Import Reviews)' : 'Import Amazon Customer Reviews'}
                  >
                    {isAutoFetchingProductReviews ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    ) : (
                      <Star className="w-3.5 h-3.5 fill-amber-200 text-amber-100" />
                    )}
                    <span>Import Reviews</span>
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isKa ? 'პროდუქტის სათაური (EN) *' : 'Product Title (EN) *'}
                </label>
                <input type="text"
                  required
                  value={prodForm.title ?? ''}
                  onChange={e => setProdForm({ ...prodForm, title: e.target.value })}
                  placeholder=""
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isKa ? 'პროდუქტის სათაური ქართულად (KA)' : 'Product Title in Georgian (KA)'}
                </label>
                <input type="text"
                  value={prodForm.titleKa ?? ''}
                  onChange={e => setProdForm({ ...prodForm, titleKa: e.target.value })}
                  placeholder=""
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              {/* Product URL Slug (Auto-generated from title, fully editable) */}
              <div className="bg-slate-50/80 p-3 rounded-2xl border border-slate-200/80 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    {isKa ? 'პროდუქტის URL მისამართი (Slug)' : 'Product URL Slug'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const autoSlug = generateCleanSlug(prodForm.title || prodForm.titleKa || 'product');
                      setProdForm({ ...prodForm, customSlug: autoSlug });
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{isKa ? 'სათაურიდან გენერირება' : 'Reset from Title'}</span>
                  </button>
                </div>
                <div className="flex items-center space-x-1.5 bg-white px-3 py-2 rounded-xl border border-slate-200">
                  <span className="text-xs text-slate-400 select-none font-mono">/product/{editingProduct ? editingProduct.id : 'prod-id'}/</span>
                  <input type="text"
                    value={prodForm.customSlug || ''}
                    onChange={e => setProdForm({ ...prodForm, customSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })}
                    placeholder=""
                    className="flex-1 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-hidden"
                  />
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  {isKa 
                    ? 'ეს ტექსტი ავტომატურად ჯდება პროდუქტის უნიკალურ ბმულში (მაგ: /product/prod-2/Mechanical-Wireless-Keyboard). შეგიძლიათ თავისუფლად ჩაასწოროთ.'
                    : 'This slug is included in the canonical product URL (e.g. /product/prod-2/mechanical-wireless-keyboard). You can edit it manually.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isKa ? 'კატეგორია *' : 'Category *'}
                  </label>
                  <select
                    value={normalizeProductCategory(prodForm.category, prodForm.title)}
                    onChange={e => setProdForm({ ...prodForm, category: e.target.value as Product['category'] })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden font-medium cursor-pointer"
                  >
                    {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isKa ? 'ბეიჯის იარლიყი' : 'Badge Label'}
                    </label>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(prodForm.badge)}
                      onClick={() =>
                        setProdForm({
                          ...prodForm,
                          badge: prodForm.badge ? '' : (promotionConfig.activeCampaign || 'Black Friday'),
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer"
                      title={isKa ? 'ბეიჯის ჩვენება / დამალვა' : 'Show or hide badge label on storefront'}
                    >
                      <span className={prodForm.badge ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                        {prodForm.badge ? (isKa ? 'ჩართულია' : 'On') : (isKa ? 'გამორთულია' : 'Off')}
                      </span>
                      <span
                        className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
                          prodForm.badge ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 mt-0.5 rounded-full bg-white shadow-xs transition-transform ${
                            prodForm.badge ? 'translate-x-3.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                  <select
                    value={prodForm.badge ?? ''}
                    onChange={e => setProdForm({ ...prodForm, badge: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden cursor-pointer"
                  >
                    {EDIT_PRODUCT_BADGE_OPTIONS.map((opt) => (
                      <option
                        key={opt.value || 'none'}
                        value={opt.value}
                        className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      >
                        {isKa ? opt.labelKa : opt.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {isKa ? 'ფასი ($ USD) *' : 'Price ($ USD) *'}
                  </label>
                  <input type="number"
                    step="0.01"
                    required
                    value={prodForm.price === '' || prodForm.price === 0 ? '' : prodForm.price}
                    onChange={e => setProdForm({ ...prodForm, price: e.target.value === '' ? ('' as any) : Number(e.target.value) })}
                    placeholder=""
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {isKa ? 'ძველი ფასი ($)' : 'Orig Price ($)'}
                  </label>
                  <input type="number"
                    step="0.01"
                    value={prodForm.origPrice === '' || prodForm.origPrice === undefined || prodForm.origPrice === 0 ? '' : prodForm.origPrice}
                    onChange={e => setProdForm({ ...prodForm, origPrice: e.target.value === '' ? ('' as any) : Number(e.target.value) })}
                    placeholder=""
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {isKa ? 'მარაგი (ერთეული)' : 'Stock Units'}
                  </label>
                  <input type="number"
                    value={prodForm.stock === '' || prodForm.stock === undefined ? '' : prodForm.stock}
                    onChange={e => setProdForm({ ...prodForm, stock: e.target.value === '' ? ('' as any) : Number(e.target.value) })}
                    placeholder=""
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Product Images Manager: Up to 5 Images Support */}
              <div className="space-y-3 bg-slate-50/80 p-4 rounded-3xl border border-slate-200/80">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center space-x-2">
                    <label className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
                      <ImageIcon className="w-4 h-4 text-blue-600" />
                      <span>{isKa ? 'პროდუქტის სურათები' : 'Product Images'}</span>
                    </label>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      prodForm.images.length >= 5
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-blue-100 text-blue-700 border border-blue-200'
                    }`}>
                      {prodForm.images.length}/5
                    </span>
                  </div>

                  <div className="flex items-center space-x-2">
                    {/* Vision AI Auto-Fill from Primary Image Button */}
                    <button
                      type="button"
                      disabled={isVisionGenerating || (prodForm.images.length === 0 && !prodForm.image)}
                      onClick={handleVisionAutoFill}
                      className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white font-extrabold text-[11px] shadow-sm flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                      title={isKa ? 'სურათის ანალიზი და მონაცემების ავტო-შევსება' : 'Vision AI: Identify product from image & auto-fill title, description & features'}
                    >
                      {isVisionGenerating ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                          <span>{isKa ? 'ანალიზი...' : 'Analyzing Image...'}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                          <span>{isKa ? '✨ სურათიდან ავტო-შევსება' : '✨ Auto-Fill from Image'}</span>
                        </>
                      )}
                    </button>

                    {/* Mode switcher */}
                    <div className="inline-flex p-0.5 bg-white rounded-xl border border-slate-200 text-[11px] shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setImageInputMode('upload')}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition-all flex items-center space-x-1 cursor-pointer ${
                          imageInputMode === 'upload'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <Upload className="w-3 h-3" />
                        <span>{isKa ? 'ატვირთვა' : 'Upload'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageInputMode('url')}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition-all flex items-center space-x-1 cursor-pointer ${
                          imageInputMode === 'url'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <LinkIcon className="w-3 h-3" />
                        <span>{isKa ? 'ლინკი (URL)' : 'Link (URL)'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {isKa 
                    ? 'შეგიძლიათ დაამატოთ 5-მდე სურათი. პირველი სურათი (⭐ მთავარი) გამოჩნდება კატალოგში.'
                    : 'You can add up to 5 images. The first image (⭐ Primary) is displayed on catalog cards.'}
                </p>

                {/* Upload or URL Inputs */}
                {imageInputMode === 'upload' ? (
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/png, image/jpeg, image/jpg, image/webp, image/gif, image/svg+xml"
                      onChange={handleFileInputChange}
                      className="hidden dark:bg-slate-800 dark:text-white dark:border-slate-700 dark:placeholder-slate-400"
                    />

                    {/* Drag and drop dropzone */}
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => {
                        if (prodForm.images.length >= 5) {
                          addToast(isKa ? 'მაქსიმუმ 5 სურათია დაშვებული' : 'Maximum 5 images allowed', 'warning');
                        } else {
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all ${
                        isDragging
                          ? 'border-blue-500 bg-blue-50/80 scale-[1.01]'
                          : prodForm.images.length >= 5
                          ? 'border-slate-200 bg-slate-100 opacity-80 cursor-not-allowed'
                          : 'border-slate-300 bg-white hover:border-blue-500 hover:bg-blue-50/30'
                      }`}
                    >
                      <div className="flex flex-col items-center justify-center space-y-1.5 py-1">
                        <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                          <UploadCloud className="w-4 h-4" />
                        </div>
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {prodForm.images.length >= 5
                            ? (isKa ? 'მიღწეულია 5 სურათის ლიმიტი' : '5 images limit reached')
                            : (isKa ? 'დააჭირეთ ან გადმოათრიეთ სურათები (1-5 ფაილი)' : 'Click to select or drag & drop images (1-5 files)')}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          PNG, JPG, WEBP, GIF
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <input type="text"
                        value={newImageUrl}
                        onChange={e => setNewImageUrl(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddImageUrl();
                          }
                        }}
                        placeholder=""
                        disabled={prodForm.images.length >= 5}
                        className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden disabled:bg-slate-100"
                      />
                      <button
                        type="button"
                        onClick={handleAddImageUrl}
                        disabled={prodForm.images.length >= 5 || !newImageUrl.trim()}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs flex items-center space-x-1 transition-all cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isKa ? 'დამატება' : 'Add Image'}</span>
                      </button>
                    </div>

                    {/* Presets Quick Selector */}
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isKa ? 'სწრაფი ფოტო-შაბლონები (დააჭირეთ დასამატებლად):' : 'Quick image presets (click to add):'}
                      </span>
                      <div className="flex items-center space-x-2 overflow-x-auto pb-1">
                        {presetImages.map((preset, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => appendProdImage(preset.url, preset.label)}
                            disabled={prodForm.images.length >= 5}
                            className="shrink-0 p-1 rounded-xl border border-slate-200 bg-white hover:border-blue-500 transition-all disabled:opacity-40 cursor-pointer"
                            title={preset.label}
                          >
                            <CachedImage
                              src={preset.url}
                              alt={preset.label}
                              className="w-9 h-9 object-cover rounded-lg"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 5-Images Gallery Grid Preview */}
                {prodForm.images.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/60 space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block">
                        {isKa ? `დამატებული სურათები (${prodForm.images.length}/5):` : `Added Gallery Images (${prodForm.images.length}/5):`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {prodForm.images.map((imgUrl, idx) => {
                        return (
                          <div
                            key={idx}
                            className={`relative p-2 rounded-2xl border transition-all flex items-center space-x-2.5 bg-white ${
                              idx === 0
                                ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="relative shrink-0">
                              <CachedImage
                                src={imgUrl}
                                alt={`Product img ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-14 h-14 object-cover rounded-xl border border-slate-100 bg-slate-50"
                              />
                            </div>
                            <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                              <div className="flex items-center justify-between">
                                <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${
                                  idx === 0
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 text-slate-600 dark:text-slate-300'
                                }`}>
                                  {idx === 0 ? (isKa ? '⭐ მთავარი' : '⭐ Cover') : `#${idx + 1}`}
                                </span>
                                
                                <div className="flex items-center space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => removeProdImage(idx)}
                                    className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    title={isKa ? 'სურათის წაშლა' : 'Delete image'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center space-x-1 mt-1.5">
                                {idx !== 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setPrimaryProdImage(idx)}
                                    className="text-[10px] font-bold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                                  >
                                    {isKa ? 'მთავარად' : 'Set Cover'}
                                  </button>
                                )}
                                <div className="ml-auto flex items-center space-x-0.5">
                                  {idx > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => moveProdImage(idx, 'left')}
                                      className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                                      title="Move left"
                                    >
                                      <ArrowLeft className="w-3 h-3" />
                                    </button>
                                  )}
                                  {idx < prodForm.images.length - 1 && (
                                    <button
                                      type="button"
                                      onClick={() => moveProdImage(idx, 'right')}
                                      className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                                      title="Move right"
                                    >
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* AI Marketing Ad Copywriter Banner */}
              <div className="bg-gradient-to-br from-blue-900 via-indigo-900 to-slate-900 p-4 rounded-3xl text-white shadow-xl border border-blue-500/30 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <div className="p-1.5 rounded-xl bg-blue-500/20 border border-blue-400/30 text-amber-300">
                        <Sparkles className="w-4 h-4 animate-pulse" />
                      </div>
                      <span className="font-extrabold text-sm tracking-wide text-white">
                        {isKa ? 'AI აღწერების გენერატორი (სურათებისა და სათაურის მიხედვით)' : 'AI Description Generator (From Images & Title)'}
                      </span>
                    </div>
                    <p className="text-xs text-blue-200 leading-relaxed max-w-xl">
                      {isKa 
                        ? 'ატვირთული სურათებისა და სათაურის მიხედვით ქმნის გაყიდვებზე ორიენტირებულ მიმზიდველ სარეკლამო აღწერას (ქართულად & ინგლისურად), 4 მთავარ მახასიათებელს და SEO ბმულს.'
                        : 'Analyzes your uploaded photos and title to craft high-converting, benefit-driven product descriptions (EN & KA), 4 key selling points, and SEO slug.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isGeneratingCopy || (!prodForm.title?.trim() && !prodForm.titleKa?.trim() && prodForm.images.length === 0)}
                    onClick={() => handleGenerateAdCopy('all')}
                    className="px-4 py-2.5 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-400 hover:to-indigo-500 text-white font-extrabold text-xs rounded-2xl shadow-lg hover:shadow-blue-500/25 border border-white/20 flex items-center justify-center space-x-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 active:scale-95"
                  >
                    {isGeneratingCopy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>{isKa ? 'მიმდინარეობს გენერირება...' : 'Generating Description...'}</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-4 h-4 text-amber-300" />
                        <span>{isKa ? '✨ აღწერის გენერაცია (სურათებით & სათაურით)' : '✨ Generate Description from Images & Title'}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Copy Style / Tone selector pills */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10 text-[11px]">
                  <span className="text-blue-200 font-semibold">{isKa ? 'სარეკლამო სტილი:' : 'Ad Copy Style:'}</span>
                  <button
                    type="button"
                    onClick={() => setAdTone('high-converting')}
                    className={`px-3 py-1 rounded-xl font-bold transition-all cursor-pointer ${
                      adTone === 'high-converting' 
                        ? 'bg-white text-blue-900 shadow-md font-extrabold' 
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    🔥 {isKa ? 'მაღალკონვერსიული რეკლამა' : 'High-Converting Sales'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdTone('tech')}
                    className={`px-3 py-1 rounded-xl font-bold transition-all cursor-pointer ${
                      adTone === 'tech' 
                        ? 'bg-white text-blue-900 shadow-md font-extrabold' 
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    ⚡ {isKa ? 'ტექნიკური & დეტალური' : 'Tech & Specs'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdTone('luxury')}
                    className={`px-3 py-1 rounded-xl font-bold transition-all cursor-pointer ${
                      adTone === 'luxury' 
                        ? 'bg-white text-blue-900 shadow-md font-extrabold' 
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    💎 {isKa ? 'პრემიუმ / ელიტარული' : 'Luxury & Premium'}
                  </button>
                </div>
              </div>

               {/* Product Description (EN) */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isKa ? 'პროდუქტის სარეკლამო აღწერა (EN - Strictly English)' : 'Product Description (EN - Strictly English)'}
                    </label>
                    <button
                      type="button"
                      disabled={isGeneratingCopy}
                      onClick={() => handleGenerateAdCopy('descriptionEn')}
                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                      title="Generate English advertising copy"
                    >
                      <Sparkles className="w-3 h-3 text-blue-500" />
                      <span>{isKa ? '✨ AI აღწერა (EN)' : '✨ AI Copy (EN)'}</span>
                    </button>
                  </div>
                  <textarea 
                    rows={4}
                    value={prodForm.description ?? ''}
                    onChange={e => setProdForm({ ...prodForm, description: e.target.value })}
                    placeholder="Enter unique product description in English based strictly on the product title..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden leading-relaxed"
                  />
                </div>
              </div>

              {/* 4 Key Features Section (Strictly English) */}
              <div className="bg-blue-50/50 p-4 rounded-3xl border border-blue-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center space-x-1.5">
                      <Sparkles className="w-4 h-4 text-blue-600" />
                      <span>{isKa ? '4 ძირითადი მახასიათებელი (Key Features - EN)' : '4 Key Features (Selling Points - EN)'}</span>
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {isKa 
                        ? 'მყიდველისთვის მიმზიდველი 4 მთავარი პუნქტი ინგლისურ ენაზე' 
                        : 'Attractive highlights displayed on product detail & quick view'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isGeneratingCopy}
                    onClick={() => handleGenerateAdCopy('features')}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] shadow-xs transition-all cursor-pointer shrink-0 disabled:opacity-50"
                    title="Auto-generate 4 features in English"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isKa ? '🪄 AI 4 მახასიათებელი' : '🪄 AI 4 Features'}</span>
                  </button>
                </div>

                <div className="space-y-2 pt-1">
                  {[0, 1, 2, 3].map((featIdx) => {
                    const currentVal = prodForm.featuresEn?.[featIdx] ?? '';
                    return (
                      <div key={featIdx} className="flex items-center space-x-2 bg-white p-1.5 pl-2.5 rounded-xl border border-slate-200 shadow-2xs">
                        <div className="w-5 h-5 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center font-bold text-[10px] shrink-0">
                          {featIdx + 1}
                        </div>
                        <input type="text"
                          value={currentVal}
                          onChange={e => handleFeatureChange(featIdx, e.target.value, 'en')}
                          placeholder={`Key feature #${featIdx + 1} (English selling point)`}
                          className="flex-1 text-xs text-slate-800 dark:text-slate-100 focus:outline-hidden"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Queued Imported Customer Reviews Preview */}
              {!editingProduct && Array.isArray(prodForm.pendingReviews) && prodForm.pendingReviews.length > 0 && (
                <div className="bg-slate-900 text-white p-4 rounded-3xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black flex items-center gap-2 text-white">
                      <MessageSquare className="w-4 h-4 text-amber-400" />
                      <span>Imported Customer Reviews Queued ({prodForm.pendingReviews.length})</span>
                    </span>
                    <span className="text-[10px] text-emerald-300 font-semibold">
                      Saved to D1 product_reviews on publish
                    </span>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {prodForm.pendingReviews.map((rev, idx) => (
                      <div
                        key={`modal-rev-${idx}`}
                        className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-bold text-white">{rev.author_name}</span>
                            <span className="text-amber-400">{'★'.repeat(rev.rating)}</span>
                            {rev.review_date && <span className="text-slate-400 text-[10px]">{rev.review_date}</span>}
                          </div>
                          {rev.title && <p className="font-semibold text-slate-200 text-[11px]">{rev.title}</p>}
                          <p className="text-slate-400 text-[11px] line-clamp-2">{rev.comment}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setProdForm((prev) => ({
                              ...prev,
                              pendingReviews: (prev.pendingReviews || []).filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          title="Remove review"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* GLOBAL PRODUCT VIDEOS SECTION */}
              <div className="bg-slate-900 text-white p-4 rounded-3xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black flex items-center space-x-2 text-white">
                    <Video className="w-4 h-4 text-red-500" />
                    <span>{isKa ? '🎥 პროდუქტის ვიდეოები (Global Product Videos)' : '🎥 Global Product Videos'}</span>
                  </label>
                  <span className="text-[10px] text-slate-400">
                    {isKa ? 'ჩნდება გალერეაში ყველა ფერისთვის' : 'Appears in media gallery for all variants'}
                  </span>
                </div>

                {/* Add YouTube / Upload Video form */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-slate-950 p-3 rounded-2xl border border-slate-800">
                  <div className="sm:col-span-6">
                    <input type="text"
                      value={newVideoUrl}
                      onChange={e => setNewVideoUrl(e.target.value)}
                      placeholder={isKa ? 'YouTube URL ბმული (https://youtube.com/watch?v=...)' : 'YouTube URL (https://youtube.com/...)'}
                      className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-red-500"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <input type="text"
                      value={newVideoTitle}
                      onChange={e => setNewVideoTitle(e.target.value)}
                      placeholder={isKa ? 'ვიდეოს სათაური' : 'Video title (optional)'}
                      className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-xl text-white focus:outline-hidden focus:ring-1 focus:ring-red-500"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleAddYouTubeVideo}
                      className="w-full py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center space-x-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>YouTube</span>
                    </button>
                  </div>
                </div>

                {/* Upload MP4 File directly */}
                <div className="flex items-center justify-between pt-1">
                  <input
                    ref={videoFileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/ogg"
                    onChange={handleUploadVideoFile}
                    className="hidden dark:bg-slate-800 dark:text-white dark:border-slate-700 dark:placeholder-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => videoFileInputRef.current?.click()}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-colors flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-blue-400" />
                    <span>{isKa ? 'MP4/WebM ვიდეო ფაილის ატვირთვა R2-ში' : 'Upload MP4/WebM Video to R2'}</span>
                  </button>
                  <span className="text-[10px] text-slate-500">Max 50MB</span>
                </div>

                {/* Video items list */}
                {parseVideos(prodForm.videos).length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    {parseVideos(prodForm.videos).map((vid, idx) => (
                      <div key={vid.id || idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div className={`p-1.5 rounded-lg ${vid.type === 'youtube' ? 'bg-red-500/20 text-red-400' : 'bg-blue-500/20 text-blue-400'}`}>
                            <Film className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{vid.title || 'Product Video'}</p>
                            <p className="text-[10px] text-slate-400 font-mono truncate">{vid.url}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveVideo(idx)}
                          className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* VARIANTS BUILDER SECTION (Colors, Sizes, Prices & Images) */}
              <div className="space-y-2">
                {prodForm.images.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isKa
                        ? 'AI Vision სურათებიდან ფერის ვარიანტების ავტომატური ამოცნობა'
                        : 'AutoColorVision: Detect color swatches from product gallery'}
                    </span>
                    <button
                      type="button"
                      disabled={isDetectingModalColors}
                      onClick={handleAutoDetectModalColors}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      {isDetectingModalColors ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{isKa ? 'ფერების ამოცნობა...' : 'Detecting Colors...'}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>{isKa ? '✨ ფერების ამოცნობა სურათებიდან' : '✨ Auto-Detect Colors from Photos'}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                <AdminVariantBuilder
                  variants={parseVariants(prodForm.variants)}
                  onChange={(nextVariants) =>
                    setProdForm((prev) => ({ ...prev, variants: nextVariants }))
                  }
                  availableImages={prodForm.images}
                  defaultPrice={Number(prodForm.price) || 0}
                  onUploadImage={async (file) => {
                    addToast(
                      isKa
                        ? `იტვირთება „${file.name}“ Cloudflare R2-ში...`
                        : `Uploading "${file.name}" to Cloudflare R2...`,
                      'info'
                    );
                    const url = await uploadImageToR2(file, prodForm.title || 'variant');
                    addToast(
                      isKa ? 'ვარიანტის სურათი აიტვირთა!' : 'Variant image uploaded!',
                      'success'
                    );
                    return url;
                  }}
                  isKa={isKa}
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
                >
                  {isKa ? 'გაუქმება' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className={`px-5 py-2.5 rounded-xl text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center space-x-2 ${
                    isSavingProduct ? 'bg-slate-400 cursor-not-allowed opacity-80' : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {isSavingProduct ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>{isKa ? 'ინახება...' : 'Saving...'}</span>
                    </>
                  ) : (
                    <span>{isKa ? 'შენახვა' : 'Save Product'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Logo Preview Modal with 5 options selector */}
      <LogoPreviewModal
        isOpen={showLogoModal}
        onClose={() => setShowLogoModal(false)}
        currentLogo={(themeForm.logoStyle as any) || 'bag-cart'}
        onSelectLogo={(newId) => {
          setThemeForm(prev => ({ ...prev, logoStyle: newId }));
          updateTheme({ logoStyle: newId });
        }}
      />

      {/* Delete User Confirmation Modal */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-3 rounded-2xl bg-red-50 text-red-600 border border-red-200">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {isKa ? 'მომხმარებლის წაშლა' : 'Delete User Account'}
                </h3>
                <p className="text-xs text-slate-500">
                  {userToDelete}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 mb-6">
              {isKa 
                ? 'დარწმუნებული ხართ, რომ გსურთ ამ მომხმარებლის ანგარიშის წაშლა? მომხმარებელი ვეღარ შეძლებს ძველი პაროლით შესვლას.'
                : 'Are you sure you want to delete this registered user account? The user will no longer be able to log in with their existing credentials.'}
            </p>

            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
              >
                {isKa ? 'გაუქმება' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={usersSaving}
                onClick={async () => {
                  if (userToDelete) {
                    const res = await deleteRegisteredUser(userToDelete);
                    if (res.success) {
                      setUserToDelete(null);
                    }
                  }
                }}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {usersSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isKa ? 'დიახ, წაშლა' : 'Yes, Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit User Modal (D1 Persisted) */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="absolute inset-0" onClick={() => !usersSaving && setIsUserModalOpen(false)} />
          <div className="relative bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 z-10 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {editingUserEmail
                      ? (isKa ? 'მომხმარებლის რედაქტირება' : 'Edit User in D1')
                      : (isKa ? 'ახალი მომხმარებლის დამატება' : 'Add User to D1')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isKa ? 'ცვლილებები პირდაპირ ინახება Cloudflare D1-ში' : 'Changes persist directly in Cloudflare D1 across sessions'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={usersSaving}
                onClick={() => setIsUserModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const email = userForm.email.trim().toLowerCase();
                if (!email || !email.includes('@')) {
                  setUserFormError(isKa ? 'გთხოვთ შეიყვანოთ ვალიდური ელ-ფოსტა.' : 'Please enter a valid email address.');
                  return;
                }
                setUserFormError(null);
                const result = await saveRegisteredUser({
                  name: userForm.name.trim() || 'Customer',
                  email,
                  role: userForm.role,
                  city: userForm.city.trim(),
                  country: userForm.country.trim(),
                  address: userForm.address.trim(),
                  phone: userForm.phone.trim(),
                });
                if (result.success) {
                  setIsUserModalOpen(false);
                } else {
                  setUserFormError(result.error || 'Failed to save user to D1.');
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'სახელი' : 'Full Name'}
                  </label>
                  <input
                    type="text"
                    value={userForm.name}
                    onChange={(e) => setUserForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Customer Name"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'ელ-ფოსტა' : 'Email'}
                  </label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingUserEmail)}
                    value={userForm.email}
                    onChange={(e) => setUserForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="customer@example.com"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'როლი' : 'Role'}
                  </label>
                  <select
                    disabled={userForm.email.toLowerCase().trim() === 'lashaarsiashvili@gmail.com'}
                    value={userForm.role}
                    onChange={(e) => setUserForm((p) => ({ ...p, role: e.target.value as 'customer' | 'admin' }))}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden disabled:opacity-60"
                  >
                    <option value="customer">Customer</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'ქალაქი' : 'City'}
                  </label>
                  <input
                    type="text"
                    value={userForm.city}
                    onChange={(e) => setUserForm((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'ქვეყანა' : 'Country'}
                  </label>
                  <input
                    type="text"
                    value={userForm.country}
                    onChange={(e) => setUserForm((p) => ({ ...p, country: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'ტელეფონი' : 'Phone'}
                  </label>
                  <input
                    type="text"
                    value={userForm.phone}
                    onChange={(e) => setUserForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'მისამართი' : 'Address'}
                  </label>
                  <input
                    type="text"
                    value={userForm.address}
                    onChange={(e) => setUserForm((p) => ({ ...p, address: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden"
                  />
                </div>
              </div>

              {userFormError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{userFormError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={usersSaving}
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  {isKa ? 'გაუქმება' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={usersSaving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  {usersSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{usersSaving ? (isKa ? 'ინახება...' : 'Saving...') : (isKa ? 'D1-ში შენახვა' : 'Save to D1')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payhip & CSV Product Import Modal */}
      <PayhipImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={(importedProducts, replaceExisting) => {
          bulkImportProducts(importedProducts, replaceExisting);
        }}
        currentProductsCount={products.length}
        isKa={isKa}
        allProducts={products}
      />



      {/* Order Tracking Management Modal */}
      {trackingModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
            
            {/* Modal Header */}
            <div className="p-6 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 rounded-2xl bg-blue-600/30 border border-blue-400/30 text-blue-300">
                  <Truck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black tracking-tight flex items-center space-x-2">
                    <span>{isKa ? 'შეკვეთის დეტალები და თრექინგი' : 'Order Details & Tracking'}</span>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full font-bold">
                      Zoho SMTP
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300">
                    {isKa 
                      ? `შეკვეთა: #${trackingModalOrder.id} • ${trackingModalOrder.customerName}`
                      : `Order: #${trackingModalOrder.id} • ${trackingModalOrder.customerName}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrackingModalOrder(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveTracking} className="p-6 space-y-4">
              
              {/* Customer & Shipping Summary + Notification Badge */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">{isKa ? 'ადრესატი / ელ-ფოსტა:' : 'Customer & Email:'}</span>
                    <span className="font-bold text-slate-900 dark:text-white">{trackingModalOrder.customerName}</span>
                    <span className="text-slate-500 dark:text-slate-300 ml-1">({trackingModalOrder.email})</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">{isKa ? 'დანიშნულება:' : 'Destination:'}</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {[trackingModalOrder.address, trackingModalOrder.city, trackingModalOrder.country].filter(Boolean).join(', ')}
                    </span>
                  </div>
                </div>

                {Array.isArray(trackingModalOrder.items) && trackingModalOrder.items.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      {isKa ? 'პროდუქტები:' : 'Items:'}
                    </span>
                    {trackingModalOrder.items.slice(0, 3).map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-200">
                        <a
                          href={getItemSmartSupplierLink(it, products, supplierVault)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate pr-2 hover:text-blue-600 dark:hover:text-blue-400 hover:underline inline-flex items-center gap-1 group/tracklink"
                          title={`Open supplier page / search for "${it.title}"`}
                        >
                          <span className="truncate">{it.quantity}× {it.title}</span>
                          <ExternalLink className="w-2.5 h-2.5 text-slate-400 group-hover/tracklink:text-blue-500 shrink-0 opacity-70 group-hover/tracklink:opacity-100" />
                        </a>
                        <span className="font-bold shrink-0">{formatPrice(it.price * it.quantity)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Email Notification Status:</span>
                  {trackingModalOrder.trackingNotifiedAt ? (
                    <span className="inline-flex items-center space-x-1 font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        Sent ({trackingModalOrder.lastNotifiedStatus || 'Shipped'}) •{' '}
                        {new Date(trackingModalOrder.trackingNotifiedAt).toLocaleDateString()}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center space-x-1 font-semibold text-slate-500 dark:text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>Not yet emailed</span>
                    </span>
                  )}
                </div>
              </div>

              {orderEmailFeedback && orderEmailFeedback.orderId === trackingModalOrder.id && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start space-x-2 ${
                    orderEmailFeedback.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : orderEmailFeedback.type === 'error'
                      ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                      : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                  }`}
                >
                  {orderEmailFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                  ) : orderEmailFeedback.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                  ) : (
                    <Mail className="w-4 h-4 shrink-0 text-blue-600 mt-0.5" />
                  )}
                  <span className="leading-relaxed">{orderEmailFeedback.message}</span>
                </div>
              )}

              {/* Tracking Number Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {isKa ? 'თრექინგ კოდი (Tracking Number)' : 'Tracking Number / Waybill'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const prefix = trackingForm.carrier.toLowerCase().includes('georgian') ? 'GEP' : 'TRK';
                      const randomCode = `${prefix}-${Math.floor(10000000 + Math.random() * 90000000)}`;
                      setTrackingForm(prev => ({ ...prev, trackingNumber: randomCode }));
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{isKa ? 'გენერაცია' : 'Auto Generate'}</span>
                  </button>
                </div>
                <input type="text"
                  required
                  value={trackingForm.trackingNumber}
                  onChange={(e) => setTrackingForm(prev => ({ ...prev, trackingNumber: e.target.value }))}
                  placeholder="მაგ: GEP-94819283 ან 94001118992231..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              {/* Carrier Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {isKa ? 'საკურიერო კომპანია / გადამზიდი (Carrier)' : 'Shipping Carrier'}
                </label>
                <select
                  value={trackingForm.carrier}
                  onChange={(e) => {
                    const carrier = e.target.value;
                    let defaultUrl = '';
                    if (carrier === 'Georgian Post' || carrier.includes('საქართველოს')) {
                      defaultUrl = `https://www.gpost.ge/tracking?id=${trackingForm.trackingNumber}`;
                    } else if (carrier === 'DHL Express') {
                      defaultUrl = `https://www.dhl.com/en/express/tracking.html?AWB=${trackingForm.trackingNumber}`;
                    } else if (carrier === 'FedEx') {
                      defaultUrl = `https://www.fedex.com/fedextrack/?trknbr=${trackingForm.trackingNumber}`;
                    } else if (carrier === 'USPS') {
                      defaultUrl = `https://tools.usps.com/go/TrackConfirmAction?tLabels=${trackingForm.trackingNumber}`;
                    } else if (carrier === 'UPS') {
                      defaultUrl = `https://www.ups.com/track?tracknum=${trackingForm.trackingNumber}`;
                    }
                    setTrackingForm(prev => ({ ...prev, carrier, trackingUrl: defaultUrl || prev.trackingUrl }));
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
                >
                  <option value="Georgian Post">საქართველოს ფოსტა (Georgian Post)</option>
                  <option value="FedEx">FedEx Express</option>
                  <option value="DHL Express">DHL Express</option>
                  <option value="USPS">USPS Priority</option>
                  <option value="UPS">UPS Worldwide</option>
                  <option value="Royal Mail">Royal Mail</option>
                  <option value="Other">სხვა / Custom Courier</option>
                </select>
              </div>

              {/* Direct Tracking URL (Optional) */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between">
                  <span>{isKa ? 'თრექინგის პირდაპირი ბმული (Tracking URL)' : 'Direct Tracking Link (Optional)'}</span>
                  <span className="text-[10px] text-slate-400 font-normal">{isKa ? 'მომხმარებელი გადავა 1-დაჭერით' : '1-click customer track'}</span>
                </label>
                <input type="url"
                  value={trackingForm.trackingUrl}
                  onChange={(e) => setTrackingForm(prev => ({ ...prev, trackingUrl: e.target.value }))}
                  placeholder="https://www.gpost.ge/tracking?id=..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              {/* Status Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {isKa ? 'შეკვეთის სტატუსი (Order Status)' : 'Update Order Status'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Shipped', 'Delivered', 'Processing', 'Cancelled'] as Order['status'][]).map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTrackingForm(prev => ({ ...prev, status: st }))}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                        trackingForm.status === st
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 text-slate-700 dark:text-slate-200 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notice & Delivered Toggle */}
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-[11px] text-emerald-800 dark:text-emerald-200 space-y-2">
                <div className="flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                  <span>
                    {isKa
                      ? 'შენახვისთანავე თრექინგ კოდი აისახება „ჩემი შეკვეთები“-ში და მომხმარებელს გაეგზავნება ავტომატური ელ-ფოსტა.'
                      : 'Saving updates "My Orders" and automatically sends a DBUY Store tracking email via Zoho SMTP (with duplicate protection).'}
                  </span>
                </div>
                <label className="flex items-center space-x-2 pl-6 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnDelivered}
                    onChange={e => toggleNotifyOnDelivered(e.target.checked)}
                    className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>{isKa ? 'Delivered სტატუსზეც გაიგზავნოს ელ-ფოსტა' : 'Also send email notification when status is Delivered'}</span>
                </label>
              </div>

              {/* Form Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleResendTrackingEmail}
                  disabled={isResendingEmail || isSavingTracking}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer inline-flex items-center space-x-1.5 disabled:opacity-50"
                >
                  {isResendingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>{isKa ? 'ელ-ფოსტის ხელახლა გაგზავნა' : 'Resend Tracking Email'}</span>
                </button>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setTrackingModalOrder(null)}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {isKa ? 'გაუქმება' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingTracking || isResendingEmail}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/20 transition-all cursor-pointer flex items-center space-x-1.5 disabled:opacity-60"
                  >
                    {isSavingTracking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>{isKa ? 'შენახვა და გაგზავნა' : 'Save & Notify Customer'}</span>
                  </button>
                </div>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Customer Activity & Orders Inspection Modal */}
      {inspectingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 my-8 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center space-x-3.5">
                <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-black text-lg flex items-center justify-center shrink-0 border border-blue-200 dark:border-blue-800">
                  {inspectingUser.name ? inspectingUser.name.slice(0, 2).toUpperCase() : 'U'}
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      {inspectingUser.name || 'Customer'}
                    </h3>
                    {(inspectingUser.authProvider === 'google' || inspectingUser.provider === 'google') ? (
                      <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                        </svg>
                        <span>Google OAuth</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        <Mail className="w-3 h-3 text-slate-500" />
                        <span>Standard Email</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">{inspectingUser.email}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInspectingUser(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="overflow-y-auto space-y-6 pt-4 flex-1 pr-1">
              {/* Profile Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{isKa ? 'მდებარეობა' : 'Location'}</p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 truncate">
                    {[inspectingUser.city, inspectingUser.country].filter(Boolean).join(', ') || 'Tbilisi, Georgia'}
                  </p>
                  {inspectingUser.address && (
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{inspectingUser.address}</p>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{isKa ? 'რეგისტრაციის თარიღი' : 'Registered Date'}</p>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1">
                    {inspectingUser.createdAt ? new Date(inspectingUser.createdAt).toLocaleDateString() : '—'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{inspectingUser.phone || 'No phone recorded'}</p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{isKa ? 'შეკვეთების რაოდენობა' : 'Total Orders Placed'}</p>
                  <p className="text-xs font-bold text-blue-600 dark:text-blue-400 mt-1">
                    {orders.filter(o => o.email?.toLowerCase().trim() === inspectingUser.email.toLowerCase().trim() || o.userId?.toLowerCase().trim() === inspectingUser.email.toLowerCase().trim()).length} orders
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {inspectingUserWishlist.length} items in wishlist
                  </p>
                </div>
              </div>

              {/* Live Scoped Cart Section */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <ShoppingBag className="w-4 h-4 text-blue-600" />
                    <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                      {isKa ? 'მომხმარებლის აქტიური კალათა (Live Scoped Cart)' : 'User’s Current Active Cart'}
                    </h4>
                  </div>
                  <span className="text-xs font-bold text-slate-500">
                    {inspectingUserCart.reduce((sum, item) => sum + (item.quantity || 1), 0)} items
                  </span>
                </div>

                {loadingUserCart ? (
                  <div className="py-4 text-center text-xs text-slate-400 flex items-center justify-center space-x-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading user cart...</span>
                  </div>
                ) : inspectingUserCart.length > 0 ? (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                    {inspectingUserCart.map((item, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                        <div className="flex items-center space-x-3 min-w-0">
                          {item.product?.image && (
                            <img src={item.product.image} alt={item.product.title} className="w-10 h-10 object-cover rounded-lg border border-slate-200 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 dark:text-slate-200 truncate">{item.product?.title || 'Product'}</p>
                            {item.selectedOption && (
                              <p className="text-[11px] text-slate-400">Option: {item.selectedOption}</p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono">
                          <p className="font-bold text-slate-900 dark:text-white">${((item.product?.price || 0) * (item.quantity || 1)).toFixed(2)}</p>
                          <p className="text-[11px] text-slate-400">Qty: {item.quantity || 1} × ${item.product?.price || 0}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic py-2">
                    {isKa ? 'მომხმარებლის კალათა ამჟამად ცარიელია.' : 'This customer’s cart is currently empty.'}
                  </p>
                )}
              </div>

              {/* Customer Orders & Purchase History */}
              <div className="space-y-3">
                <div className="flex items-center space-x-2">
                  <Package className="w-4 h-4 text-blue-600" />
                  <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    {isKa ? 'შეკვეთების ისტორია (Purchase History)' : 'Complete Purchase History'}
                  </h4>
                </div>

                {(() => {
                  const userOrders = orders.filter(
                    o => o.email?.toLowerCase().trim() === inspectingUser.email.toLowerCase().trim() ||
                         o.userId?.toLowerCase().trim() === inspectingUser.email.toLowerCase().trim()
                  );

                  if (userOrders.length === 0) {
                    return (
                      <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50">
                        <ShoppingBag className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                        <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                          {isKa ? 'ამ მომხმარებელს ჯერ არ აქვს შეკვეთა განთავსებული' : 'No purchase orders placed yet by this customer.'}
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      {userOrders.map((ord) => (
                        <div key={ord.id} className="p-4 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-700/80">
                            <div className="flex items-center space-x-2">
                              <span className="font-mono text-xs font-black text-slate-900 dark:text-white">{ord.id}</span>
                              <span className="text-[11px] text-slate-400">• {ord.date}</span>
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                ord.status === 'Delivered'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ord.status === 'Shipped'
                                  ? 'bg-blue-100 text-blue-800'
                                  : ord.status === 'Processing'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}>
                                {ord.status || 'Processing'}
                              </span>
                              <span className="font-mono text-xs font-black text-slate-900 dark:text-white">
                                ${(ord.total || 0).toFixed(2)}
                              </span>
                            </div>
                          </div>

                          {/* Ordered Products Breakdown */}
                          <div className="space-y-2">
                            {(ord.items || []).map((it: any, iIdx: number) => (
                              <div key={iIdx} className="flex items-center justify-between text-xs">
                                <div className="flex items-center space-x-2.5 min-w-0">
                                  {it.image && (
                                    <img src={it.image} alt={it.title} className="w-8 h-8 object-cover rounded-md border border-slate-200 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <a
                                      href={getItemSmartSupplierLink(it, products, supplierVault)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-bold text-slate-800 dark:text-slate-200 truncate hover:text-blue-600 dark:hover:text-blue-400 hover:underline inline-flex items-center gap-1 group/custlink max-w-full"
                                      title={`Open supplier page / search for "${it.title}"`}
                                    >
                                      <span className="truncate">{it.title || 'Product'}</span>
                                      <ExternalLink className="w-2.5 h-2.5 text-slate-400 group-hover/custlink:text-blue-500 shrink-0 opacity-70 group-hover/custlink:opacity-100" />
                                    </a>
                                    <p className="text-[10px] text-slate-400">Qty: {it.quantity || 1} × ${(it.price || 0).toFixed(2)}</p>
                                  </div>
                                </div>
                                <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                                  ${((it.price || 0) * (it.quantity || 1)).toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>

                          {ord.trackingNumber && (
                            <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/80 text-[11px] text-blue-900 flex items-center justify-between">
                              <span>Tracking: <strong className="font-mono">{ord.trackingNumber}</strong> ({ord.carrier || 'Courier'})</span>
                              {ord.trackingUrl && (
                                <a href={ord.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 font-bold hover:underline flex items-center space-x-1">
                                  <span>Track</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setInspectingUser(null)}
                className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
              >
                {isKa ? 'დახურვა' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Social Media Ad Sharing Modal (Facebook & Instagram) */}
      <SocialShareModal
        isOpen={isSocialShareOpen}
        product={socialShareProduct}
        onClose={() => {
          setIsSocialShareOpen(false);
          setSocialShareProduct(null);
        }}
        isKa={isKa}
      />

      {/* YouTube Shorts Publisher Modal */}
      <YouTubeShortsModal
        isOpen={isYouTubeShortsOpen}
        product={youtubeShortsProduct}
        onClose={() => {
          setIsYouTubeShortsOpen(false);
          setYoutubeShortsProduct(null);
        }}
        isKa={isKa}
      />

      {/* Kling AI Video Studio Modal */}
      {isKlingStudioOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="relative w-full max-w-5xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-pink-500 flex items-center justify-center text-white shadow-xs shrink-0">
                  <Video className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    {isKa ? 'Kling AI ვიდეო სტუდია' : 'Kling AI Video Studio'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isKa
                      ? '9:16 ვერტიკალური ვიდეოს გენერირება Cloudflare R2 ინტეგრაციით'
                      : 'Generate 9:16 vertical short videos directly from genuine product photos'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsKlingStudioOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title={isKa ? 'დახურვა' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <KlingAiVideoStudio
                initialProduct={klingStudioProduct}
                onClose={() => setIsKlingStudioOpen(false)}
                isKa={isKa}
              />
            </div>
          </div>
        </div>
      )}

      {/* Compact "Import Reviews" Modal (Extracts ONLY Amazon Reviews & Attaches Strictly to Product ID) */}
      {isImportReviewsModalOpen && importReviewsProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            className="absolute inset-0"
            onClick={() => {
              if (!isExtractingManualReviews) {
                setIsImportReviewsModalOpen(false);
              }
            }}
          />

          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden z-10 p-5 sm:p-6 animate-in zoom-in-95 duration-150 max-h-[88vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsImportReviewsModalOpen(false)}
              disabled={isExtractingManualReviews}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close Import Reviews Modal"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Header */}
            <div className="flex items-start gap-3 pr-8 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-md shadow-amber-500/20 shrink-0">
                <Star className="w-5 h-5 fill-amber-100 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    {isKa ? 'Amazon-ის შეფასებების იმპორტი' : 'Import Amazon Reviews'}
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                    {isKa ? `არსებული: ${existingProductReviewsCount}` : `Saved Reviews: ${existingProductReviewsCount}`}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {importReviewsProduct.title || importReviewsProduct.name}
                </p>
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                  {isKa
                    ? 'მხოლოდ შეფასებები დაემატება ამ პროდუქტს (დუბლიკატების გარეშე). სხვა ველები უცვლელი რჩება.'
                    : 'Extracts ONLY reviews (stars, author, date, text) & appends without duplicates. Other fields remain untouched.'}
                </p>
              </div>
            </div>

            {reviewImportNotice && (
              <div className="mb-3.5 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs leading-relaxed">
                {reviewImportNotice}
              </div>
            )}

            <form onSubmit={handleManualExtractAndSaveReviews} className="space-y-3.5">
              {/* Direct Amazon Product URL or ASIN */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  {isKa
                    ? '1. პირდაპირი Amazon პროდუქტის ბმული (ან ASIN კოდი)'
                    : '1. Direct Amazon Product URL (or ASIN Code)'}
                </label>
                <div className="relative">
                  <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={reviewImportUrlInput}
                    onChange={(e) => {
                      setReviewImportUrlInput(e.target.value);
                      if (reviewImportError) setReviewImportError(null);
                    }}
                    placeholder="https://www.amazon.com/dp/B0... or ASIN (e.g. B08N5WRWNW)"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-mono"
                  />
                </div>
              </div>

              {/* Amazon Page HTML Source Code (Ctrl+U) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    {isKa
                      ? '2. ან ჩასვით Amazon-ის გვერდის HTML კოდი (Ctrl+U)'
                      : '2. Or Paste Amazon Product Page HTML Source Code (Ctrl+U)'}
                  </label>
                  {reviewImportHtmlInput.length > 0 && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      {reviewImportHtmlInput.length >= 1024 * 1024
                        ? `${(reviewImportHtmlInput.length / (1024 * 1024)).toFixed(2)} MB`
                        : `${Math.max(1, Math.round(reviewImportHtmlInput.length / 1024))} KB`}{' '}
                      HTML
                    </span>
                  )}
                </div>
                <textarea
                  value={reviewImportHtmlInput}
                  onChange={(e) => {
                    setReviewImportHtmlInput(e.target.value);
                    if (reviewImportError) setReviewImportError(null);
                  }}
                  rows={5}
                  placeholder={
                    isKa
                      ? 'გახსენით Amazon-ის პროდუქტის გვერდი, დააჭირეთ Ctrl+U-ს, მონიშნეთ ყველაფერი (Ctrl+A), დააკოპირეთ (Ctrl+C) და ჩასვით აქ...'
                      : 'Open the Amazon product page, press Ctrl+U, copy all (Ctrl+A, Ctrl+C), and paste the HTML source code here (100% bot/captcha bypass)...'
                  }
                  className="w-full p-3 text-xs bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-mono"
                />
              </div>

              {reviewImportError && (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span>{reviewImportError}</span>
                </div>
              )}

              {/* Extracted & Saved Reviews Summary Preview */}
              {lastReviewsImportSummary && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>
                        {lastReviewsImportSummary.addedCount > 0
                          ? isKa
                            ? `დაემატა ${lastReviewsImportSummary.addedCount} ახალი შეფასება (სულ: ${lastReviewsImportSummary.totalCount})`
                            : `Added ${lastReviewsImportSummary.addedCount} new review${lastReviewsImportSummary.addedCount === 1 ? '' : 's'} (Total on product: ${lastReviewsImportSummary.totalCount})`
                          : lastReviewsImportSummary.duplicateCount > 0
                          ? isKa
                            ? `ყველა (${lastReviewsImportSummary.duplicateCount}) შეფასება უკვე შენახულია (დუბლიკატების გარეშე)`
                            : `All ${lastReviewsImportSummary.duplicateCount} extracted reviews were already saved (0 duplicates added)`
                          : isKa
                          ? `Amazon-ის საერთო რეიტინგი სინქრონიზებულია`
                          : `Overall Amazon rating synced to product`}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300 shrink-0">
                      ★ {(lastReviewsImportSummary.amazonRating ?? lastReviewsImportSummary.averageRating).toFixed(1)}
                      {lastReviewsImportSummary.amazonReviewsCount
                        ? ` (${lastReviewsImportSummary.amazonReviewsCount.toLocaleString()})`
                        : ''}
                    </span>
                  </div>

                  <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                    {lastReviewsImportSummary.reviews.map((rev, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {rev.author_name}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-amber-500 font-bold">
                              {'★'.repeat(Math.min(5, Math.max(1, Math.round(rev.rating || 5))))}
                            </span>
                            {rev.review_date && (
                              <span className="text-[10px] text-slate-400">{rev.review_date}</span>
                            )}
                          </div>
                        </div>
                        {rev.title && (
                          <p className="font-semibold text-slate-800 dark:text-slate-200">{rev.title}</p>
                        )}
                        <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsImportReviewsModalOpen(false)}
                  disabled={isExtractingManualReviews}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
                >
                  {isKa ? 'დახურვა' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={
                    isExtractingManualReviews ||
                    (!reviewImportUrlInput.trim() && !reviewImportHtmlInput.trim())
                  }
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {isExtractingManualReviews ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isKa ? 'მიმდინარეობს ამოღება...' : 'Extracting Reviews...'}</span>
                    </>
                  ) : (
                    <>
                      <Star className="w-3.5 h-3.5 fill-amber-100 text-white" />
                      <span>{isKa ? 'შეფასებების ამოღება და შენახვა' : 'Extract & Save Reviews'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GeminiChat isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
      <button 
        onClick={() => setIsChatOpen(true)}
        className="fixed bottom-6 left-6 p-4 bg-blue-600 text-white rounded-full shadow-xl hover:bg-blue-500 z-50"
      >
        <Bot className="w-6 h-6" />
      </button>
    </div>
  );
};
