import React, { useState, useEffect, useRef } from 'react';
import { Product } from '../types';
import { useStore } from '../context/StoreContext';
import { parseVariants, parseImages } from '../utils/productParsing';
import {
  publishFacebookPublish,
  publishFacebookFeedPost,
  publishFacebookReel,
  generateFacebookAiCaption,
  checkFacebookConnectionStatus,
  CAPTION_VIBE_OPTIONS,
  CaptionVibe,
  FacebookConnectionStatus,
  FacebookPublishMode,
} from '../utils/facebookApi';
import {
  buildCompactReelsCaption,
  normalizeShortFormCaption,
} from '../utils/shortFormCaption';
import {
  buildInstagramCarouselCaption,
  buildInstagramLinkInBioCta,
  buildLifestyleProductHook,
  buildLuxurySocialPricingLine,
  checkInstagramConnectionStatus,
  extractTopProductHighlights,
  publishInstagramCarousel,
  SOCIAL_SHIPPING_TRUST_LINE,
  InstagramConnectionStatus,
  InstagramPublishProgress,
} from '../utils/instagramApi';
import { InstagramOriginalLogo } from './InstagramLogo';
import { TikTokOriginalLogo } from './TikTokLogo';
import {
  checkTikTokConnectionStatus,
  disconnectTikTokAccount,
  fetchTikTokCreatorInfo,
  getTikTokAuthUrl,
  normalizeProductVideoUrl,
  publishVideoToTikTok,
  TikTokConnectionStatus,
  TikTokCreatorInfo,
  TikTokPrivacyLevel,
  TikTokPublishMode,
  TikTokPublishProgress,
} from '../utils/tiktokApi';
import { PromoVideoGenerationResult } from '../utils/tiktokVideoGenerator';
import { CommercialVideoStudio } from './CommercialVideoStudio';
import {
  X,
  Megaphone,
  RefreshCw,
  Copy,
  Image as ImageIcon,
  Link as LinkIcon,
  Check,
  ExternalLink,
  KeyRound,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  Layers,
  Sparkles,
  Loader2,
  GripVertical,
  Video,
  Upload,
  LogOut,
  Play,
  Download,
} from 'lucide-react';

interface SocialShareModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  isKa?: boolean;
}

const copyTextSafely = async (text: string, textareaRef?: HTMLTextAreaElement | null) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      if (textareaRef) {
        textareaRef.select();
        document.execCommand('copy');
        return true;
      }
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.focus();
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
      return true;
    } catch {
      return false;
    }
  }
};

const buildHighConvertingAdCopy = (product: Product, variantIndex = 0) => {
  const title = product.title || 'Featured Essential';
  const highlights = extractTopProductHighlights(product, false);
  const hook = buildLifestyleProductHook(title, highlights, variantIndex, false);
  const bulletBlock = highlights.map((item) => `✓ ${item}`).join('\n');
  const priceLine = buildLuxurySocialPricingLine(product, false);
  const productUrl = `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`;

  return (
    `${hook}\n\n` +
    `${bulletBlock}\n\n` +
    `${priceLine}\n` +
    `${SOCIAL_SHIPPING_TRUST_LINE}\n\n` +
    `👉 Shop now: ${productUrl}\n\n` +
    `#DBUYStore #LuxuryEssentials #CuratedLiving #TrackedShipping #TrendingNow`
  );
};

const FB_APP_ID = "1653741686157296";
const FB_PAGE_ID = "215073415343195";
const LEGACY_FB_TOKEN_PREFIXES = [
  "EAAXgEb3A7ZCABSzaHWiv",
  "EAAXgEb3A7ZCABS9GaZCahs",
  "EAAXgEb3A7ZCABSZCD2vob3",
  "EAAXgEb3A7ZCABSZCLaexua",
  "EAAXgEb3A7ZCABS7rvntxeTp",
  "EAAXgEb3A7ZCABS2h0fORg",
  "EAAXgEb3A7ZCABS4Gsz4x",
];
const FB_PAGE_URL = "https://www.facebook.com/Dbuystore";

function loadSavedFbToken(): string {
  if (typeof window === 'undefined') return '';
  const stored = (localStorage.getItem('dbuy_fb_page_token') || '').trim();
  if (!stored || LEGACY_FB_TOKEN_PREFIXES.some((prefix) => stored.startsWith(prefix))) {
    localStorage.removeItem('dbuy_fb_page_token');
    return '';
  }
  return stored;
}

export const SocialShareModal: React.FC<SocialShareModalProps> = ({ product, isOpen, onClose, isKa }) => {
  const { addToast, setCurrentPage } = useStore();
  const [activePlatform, setActivePlatform] = useState<'facebook' | 'instagram' | 'tiktok'>('facebook');

  // Shared Meta Token & Connection State
  const [pageId, setPageId] = useState<string>(() => {
    const cached = typeof window !== 'undefined' ? localStorage.getItem('dbuy_fb_page_id') : null;
    return (cached && cached !== 'me' && cached !== '3722589421239772') ? cached : FB_PAGE_ID;
  });
  const [customToken, setCustomToken] = useState<string>(() => loadSavedFbToken());
  const [tokenInput, setTokenInput] = useState<string>('');
  const [showTokenEditor, setShowTokenEditor] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isSavingToken, setIsSavingToken] = useState(false);
  const [fbConnection, setFbConnection] = useState<FacebookConnectionStatus | null>(null);
  const [igConnection, setIgConnection] = useState<InstagramConnectionStatus | null>(null);
  const [isCheckingIgStatus, setIsCheckingIgStatus] = useState(false);

  // Facebook Publisher State
  const [postMode, setPostMode] = useState<'feed' | 'gallery' | 'reel'>('feed');
  const [caption, setCaption] = useState<string>('');
  const [buttonText, setButtonText] = useState<string>(isKa ? '🚀 გამოაქვეყნე Facebook-ზე' : '🚀 Publish Feed Post to Facebook');
  const [buttonColor, setButtonColor] = useState<string>('#1877F2');
  const [variant, setVariant] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isGeneratingFbCopy, setIsGeneratingFbCopy] = useState(false);
  const [fbOfferNotes, setFbOfferNotes] = useState<string>('');
  const [fbVibe, setFbVibe] = useState<CaptionVibe>('bold');
  const [statusAlert, setStatusAlert] = useState<{
    type: 'success' | 'error';
    message: string;
    postId?: string;
    reelUrl?: string;
    errorType?: string;
    step?: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const captionSourceRef = useRef<'auto_feed' | 'auto_reel' | 'ai_feed' | 'ai_reel' | 'manual'>('auto_feed');
  const [images, setImages] = useState<string[]>([]);
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [isPublishing, setIsPublishing] = useState(false);

  // Facebook Reels (9:16) State
  const [fbReelFile, setFbReelFile] = useState<File | null>(null);
  const [fbReelPreviewUrl, setFbReelPreviewUrl] = useState<string>('');
  const [fbReelVideoUrl, setFbReelVideoUrl] = useState<string>('');
  const [fbShowVideoGenerator, setFbShowVideoGenerator] = useState<boolean>(false);
  const [fbReelGeneratedByStudio, setFbReelGeneratedByStudio] = useState<boolean>(false);
  const [fbReelMeta, setFbReelMeta] = useState<{
    aspectRatio: '9:16' | '16:9';
    hasVoiceover: boolean;
    durationSec: number;
  } | null>(null);
  const fbReelFileInputRef = useRef<HTMLInputElement>(null);

  // Instagram Carousel Publisher State
  const [igSelectedImages, setIgSelectedImages] = useState<string[]>([]);
  const [igCaption, setIgCaption] = useState<string>('');
  const [igVariant, setIgVariant] = useState(0);
  const [igCopied, setIgCopied] = useState(false);
  const [igLinkCopied, setIgLinkCopied] = useState(false);
  const [igActiveSlide, setIgActiveSlide] = useState(0);
  const [isPublishingIg, setIsPublishingIg] = useState(false);
  const [igProgress, setIgProgress] = useState<InstagramPublishProgress | null>(null);
  const [igStatusAlert, setIgStatusAlert] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    permalink?: string;
    mediaId?: string;
  } | null>(null);
  const [isEnhancingIgCopy, setIsEnhancingIgCopy] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const igTextareaRef = useRef<HTMLTextAreaElement>(null);

  // TikTok Video Publisher State (OAuth 2.0 Login Kit + Content Posting API v2)
  const [ttConnection, setTtConnection] = useState<TikTokConnectionStatus | null>(null);
  const [ttCreatorInfo, setTtCreatorInfo] = useState<TikTokCreatorInfo | null>(null);
  const [isCheckingTtStatus, setIsCheckingTtStatus] = useState(false);
  const [isConnectingTt, setIsConnectingTt] = useState(false);
  const [isDisconnectingTt, setIsDisconnectingTt] = useState(false);
  const [showTtRedirectHelper, setShowTtRedirectHelper] = useState(false);
  const [ttVideoSourceMode, setTtVideoSourceMode] = useState<'file' | 'url' | 'generator'>('file');
  const [ttProductVideos, setTtProductVideos] = useState<Array<{ title: string; url: string }>>([]);
  const [ttVideoFile, setTtVideoFile] = useState<File | null>(null);
  const [ttVideoPreviewUrl, setTtVideoPreviewUrl] = useState<string>('');
  const [ttVideoUrlInput, setTtVideoUrlInput] = useState<string>('');
  const [ttCaption, setTtCaption] = useState<string>('');
  const [ttVariant, setTtVariant] = useState(0);
  const [ttVibe, setTtVibe] = useState<CaptionVibe>('bold');
  const [ttIncludeDirectLink, setTtIncludeDirectLink] = useState(false);
  const [isGeneratingTtCopy, setIsGeneratingTtCopy] = useState(false);
  const [ttCopied, setTtCopied] = useState(false);
  const [ttPublishMode, setTtPublishMode] = useState<TikTokPublishMode>('inbox');
  const [ttPrivacyLevel, setTtPrivacyLevel] = useState<TikTokPrivacyLevel>('SELF_ONLY');
  const [ttDisableComment, setTtDisableComment] = useState(false);
  const [ttDisableDuet, setTtDisableDuet] = useState(false);
  const [ttDisableStitch, setTtDisableStitch] = useState(false);
  const [ttDiscloseCommercial, setTtDiscloseCommercial] = useState(false);
  const [ttBrandOrganic, setTtBrandOrganic] = useState(true);
  const [ttBrandContent, setTtBrandContent] = useState(false);
  const [isPublishingTt, setIsPublishingTt] = useState(false);
  const [ttProgress, setTtProgress] = useState<TikTokPublishProgress | null>(null);
  const [ttStatusAlert, setTtStatusAlert] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
    errorCode?: string;
    errorMessage?: string;
    publishId?: string;
  } | null>(null);
  const ttTextareaRef = useRef<HTMLTextAreaElement>(null);
  const ttFileInputRef = useRef<HTMLInputElement>(null);

  // Commercial Video Studio Output Metadata
  const [ttGeneratedByStudio, setTtGeneratedByStudio] = useState<boolean>(false);
  const [ttGeneratedMeta, setTtGeneratedMeta] = useState<{
    aspectRatio: '9:16' | '16:9';
    hasVoiceover: boolean;
    durationSec: number;
  } | null>(null);

  // Verify live Facebook & Instagram Graph API connection status when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const saved = loadSavedFbToken();
    setCustomToken(saved);
    setIsCheckingStatus(true);
    setIsCheckingIgStatus(true);

    checkFacebookConnectionStatus({ accessToken: saved || undefined, pageId })
      .then((status) => {
        if (cancelled) return;
        setFbConnection(status);
        if (status.connected && status.pageId) {
          setPageId(status.pageId);
          localStorage.setItem('dbuy_fb_page_id', status.pageId);
          if (status.resolvedPageToken && saved) {
            setCustomToken(status.resolvedPageToken);
            localStorage.setItem('dbuy_fb_page_token', status.resolvedPageToken);
          }
          setShowTokenEditor(false);
        } else if (status.expired && saved) {
          localStorage.removeItem('dbuy_fb_page_token');
          setCustomToken('');
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingStatus(false);
      });

    checkInstagramConnectionStatus({ accessToken: saved || undefined, pageId })
      .then((igStatus) => {
        if (cancelled) return;
        setIgConnection(igStatus);
      })
      .finally(() => {
        if (!cancelled) setIsCheckingIgStatus(false);
      });

    setIsCheckingTtStatus(true);
    checkTikTokConnectionStatus()
      .then((ttStatus) => {
        if (cancelled) return;
        setTtConnection(ttStatus);
        if (ttStatus.connected) {
          fetchTikTokCreatorInfo().then((infoRes) => {
            if (cancelled) return;
            if (infoRes.success && infoRes.data) {
              const info = infoRes.data;
              setTtCreatorInfo(info);
              if (info.privacyLevelOptions.length > 0) {
                setTtPrivacyLevel((prev) =>
                  info.privacyLevelOptions.includes(prev)
                    ? prev
                    : info.privacyLevelOptions.includes('SELF_ONLY')
                    ? 'SELF_ONLY'
                    : info.privacyLevelOptions[0]
                );
              }
              if (info.commentDisabled) setTtDisableComment(true);
              if (info.duetDisabled) setTtDisableDuet(true);
              if (info.stitchDisabled) setTtDisableStitch(true);
            }
          });
        } else {
          setTtCreatorInfo(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingTtStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Listen for TikTok OAuth popup callback messages
  useEffect(() => {
    if (!isOpen) return;
    const handleMessage = (event: MessageEvent) => {
      const origin = (event.origin || '').toLowerCase();
      const isTrustedOrigin =
        !origin ||
        origin.includes('dbuystore.com') ||
        origin.includes('.run.app') ||
        origin.includes('localhost') ||
        origin === window.location.origin.toLowerCase();
      if (!isTrustedOrigin) return;

      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'TIKTOK_OAUTH_SUCCESS') {
        setIsConnectingTt(false);
        setTtStatusAlert({
          type: 'success',
          message: isKa
            ? `TikTok ანგარიში დაკავშირდა: ${data.account?.displayName || 'TikTok Creator'}`
            : `Connected to TikTok as ${data.account?.displayName || 'TikTok Creator'}!`,
        });
        addToast(
          isKa ? '✅ TikTok ანგარიში დაკავშირდა!' : '✅ TikTok account connected!',
          'success'
        );
        setIsCheckingTtStatus(true);
        checkTikTokConnectionStatus()
          .then((status) => {
            setTtConnection(status);
            if (status.connected) {
              fetchTikTokCreatorInfo().then((infoRes) => {
                if (infoRes.success && infoRes.data) {
                  const info = infoRes.data;
                  setTtCreatorInfo(info);
                  if (info.privacyLevelOptions.length > 0) {
                    setTtPrivacyLevel(
                      info.privacyLevelOptions.includes('SELF_ONLY')
                        ? 'SELF_ONLY'
                        : info.privacyLevelOptions[0]
                    );
                  }
                  if (info.commentDisabled) setTtDisableComment(true);
                  if (info.duetDisabled) setTtDisableDuet(true);
                  if (info.stitchDisabled) setTtDisableStitch(true);
                }
              });
            }
          })
          .finally(() => setIsCheckingTtStatus(false));
      } else if (data.type === 'TIKTOK_OAUTH_ERROR') {
        setIsConnectingTt(false);
        const errMsg = data.error || 'TikTok OAuth authorization failed.';
        setTtStatusAlert({ type: 'error', message: errMsg });
        addToast(`❌ ${errMsg}`, 'error');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, isKa, addToast]);

  // Populate all product gallery images when product changes or modal opens
  useEffect(() => {
    if (!isOpen || !product) return;

    const urls = new Set<string>();
    const addUrl = (u: any) => {
      if (!u || typeof u !== 'string') return;
      const clean = u.trim();
      if (!clean) return;
      if (clean.startsWith('data:')) {
        urls.add(clean);
      } else if (clean.startsWith('http://') || clean.startsWith('https://')) {
        if (clean.includes('/uploads/')) {
          const uploadPath = clean.substring(clean.indexOf('/uploads/'));
          urls.add(`https://www.dbuystore.com${uploadPath}`);
        } else {
          urls.add(clean);
        }
      } else if (clean.startsWith('/')) {
        urls.add(`https://www.dbuystore.com${clean}`);
      } else {
        urls.add(`https://www.dbuystore.com/${clean}`);
      }
    };

    addUrl(product.image);
    parseImages(product.images).forEach(addUrl);
    parseImages((product as any).gallery).forEach(addUrl);
    parseVariants(product.variants).forEach((v) => {
      if (!v || typeof v !== 'object') return;
      parseImages((v as any).images).forEach(addUrl);
      addUrl((v as any).image);
      addUrl((v as any).imageUrl);
      addUrl((v as any).img);
    });

    const allUrls = Array.from(urls);
    setImages(allUrls);
    setSelectedImages(allUrls);
    setIgSelectedImages(allUrls.slice(0, 10));
    setIgActiveSlide(0);
    setStatusAlert(null);
    setIgStatusAlert(null);
    setIgProgress(null);
    setButtonColor('#1877F2');
    setButtonText(
      postMode === 'feed'
        ? (isKa ? '🚀 გამოაქვეყნე Facebook-ზე' : '🚀 Publish Feed Post to Facebook')
        : postMode === 'gallery'
        ? (isKa ? '🚀 გამოაქვეყნე გალერეა Facebook-ზე' : '🚀 Publish Multi-Photo Gallery')
        : (isKa ? 'Publish Reel to Facebook' : 'Publish Reel to Facebook')
    );

    // Extract any product-uploaded MP4 videos for TikTok quick-pick
    let parsedVideos: any[] = [];
    if (Array.isArray(product.videos)) {
      parsedVideos = product.videos;
    } else if (typeof product.videos === 'string' && (product.videos as string).trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(product.videos as string);
        if (Array.isArray(parsed)) parsedVideos = parsed;
      } catch {
        parsedVideos = [];
      }
    }
    const uploadedMp4s = parsedVideos
      .filter((v) => v && v.type === 'upload' && typeof v.url === 'string' && v.url.trim())
      .map((v, idx) => ({
        title: v.title || `Product Video ${idx + 1}`,
        url: normalizeProductVideoUrl(v.url),
      }));
    setTtProductVideos(uploadedMp4s);
    setTtVideoFile(null);
    setTtVideoUrlInput(uploadedMp4s[0]?.url || '');
    setTtVideoSourceMode('file');
    setTtStatusAlert(null);
    setTtProgress(null);

    setTtGeneratedByStudio(false);
    setTtGeneratedMeta(null);

    setFbReelFile(null);
    setFbReelVideoUrl(uploadedMp4s[0]?.url || '');
    setFbShowVideoGenerator(false);
    setFbReelGeneratedByStudio(false);
    setFbReelMeta(null);
    setFbOfferNotes('');
  }, [product, isOpen]);

  useEffect(() => {
    if (!ttVideoFile) {
      setTtVideoPreviewUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(ttVideoFile);
    setTtVideoPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [ttVideoFile]);

  useEffect(() => {
    if (!fbReelFile) {
      setFbReelPreviewUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(fbReelFile);
    setFbReelPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [fbReelFile]);

  useEffect(() => {
    if (isOpen && product) {
      setVariant(0);
      if (postMode === 'reel') {
        captionSourceRef.current = 'auto_reel';
        setCaption(
          buildCompactReelsCaption(product, {
            platform: 'fb_reels',
            offerOrNotes: '',
            vibe: fbVibe,
            variantIndex: 0,
            isKa: Boolean(isKa),
          })
        );
      } else {
        captionSourceRef.current = 'auto_feed';
        setCaption(buildHighConvertingAdCopy(product, 0));
      }
      setIgCaption(buildInstagramCarouselCaption(product, 0, Boolean(isKa)));
      setTtCaption(
        buildCompactReelsCaption(product, {
          platform: 'tiktok',
          vibe: ttVibe,
          variantIndex: 0,
          isKa: Boolean(isKa),
          includeDirectLink: ttIncludeDirectLink,
        })
      );
      setTtVariant(0);
    }
  }, [isOpen, product]);

  // Auto-trigger compact short-form Reels caption when in Reels mode or when an MP4 is present
  useEffect(() => {
    if (!isOpen || !product) return;
    if (postMode === 'reel') {
      if (captionSourceRef.current === 'manual' || captionSourceRef.current === 'ai_reel') return;
      captionSourceRef.current = 'auto_reel';
      setCaption(
        buildCompactReelsCaption(product, {
          platform: 'fb_reels',
          offerOrNotes: fbOfferNotes,
          vibe: fbVibe,
          variantIndex: 0,
          isKa: Boolean(isKa),
        })
      );
    } else if (captionSourceRef.current === 'auto_reel') {
      captionSourceRef.current = 'auto_feed';
      setCaption(buildHighConvertingAdCopy(product, 0));
    }
  }, [isOpen, product, postMode, fbOfferNotes, fbVibe, isKa, fbReelFile, fbReelVideoUrl]);

  useEffect(() => {
    if (igActiveSlide >= igSelectedImages.length && igSelectedImages.length > 0) {
      setIgActiveSlide(igSelectedImages.length - 1);
    }
  }, [igSelectedImages.length, igActiveSlide]);

  const setAsMainPhoto = (url: string) => {
    setImages(prev => [url, ...prev.filter(u => u !== url)]);
    setSelectedImages(prev => [url, ...prev.filter(u => u !== url)]);
  };

  const toggleSelectPhoto = (url: string) => {
    setSelectedImages(prev => {
      if (prev.includes(url)) {
        return prev.filter(u => u !== url);
      }
      return [...prev, url];
    });
  };

  const selectAllPhotos = () => {
    setSelectedImages(images);
  };

  const regenerate = async () => {
    if (!product || isGeneratingFbCopy) return;
    const nextVariant = variant + 1;
    setVariant(nextVariant);
    setIsGeneratingFbCopy(true);
    setStatusAlert(null);

    const publishMode: FacebookPublishMode =
      postMode === 'reel' ? 'fb_reel' : postMode === 'gallery' ? 'multi_photo' : 'feed_link';

    try {
      const highlights = extractTopProductHighlights(product, Boolean(isKa));
      const res = await generateFacebookAiCaption({
        publish_mode: publishMode,
        platform: postMode === 'reel' ? 'fb_reels' : undefined,
        vibe: fbVibe,
        page_handle: '@Dbuystore',
        store_domain: 'dbuystore.com',
        product_title: product.title || 'Featured Essential',
        product_url: `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`,
        offer_or_notes: fbOfferNotes.trim() || undefined,
        product_price: typeof product.price === 'number' ? product.price : Number(product.price) || undefined,
        product_orig_price:
          typeof (product as any).origPrice === 'number'
            ? (product as any).origPrice
            : Number((product as any).origPrice) || undefined,
        product_description: product.description || undefined,
        product_features: highlights,
        language: isKa ? 'ka' : 'en',
        variation_index: nextVariant,
      });

      if (res.success && res.caption) {
        if (postMode === 'reel') {
          captionSourceRef.current = 'ai_reel';
          setCaption(
            normalizeShortFormCaption(res.caption, {
              platform: 'fb_reels',
              productTitle: product.title,
              category: product.category,
            })
          );
        } else {
          captionSourceRef.current = 'ai_feed';
          setCaption(res.caption);
        }
        addToast(
          postMode === 'reel'
            ? (isKa ? '✨ Reels AI ტექსტი განახლდა!' : '✨ Viral Reels caption generated!')
            : (isKa ? '✨ AI ტექსტი განახლდა!' : '✨ AI ad copy generated!'),
          'success'
        );
      } else if (postMode === 'reel') {
        captionSourceRef.current = 'auto_reel';
        setCaption(
          buildCompactReelsCaption(product, {
            platform: 'fb_reels',
            offerOrNotes: fbOfferNotes,
            vibe: fbVibe,
            variantIndex: nextVariant,
            isKa: Boolean(isKa),
          })
        );
        addToast(
          isKa ? '✨ Reels ტექსტი განახლდა!' : '✨ Compact Reels caption refreshed!',
          'success'
        );
      } else {
        const errMsg = res.error || 'Could not generate AI caption. Please try again.';
        setStatusAlert({ type: 'error', message: errMsg, errorType: 'caption_error' });
        addToast(`⚠️ ${errMsg}`, 'error');
      }
    } catch (err: any) {
      if (postMode === 'reel') {
        captionSourceRef.current = 'auto_reel';
        setCaption(
          buildCompactReelsCaption(product, {
            platform: 'fb_reels',
            offerOrNotes: fbOfferNotes,
            vibe: fbVibe,
            variantIndex: nextVariant,
            isKa: Boolean(isKa),
          })
        );
        addToast(
          isKa ? '✨ Reels ტექსტი განახლდა!' : '✨ Compact Reels caption refreshed!',
          'success'
        );
      } else {
        const errMsg = err?.message || 'Network error generating caption.';
        setStatusAlert({ type: 'error', message: errMsg, errorType: 'caption_error' });
        addToast(`⚠️ ${errMsg}`, 'error');
      }
    } finally {
      setIsGeneratingFbCopy(false);
    }
  };

  const handleCopyText = async () => {
    const success = await copyTextSafely(caption, textareaRef.current);
    if (success) {
      setCopied(true);
      addToast(isKa ? '✅ ტექსტი დაკოპირდა!' : '✅ Ad Copy copied to clipboard!', 'success');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Instagram Carousel Selection & Sorter Handlers
  const toggleIgPhoto = (url: string) => {
    setIgSelectedImages((prev) => {
      if (prev.includes(url)) {
        return prev.filter((u) => u !== url);
      }
      if (prev.length >= 10) {
        addToast(
          isKa ? 'Instagram კარუსელი მაქსიმუმ 10 ფოტოს იტევს.' : 'Instagram Carousels allow a maximum of 10 photos.',
          'warning'
        );
        return prev;
      }
      return [...prev, url];
    });
  };

  const selectUpTo10IgPhotos = () => {
    setIgSelectedImages(images.slice(0, 10));
    setIgActiveSlide(0);
  };

  const moveIgSlide = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= igSelectedImages.length) return;
    setIgSelectedImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setIgActiveSlide(target);
  };

  const makeIgLeadSlide = (index: number) => {
    if (index <= 0 || index >= igSelectedImages.length) return;
    setIgSelectedImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.unshift(moved);
      return next;
    });
    setIgActiveSlide(0);
  };

  const handleDropSlide = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    setIgSelectedImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
    setIgActiveSlide(targetIndex);
    setDragIndex(null);
  };

  const regenerateIgCaption = async () => {
    if (!product) return;
    const nextIdx = igVariant + 1;
    setIgVariant(nextIdx);
    setIgCaption(buildInstagramCarouselCaption(product, nextIdx, Boolean(isKa)));
  };

  const enhanceIgCaptionWithAi = async () => {
    if (!product || isEnhancingIgCopy) return;
    setIsEnhancingIgCopy(true);
    try {
      const res = await fetch('/api/generate-product-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: product.title,
          titleKa: product.titleKa,
          category: product.category,
          price: product.price,
          images: igSelectedImages.slice(0, 3),
          tone: 'high-converting',
          language: isKa ? 'ka' : 'en',
        }),
      });
      const json: any = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.data) {
        const d = json.data;
        const featuresList: string[] = isKa
          ? (Array.isArray(d.featuresKa) && d.featuresKa.length ? d.featuresKa : [])
          : (Array.isArray(d.featuresEn) && d.featuresEn.length ? d.featuresEn : []);
        const summary = (isKa ? (d.descriptionKa || product.descriptionKa || product.description) : (d.descriptionEn || product.description)) || '';
        const aiTitle = (isKa ? (d.titleKa || product.titleKa || product.title) : (d.titleEn || product.title)) || product.title;
        const highlights = extractTopProductHighlights(
          product,
          Boolean(isKa),
          featuresList.length > 0 ? featuresList : undefined
        );
        const cleanSummaryHook = (() => {
          const clean = summary.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (!clean) return buildLifestyleProductHook(aiTitle, highlights, igVariant, Boolean(isKa));
          const sentences = clean.match(/[^.!?]+[.!?]+/g);
          if (sentences && sentences.length > 0) {
            return sentences.slice(0, 2).join(' ').trim();
          }
          return clean.length > 180 ? `${clean.slice(0, 177).trim()}…` : clean;
        })();
        const bulletBlock = highlights.map((f) => `✓ ${f}`).join('\n');
        const priceLine = buildLuxurySocialPricingLine(product, Boolean(isKa));
        const cta = buildInstagramLinkInBioCta();
        setIgCaption(
          `${cleanSummaryHook}\n\n` +
          `${bulletBlock}\n\n` +
          `${priceLine}\n` +
          `${SOCIAL_SHIPPING_TRUST_LINE}\n\n` +
          `${cta}\n\n` +
          `#DBUYStore #InstagramShop #LuxuryEssentials #CuratedLiving #TrendingNow`
        );
        addToast(isKa ? '✨ AI ტექსტი განახლდა!' : '✨ AI Instagram caption generated!', 'success');
      } else {
        await regenerateIgCaption();
      }
    } catch {
      await regenerateIgCaption();
    } finally {
      setIsEnhancingIgCopy(false);
    }
  };

  const handleCopyIgCaption = async () => {
    const success = await copyTextSafely(igCaption, igTextareaRef.current);
    if (success) {
      setIgCopied(true);
      addToast(isKa ? '✅ Instagram ტექსტი დაკოპირდა!' : '✅ Instagram caption copied!', 'success');
      setTimeout(() => setIgCopied(false), 2000);
    }
  };

  const directBioProductUrl = product
    ? `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}${(product.customSlug && product.customSlug.trim() && product.customSlug.trim() !== String(product.id)) ? `/${encodeURIComponent(product.customSlug.trim())}` : ''}`
    : 'https://www.dbuystore.com/bio';

  const handleCopyDirectProductLink = async () => {
    const success = await copyTextSafely(directBioProductUrl);
    if (success) {
      setIgLinkCopied(true);
      addToast(
        isKa ? '🔗 პროდუქტის პირდაპირი ბმული დაკოპირდა!' : '🔗 Direct product link copied!',
        'success'
      );
      setTimeout(() => setIgLinkCopied(false), 2000);
    }
  };

  // TikTok OAuth & Caption Handlers
  const handleRefreshTikTokStatus = async () => {
    setIsCheckingTtStatus(true);
    try {
      const status = await checkTikTokConnectionStatus();
      setTtConnection(status);
      if (status.connected) {
        const infoRes = await fetchTikTokCreatorInfo();
        if (infoRes.success && infoRes.data) {
          setTtCreatorInfo(infoRes.data);
        }
      } else {
        setTtCreatorInfo(null);
      }
    } finally {
      setIsCheckingTtStatus(false);
    }
  };

  const handleConnectTikTok = async () => {
    if (isConnectingTt) return;
    setIsConnectingTt(true);
    setTtStatusAlert(null);
    try {
      const res = await getTikTokAuthUrl();
      if (!res.success || !res.url) {
        const errMsg =
          res.error ||
          (isKa
            ? 'TikTok OAuth კონფიგურაცია არ არის დაყენებული სერვერზე.'
            : 'TikTok API credentials are not configured on the server.');
        setTtStatusAlert({ type: 'error', message: errMsg });
        addToast(`⚠️ ${errMsg}`, 'error');
        setIsConnectingTt(false);
        return;
      }

      const popup = window.open(
        res.url,
        'tiktok_oauth_popup',
        'width=600,height=740,scrollbars=yes,resizable=yes'
      );
      if (!popup || popup.closed || typeof popup.closed === 'undefined') {
        const popupMsg = isKa
          ? 'გთხოვთ დაუშვათ pop-up ფანჯრები ბრაუზერში TikTok-ით შესასვლელად.'
          : 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
        setTtStatusAlert({ type: 'error', message: popupMsg });
        addToast(`⚠️ ${popupMsg}`, 'warning');
        setIsConnectingTt(false);
        return;
      }

      const pollTimer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(pollTimer);
          setIsConnectingTt(false);
          handleRefreshTikTokStatus();
        }
      }, 650);
    } catch (err: any) {
      setIsConnectingTt(false);
      setTtStatusAlert({
        type: 'error',
        message: err?.message || 'Failed to launch TikTok OAuth.',
      });
    }
  };

  const handleDisconnectTikTok = async () => {
    if (isDisconnectingTt) return;
    setIsDisconnectingTt(true);
    try {
      const res = await disconnectTikTokAccount();
      if (res.success) {
        setTtConnection((prev) => ({
          configured: prev?.configured ?? true,
          connected: false,
          redirectUri: prev?.redirectUri,
        }));
        setTtCreatorInfo(null);
        setTtStatusAlert(null);
        addToast(isKa ? 'TikTok ანგარიში გაითიშა.' : 'TikTok account disconnected.', 'info');
      } else {
        addToast(`❌ ${res.error || 'Disconnect failed'}`, 'error');
      }
    } finally {
      setIsDisconnectingTt(false);
    }
  };

  const regenerateTtCaption = async () => {
    if (!product || isGeneratingTtCopy) return;
    const nextIdx = ttVariant + 1;
    setTtVariant(nextIdx);
    setIsGeneratingTtCopy(true);
    try {
      const highlights = extractTopProductHighlights(product, Boolean(isKa));
      const res = await generateFacebookAiCaption({
        publish_mode: 'fb_reel',
        platform: 'tiktok',
        vibe: ttVibe,
        include_direct_link: ttIncludeDirectLink,
        page_handle: '@Dbuystore',
        store_domain: 'dbuystore.com',
        product_title: product.title || 'Featured Essential',
        product_url: `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`,
        product_price: typeof product.price === 'number' ? product.price : Number(product.price) || undefined,
        product_orig_price:
          typeof (product as any).origPrice === 'number'
            ? (product as any).origPrice
            : Number((product as any).origPrice) || undefined,
        product_description: product.description || undefined,
        product_features: highlights,
        language: isKa ? 'ka' : 'en',
        variation_index: nextIdx,
      });
      if (res.success && res.caption) {
        setTtCaption(
          normalizeShortFormCaption(res.caption, {
            platform: 'tiktok',
            productTitle: product.title,
            category: product.category,
          })
        );
        addToast(isKa ? '✨ TikTok AI ტექსტი განახლდა!' : '✨ Short-form TikTok caption generated!', 'success');
      } else {
        setTtCaption(
          buildCompactReelsCaption(product, {
            platform: 'tiktok',
            vibe: ttVibe,
            variantIndex: nextIdx,
            isKa: Boolean(isKa),
            includeDirectLink: ttIncludeDirectLink,
          })
        );
        addToast(`⚠️ ${res.error || 'AI unavailable, used compact Reels caption.'}`, 'warning');
      }
    } catch {
      setTtCaption(
        buildCompactReelsCaption(product, {
          platform: 'tiktok',
          vibe: ttVibe,
          variantIndex: nextIdx,
          isKa: Boolean(isKa),
          includeDirectLink: ttIncludeDirectLink,
        })
      );
    } finally {
      setIsGeneratingTtCopy(false);
    }
  };

  const handleCopyTtCaption = async () => {
    const success = await copyTextSafely(ttCaption, ttTextareaRef.current);
    if (success) {
      setTtCopied(true);
      addToast(isKa ? '✅ TikTok ტექსტი დაკოპირდა!' : '✅ TikTok caption copied!', 'success');
      setTimeout(() => setTtCopied(false), 2000);
    }
  };

  const handleSelectTtVideoFile = (file?: File | null) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (file.type && !file.type.startsWith('video/') && !lowerName.endsWith('.mp4')) {
      const msg = isKa ? 'გთხოვთ აირჩიოთ MP4 ვიდეო ფაილი.' : 'Please select a valid MP4 video file.';
      addToast(`⚠️ ${msg}`, 'error');
      setTtStatusAlert({ type: 'error', message: msg });
      return;
    }
    setTtVideoFile(file);
    setTtGeneratedByStudio(false);
    setTtGeneratedMeta(null);
    setTtVideoSourceMode('file');
    setTtStatusAlert(null);
    setTtProgress(null);
  };

  const handleTtStudioVideoGenerated = (result: PromoVideoGenerationResult) => {
    setTtVideoFile(result.file);
    setTtGeneratedByStudio(true);
    setTtGeneratedMeta({
      aspectRatio: result.aspectRatio,
      hasVoiceover: result.hasVoiceover,
      durationSec: result.durationSec,
    });
    setTtProgress(null);
    setTtStatusAlert({
      type: 'success',
      message: isKa
        ? `${result.aspectRatio} კომერციული ვიდეო მზადაა (${(result.file.size / (1024 * 1024)).toFixed(2)} MB)! დააჭირეთ „ვიდეოს გამოქვეყნება TikTok-ზე“.`
        : `${result.aspectRatio} Commercial Video ready (${(result.file.size / (1024 * 1024)).toFixed(2)} MB, ${result.durationSec}s MP4${result.hasVoiceover ? ' · English Voiceover + Auto-Ducked Music' : ''})! Click "Publish MP4 Video to TikTok" below to share.`,
    });
    addToast(
      isKa
        ? `🎬 ${result.aspectRatio} კომერციული ვიდეო შეიქმნა!`
        : `🎬 ${result.aspectRatio} Commercial Ad Video generated!`,
      'success'
    );
  };

  // Safe early return placed AFTER all React hooks have been called unconditionally
  if (!isOpen || !product) {
    return null;
  }

  const downloadPhotosAndOpenFacebook = async () => {
    const photosToDownload = selectedImages.length > 0 ? selectedImages : images;
    for (let i = 0; i < photosToDownload.length; i++) {
      const img = photosToDownload[i];
      const href = img.startsWith('data:') ? img : `https://wsrv.nl/?url=${encodeURIComponent(img)}&output=jpg`;
      const a = document.createElement('a');
      a.href = href;
      a.download = `dbuy-photo-${i + 1}.jpg`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      await new Promise(r => setTimeout(r, 250));
    }
    window.open(FB_PAGE_URL, '_blank');
  };

  const handleVerifyAndSaveToken = async () => {
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      addToast(isKa ? 'შეიყვანეთ Meta Access Token' : 'Please paste a Meta Access Token', 'error');
      return;
    }

    setIsSavingToken(true);
    try {
      const [status, igStatus] = await Promise.all([
        checkFacebookConnectionStatus({
          accessToken: trimmed,
          pageId: pageId || FB_PAGE_ID,
        }),
        checkInstagramConnectionStatus({
          accessToken: trimmed,
          pageId: pageId || FB_PAGE_ID,
        }),
      ]);

      if (status.connected || igStatus.connected) {
        const finalToken = status.resolvedPageToken || trimmed;
        localStorage.setItem('dbuy_fb_page_token', finalToken);
        setCustomToken(finalToken);
        if (status.pageId) {
          setPageId(status.pageId);
          localStorage.setItem('dbuy_fb_page_id', status.pageId);
        }
        setFbConnection(status);
        setIgConnection(igStatus);
        setTokenInput('');
        setShowTokenEditor(false);
        setStatusAlert(null);
        setIgStatusAlert(null);
        addToast(
          isKa
            ? `✅ დაკავშირდა: ${status.pageName || '@Dbuystore'} & @${igStatus.username || 'dbuy.store'}`
            : `✅ Connected to ${status.pageName || '@Dbuystore'} & @${igStatus.username || 'dbuy.store'}!`,
          'success'
        );
      } else {
        addToast(`❌ ${status.error || igStatus.error || 'Token verification failed'}`, 'error');
        setFbConnection(status);
        setIgConnection(igStatus);
      }
    } finally {
      setIsSavingToken(false);
    }
  };

  const handlePublishToFacebook = async () => {
    if (isPublishing) return;
    setIsPublishing(true);
    try {
      setButtonText(isKa ? '⏳ მიმდინარეობს ატვირთვა...' : '⏳ Publishing to Facebook...');
      setStatusAlert(null);

      const productLink = `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`;
      const adMessage = caption.includes(productLink)
        ? caption
        : `${caption}\n\n👉 Shop now: ${productLink}`;

      const activePageId = (pageId && pageId !== 'me') ? pageId : FB_PAGE_ID;

      const result = await publishFacebookFeedPost({
        link: productLink,
        message: adMessage,
        accessToken: customToken || undefined,
        pageId: activePageId,
      });

      if (result.success) {
        const msg = isKa ? 'პოსტი წარმატებით აიტვირთა!' : 'Post published successfully!';
        addToast(`✅ ${msg}`, 'success');
        setStatusAlert({ type: 'success', message: msg, postId: result.postId });
        setButtonText(isKa ? '✅ წარმატებით აიტვირთა!' : '🚀 Published Successfully!');
        setButtonColor('#10B981');
      } else if (result.requiresReconnect) {
        const errMsg = result.error || (isKa ? 'Facebook ტოკენის ვადა ამოიწურა — გთხოვთ განაახლოთ' : 'Facebook session expired — please update your Page Access Token above.');
        addToast(`⚠️ ${errMsg}`, 'error');
        setFbConnection({ connected: false, expired: true, requiresReconnect: true, error: errMsg });
        setShowTokenEditor(true);
        setStatusAlert({ type: 'error', message: errMsg });
        setButtonText(isKa ? '🚀 სცადეთ თავიდან' : '🚀 Retry Feed Post');
        setButtonColor('#1877F2');
      } else {
        await copyTextSafely(caption, textareaRef.current);
        const fbSharerUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(productLink)}&quote=${encodeURIComponent(caption)}`;
        window.open(fbSharerUrl, '_blank', 'width=620,height=600');

        const msg = isKa
          ? 'ტექსტი დაკოპირდა! Facebook-ის ფანჯარა გაიხსნა @Dbuystore გვერდზე გასაზიარებლად.'
          : 'Ad copy copied! Facebook composer opened to share to @Dbuystore.';
        addToast(`🚀 ${msg}`, 'info');
        setStatusAlert({ type: 'success', message: msg });
        setButtonText(isKa ? '✅ გახსნილია FB-ზე' : '🚀 Opened on Facebook');
        setButtonColor('#1877F2');
      }
    } catch {
      const productLink = `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`;
      await copyTextSafely(caption, textareaRef.current);
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(productLink)}&quote=${encodeURIComponent(caption)}`, '_blank', 'width=620,height=600');
      const msg = isKa ? 'Facebook გაიხსნა!' : 'Opened Facebook composer!';
      setStatusAlert({ type: 'success', message: msg });
      setButtonText(isKa ? '✅ გახსნილია FB-ზე' : '🚀 Opened on Facebook');
    } finally {
      setIsPublishing(false);
    }
  };

  const publishGalleryToFacebook = async () => {
    if (isPublishing) return;

    if (selectedImages.length === 0) {
      const emptyMsg = isKa ? 'აირჩიეთ მინიმუმ ერთი ფოტო გალერეისთვის.' : 'Please select at least one photo for the gallery.';
      addToast(`⚠️ ${emptyMsg}`, 'error');
      setStatusAlert({ type: 'error', message: emptyMsg });
      return;
    }

    setIsPublishing(true);
    setButtonText(
      isKa
        ? `⏳ იტვირთება ${selectedImages.length} ფოტო გალერეაში...`
        : `⏳ Uploading ${selectedImages.length} Photos to Gallery...`
    );
    setStatusAlert(null);

    try {
      const copiedText = await copyTextSafely(caption, textareaRef.current);
      if (copiedText) {
        addToast(isKa ? '✅ ტექსტი დაკოპირდა!' : '✅ Ad Text Copied!', 'success');
      }

      const productShareUrl = `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`;
      const activePageId = (pageId && pageId !== 'me') ? pageId : FB_PAGE_ID;

      const res = await publishFacebookPublish({
        images: selectedImages,
        message: caption,
        link: productShareUrl,
        accessToken: customToken || undefined,
        pageId: activePageId,
      });

      if (res.success && res.postId) {
        const count = res.attachedCount ?? selectedImages.length;
        const msg = isKa
          ? `${count}-ფოტოიანი გალერეა ერთ პოსტად წარმატებით გამოქვეყნდა!`
          : `Successfully published ${count}-photo gallery into a single Facebook post!`;
        addToast(`✅ ${msg}`, 'success');
        setStatusAlert({ type: 'success', message: msg, postId: res.postId });
        setButtonText(isKa ? '✅ წარმატებით აიტვირთა!' : '🚀 Gallery Published!');
        setButtonColor('#10B981');
      } else {
        const errMsg = res.error || (isKa ? 'გალერეის გამოქვეყნება ვერ მოხერხდა' : 'Failed to publish multi-photo gallery post');
        if (res.requiresReconnect) {
          setFbConnection({ connected: false, expired: true, requiresReconnect: true, error: errMsg });
          setShowTokenEditor(true);
        }
        addToast(`❌ ${errMsg}`, 'error');
        setStatusAlert({ type: 'error', message: errMsg });
        setButtonText(isKa ? '🚀 სცადეთ თავიდან' : '🚀 Retry Multi-Photo Gallery');
        setButtonColor('#1877F2');
      }
    } catch (err: any) {
      const errMsg = err?.message || (isKa ? 'ქსელური შეცდომა' : 'Network error publishing gallery');
      addToast(`❌ ${errMsg}`, 'error');
      setStatusAlert({ type: 'error', message: errMsg });
      setButtonText(isKa ? '🚀 სცადეთ თავიდან' : '🚀 Retry Multi-Photo Gallery');
      setButtonColor('#1877F2');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSelectFbReelFile = (file?: File | null) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (file.type && !file.type.startsWith('video/') && !lowerName.endsWith('.mp4')) {
      const msg = isKa ? 'გთხოვთ აირჩიოთ MP4 ვიდეო ფაილი.' : 'Please select a valid 9:16 MP4 video file.';
      addToast(`⚠️ ${msg}`, 'error');
      setStatusAlert({ type: 'error', message: msg, errorType: 'validation' });
      return;
    }
    setFbReelFile(file);
    setFbReelGeneratedByStudio(false);
    setFbReelMeta(null);
    setStatusAlert(null);
    setButtonColor('#1877F2');
    setButtonText('Publish Reel to Facebook');
  };

  const handleFbReelStudioVideoGenerated = (result: PromoVideoGenerationResult) => {
    setFbReelFile(result.file);
    setFbReelGeneratedByStudio(true);
    setFbReelMeta({
      aspectRatio: result.aspectRatio,
      hasVoiceover: result.hasVoiceover,
      durationSec: result.durationSec,
    });
    setFbShowVideoGenerator(false);
    setButtonColor('#1877F2');
    setButtonText('Publish Reel to Facebook');
    setStatusAlert({
      type: 'success',
      message: isKa
        ? `${result.aspectRatio} Reel ვიდეო მზადაა (${(result.file.size / (1024 * 1024)).toFixed(2)} MB)! დააჭირეთ „Publish Reel to Facebook“.`
        : `${result.aspectRatio} Reel MP4 ready (${(result.file.size / (1024 * 1024)).toFixed(2)} MB, ${result.durationSec}s). Click "Publish Reel to Facebook" below.`,
    });
    addToast(
      isKa ? `🎬 ${result.aspectRatio} Reel ვიდეო შეიქმნა!` : `🎬 ${result.aspectRatio} Reel video generated!`,
      'success'
    );
  };

  const handlePublishReelToFacebook = async () => {
    if (isPublishing) return;

    const hasFile = Boolean(fbReelFile);
    const trimmedUrl = fbReelVideoUrl.trim();
    if (!hasFile && !trimmedUrl) {
      const msg = isKa
        ? 'ატვირთეთ 9:16 MP4 ვიდეო ან დააჭირეთ „Generate Reel Video“.'
        : 'Please upload a 9:16 MP4 video, enter an HTTPS MP4 URL, or click "Generate Reel Video".';
      addToast(`⚠️ ${msg}`, 'error');
      setStatusAlert({ type: 'error', message: msg, errorType: 'validation' });
      return;
    }

    setIsPublishing(true);
    setStatusAlert(null);
    setButtonColor('#1877F2');
    setButtonText(isKa ? '⏳ იტვირთება Reel Facebook-ზე...' : 'Uploading Reel to Facebook...');

    try {
      const activePageId = (pageId && pageId !== 'me') ? pageId : FB_PAGE_ID;
      const result = await publishFacebookReel({
        file: hasFile ? fbReelFile : null,
        videoUrl: !hasFile ? trimmedUrl : undefined,
        description: caption,
        accessToken: customToken || undefined,
        pageId: activePageId,
      });

      if (result.success) {
        const msg = isKa
          ? 'Facebook Reel წარმატებით გამოქვეყნდა!'
          : 'Facebook Reel published successfully to @Dbuystore!';
        addToast(`✅ ${msg}`, 'success');
        setStatusAlert({
          type: 'success',
          message: msg,
          postId: result.postId || result.videoId,
          reelUrl: result.reelUrl,
        });
        setButtonText(isKa ? '✅ Reel გამოქვეყნდა!' : 'Reel Published!');
        setButtonColor('#10B981');
      } else {
        const errMsg = result.error || 'Failed to publish Facebook Reel.';
        if (result.requiresReconnect || result.expired) {
          setFbConnection({
            connected: false,
            expired: Boolean(result.expired),
            requiresReconnect: true,
            error: errMsg,
          });
          setShowTokenEditor(true);
        }
        addToast(`❌ ${errMsg}`, 'error');
        setStatusAlert({
          type: 'error',
          message: errMsg,
          errorType: result.errorType,
          step: result.step,
        });
        setButtonText(isKa ? 'ხელახლა ცდა' : 'Retry Publish Reel to Facebook');
        setButtonColor('#1877F2');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Network error publishing Facebook Reel.';
      addToast(`❌ ${errMsg}`, 'error');
      setStatusAlert({ type: 'error', message: errMsg, errorType: 'upload', step: 'upload' });
      setButtonText(isKa ? 'ხელახლა ცდა' : 'Retry Publish Reel to Facebook');
      setButtonColor('#1877F2');
    } finally {
      setIsPublishing(false);
    }
  };

  // One-Click Instagram Carousel Publisher Handler
  const handlePublishToInstagram = async () => {
    if (isPublishingIg) return;

    if (igSelectedImages.length < 2 || igSelectedImages.length > 10) {
      const errMsg = isKa
        ? 'Instagram კარუსელისთვის აირჩიეთ 2-დან 10-მდე ფოტო.'
        : 'Please select between 2 and 10 high-resolution photos for an Instagram Carousel.';
      addToast(`⚠️ ${errMsg}`, 'error');
      setIgStatusAlert({ type: 'error', message: errMsg });
      return;
    }

    setIsPublishingIg(true);
    setIgStatusAlert({ type: 'info', message: isKa ? 'მედია ფაილების ატვირთვა...' : 'Uploading media...' });
    setIgProgress({ stage: 'uploading', message: 'Uploading media...' });

    const activePageId = (pageId && pageId !== 'me') ? pageId : FB_PAGE_ID;
    const cleanedIgCaption = igCaption
      .replace(/\(?\s*or\s+visit\s+dbuystore\.com\s*&\s*search\s*ID:\s*[A-Za-z0-9_-]+\s*\)?/gi, '')
      .trim();
    const hasBioCta =
      cleanedIgCaption.includes('@dbuy.store') ||
      cleanedIgCaption.toLowerCase().includes('link in our bio') ||
      cleanedIgCaption.toLowerCase().includes('link in bio') ||
      cleanedIgCaption.includes('dbuystore.com/bio');
    const finalCaption = hasBioCta
      ? cleanedIgCaption
      : `${cleanedIgCaption}\n\n${buildInstagramLinkInBioCta()}`;

    try {
      const result = await publishInstagramCarousel(
        {
          product,
          images: igSelectedImages,
          caption: finalCaption,
          accessToken: customToken || undefined,
          pageId: activePageId,
          igUserId: igConnection?.igUserId,
        },
        (progress) => {
          setIgProgress(progress);
          setIgStatusAlert({
            type: progress.stage === 'published' ? 'success' : 'info',
            message: progress.message,
          });
        }
      );

      if (result.success) {
        const successMsg = isKa
          ? `წარმატებით გამოქვეყნდა @${igConnection?.username || 'dbuy.store'}-ზე!`
          : `Published successfully to @${igConnection?.username || 'dbuy.store'}!`;
        setIgProgress({ stage: 'published', message: successMsg });
        setIgStatusAlert({
          type: 'success',
          message: successMsg,
          permalink: result.permalink || 'https://www.instagram.com/dbuy.store/',
          mediaId: result.mediaId,
        });
        addToast(`✅ ${successMsg}`, 'success');
      } else {
        const errMsg = result.error || 'Failed to publish carousel to Instagram.';
        if (result.requiresReconnect) {
          setIgConnection((prev) => ({
            ...prev,
            connected: false,
            expired: true,
            requiresReconnect: true,
            error: errMsg,
          }));
          setShowTokenEditor(true);
        }
        setIgProgress({ stage: 'error', message: errMsg });
        setIgStatusAlert({ type: 'error', message: errMsg });
        addToast(`❌ ${errMsg}`, 'error');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Network error publishing carousel to Instagram.';
      setIgProgress({ stage: 'error', message: errMsg });
      setIgStatusAlert({ type: 'error', message: errMsg });
      addToast(`❌ ${errMsg}`, 'error');
    } finally {
      setIsPublishingIg(false);
    }
  };

  // One-Click TikTok Video Publisher Handler
  const handlePublishToTikTok = async () => {
    if (isPublishingTt) return;

    if (!ttConnection?.connected) {
      const msg = isKa
        ? 'გთხოვთ ჯერ დააკავშიროთ თქვენი TikTok ანგარიში.'
        : 'Please connect your TikTok account first.';
      addToast(`⚠️ ${msg}`, 'warning');
      setTtStatusAlert({ type: 'error', message: msg });
      return;
    }

    if (ttVideoSourceMode !== 'url' && !ttVideoFile) {
      const msg = isKa
        ? 'გთხოვთ აირჩიოთ ან შექმნათ ასატვირთი MP4 ვიდეო.'
        : 'Please select an MP4 file or generate an AI Promo Video first.';
      addToast(`⚠️ ${msg}`, 'warning');
      setTtStatusAlert({ type: 'error', message: msg });
      return;
    }

    if (ttVideoSourceMode === 'url' && !ttVideoUrlInput.trim()) {
      const msg = isKa
        ? 'გთხოვთ შეიყვანოთ MP4 ვიდეოს საჯარო ბმული.'
        : 'Please provide a public HTTPS MP4 video URL.';
      addToast(`⚠️ ${msg}`, 'warning');
      setTtStatusAlert({ type: 'error', message: msg });
      return;
    }

    setIsPublishingTt(true);
    setTtStatusAlert({
      type: 'info',
      message: isKa ? 'მიმდინარეობს TikTok-ზე ატვირთვა...' : 'Initializing TikTok video upload...',
    });

    try {
      const result = await publishVideoToTikTok(
        {
          file: ttVideoSourceMode !== 'url' ? ttVideoFile : null,
          videoUrl: ttVideoSourceMode === 'url' ? ttVideoUrlInput.trim() : undefined,
          publishMode: ttPublishMode,
          caption: ttCaption,
          privacyLevel: ttPrivacyLevel,
          disableComment: ttDisableComment,
          disableDuet: ttDisableDuet,
          disableStitch: ttDisableStitch,
          brandOrganicToggle: ttDiscloseCommercial ? ttBrandOrganic : false,
          brandContentToggle:
            ttDiscloseCommercial && ttPrivacyLevel !== 'SELF_ONLY' ? ttBrandContent : false,
        },
        (progress) => {
          setTtProgress(progress);
          setTtStatusAlert({
            type:
              progress.stage === 'published'
                ? 'success'
                : progress.stage === 'error'
                ? 'error'
                : 'info',
            message: progress.message,
            errorCode: progress.errorCode,
            errorMessage: progress.errorMessage,
          });
        }
      );

      if (result.success) {
        const isInboxResult =
          result.status === 'SEND_TO_USER_INBOX' || ttPublishMode === 'inbox';
        const successMsg = isInboxResult
          ? isKa
            ? 'ვიდეო გაიგზავნა TikTok Inbox / Drafts-ში! შეამოწმეთ TikTok შეტყობინებები გამოსაქვეყნებლად.'
            : 'Video delivered to your TikTok Inbox / Drafts! Check your TikTok app notifications to finish posting.'
          : isKa
          ? 'ვიდეო წარმატებით გამოქვეყნდა TikTok-ზე!'
          : `Video published to TikTok (${ttConnection.displayName || 'Creator'})!`;
        setTtStatusAlert({
          type: 'success',
          message: successMsg,
          publishId: result.publishId,
        });
        addToast(`✅ ${successMsg}`, 'success');
      } else {
        const errCode = result.errorCode || '';
        const errMessage = result.errorMessage || result.error || 'Failed to publish video to TikTok.';
        const combinedToast = errCode ? `[${errCode}] ${errMessage}` : errMessage;
        if (result.requiresReconnect) {
          setTtConnection((prev) => ({
            configured: prev?.configured ?? true,
            connected: false,
            requiresReconnect: true,
            redirectUri: prev?.redirectUri,
            error: combinedToast,
          }));
        }
        setTtStatusAlert({
          type: 'error',
          message: errMessage,
          errorCode: errCode || undefined,
          errorMessage: errMessage,
        });
        addToast(`❌ ${combinedToast}`, 'error');
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Unexpected error publishing video to TikTok.';
      setTtStatusAlert({ type: 'error', message: errMsg, errorMessage: errMsg });
      addToast(`❌ ${errMsg}`, 'error');
    } finally {
      setIsPublishingTt(false);
    }
  };

  const igHandle = `@${igConnection?.username || 'dbuy.store'}`;
  const ttHandle =
    ttCreatorInfo?.creatorNickname ||
    ttConnection?.displayName ||
    'TikTok Creator';
  const ttAvatar =
    ttCreatorInfo?.creatorAvatarUrl || ttConnection?.avatarUrl || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="relative w-full max-w-3xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl flex flex-col max-h-[92vh] border border-slate-200 dark:border-slate-800">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center gap-4">
          <div className="min-w-0">
            <h3 className="text-lg font-black text-slate-900 dark:text-white truncate">
              {activePlatform === 'facebook'
                ? (isKa ? 'Facebook პოსტის გამომქვეყნებელი' : 'Facebook Post Publisher')
                : activePlatform === 'instagram'
                ? (isKa ? 'Instagram კარუსელის გამომქვეყნებელი' : 'Instagram Post Publisher')
                : (isKa ? 'TikTok ვიდეოს გამომქვეყნებელი' : 'TikTok Video Publisher')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activePlatform === 'facebook'
                ? (isKa ? 'ავტომატური გამოქვეყნება @Dbuystore გვერდზე' : 'Direct one-click publishing to @Dbuystore page')
                : activePlatform === 'instagram'
                ? (isKa ? `ავტომატური კარუსელის გამოქვეყნება ${igHandle}-ზე` : `Direct one-click carousel publishing to ${igHandle}`)
                : (isKa
                    ? `პირდაპირი MP4 ვიდეოს გამოქვეყნება TikTok-ზე (${ttConnection?.connected ? ttHandle : 'OAuth 2.0'})`
                    : `Direct MP4 video publishing to ${ttConnection?.connected ? ttHandle : 'your connected TikTok account'}`)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Platform Switcher: Facebook Post Publisher vs Instagram Post Publisher vs TikTok Video Publisher */}
        <div className="px-5 pt-4">
          <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl gap-1">
            <button
              type="button"
              onClick={() => setActivePlatform('facebook')}
              className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activePlatform === 'facebook'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Megaphone className="w-4 h-4" />
              <span>{isKa ? 'Facebook პოსტი' : 'Facebook Post Publisher'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePlatform('instagram')}
              className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activePlatform === 'instagram'
                  ? 'bg-white dark:bg-slate-900 text-pink-600 dark:text-pink-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <InstagramOriginalLogo size="xs" showHoverEffect={false} />
              <span>{isKa ? 'Instagram კარუსელი' : 'Instagram Post Publisher'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePlatform('tiktok')}
              className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activePlatform === 'tiktok'
                  ? 'bg-white dark:bg-slate-900 text-cyan-600 dark:text-cyan-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TikTokOriginalLogo size="xs" showHoverEffect={false} />
              <span>{isKa ? 'TikTok ვიდეო' : 'TikTok Video Publisher'}</span>
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* ============================================================== */}
          {/* FACEBOOK POST PUBLISHER TAB (100% Preserved)                   */}
          {/* ============================================================== */}
          {activePlatform === 'facebook' && (
            <>
              {/* Live Facebook Graph API Connection Status */}
              <div className={`rounded-xl border p-3 text-xs sm:text-sm transition-colors ${
                fbConnection?.connected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : isCheckingStatus
                  ? 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
              }`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold min-w-0">
                    {isCheckingStatus ? (
                      <span>⏳ {isKa ? 'მოწმდება Facebook კავშირი...' : 'Checking Facebook Graph API connection...'}</span>
                    ) : fbConnection?.connected ? (
                      <span className="truncate">
                        ✅ {isKa
                          ? `დაკავშირებულია ${fbConnection.pageName || '@Dbuystore'}-თან (Graph API აქტიურია)`
                          : `Connected to ${fbConnection.pageName || '@Dbuystore'} (Graph API Active)`}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {fbConnection?.expired
                            ? (isKa ? 'Facebook სესიის ვადა ამოიწურა — საჭიროა ტოკენის განახლება' : 'Facebook access token expired — reconnect to publish')
                            : (isKa ? 'საჭიროა Facebook Page Access Token' : 'Facebook Page Access Token required')}
                        </span>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTokenEditor(v => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/80 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 border border-current/20 shrink-0 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>{showTokenEditor ? (isKa ? 'დამალვა' : 'Hide') : (fbConnection?.connected ? (isKa ? 'ტოკენის შეცვლა' : 'Update Token') : (isKa ? 'ტოკენის განახლება' : 'Reconnect Token'))}</span>
                  </button>
                </div>

                {showTokenEditor && (
                  <div className="mt-3 pt-3 border-t border-current/15 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-90">
                      <span>
                        {isKa
                          ? 'ჩასვით ახალი Page Access Token ან User Access Token (Graph API Explorer-იდან):'
                          : 'Paste a fresh Page Access Token or User Access Token from Meta Graph API Explorer:'}
                      </span>
                      <a
                        href={`https://developers.facebook.com/tools/explorer/?app_id=${FB_APP_ID}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <span>{isKa ? 'Graph API Explorer-ის გახსნა' : 'Open Graph API Explorer'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={tokenInput}
                        onChange={(e) => setTokenInput(e.target.value)}
                        placeholder="EAA..."
                        className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                      />
                      <button
                        type="button"
                        disabled={isSavingToken || !tokenInput.trim()}
                        onClick={handleVerifyAndSaveToken}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {isSavingToken ? (isKa ? 'მოწმდება...' : 'Verifying...') : (isKa ? 'შემოწმება & შენახვა' : 'Verify & Connect')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Mode Switcher: Link Feed Post vs Multi-Photo Gallery vs Reels Video (9:16) */}
              <div className="flex flex-wrap sm:flex-nowrap p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPostMode('feed');
                    setButtonText(isKa ? '🚀 გამოაქვეყნე Facebook-ზე' : '🚀 Publish Feed Post to Facebook');
                    setButtonColor('#1877F2');
                    setStatusAlert(null);
                  }}
                  className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    postMode === 'feed'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LinkIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isKa ? '🔗 ლინკის პოსტი (Feed Card)' : '🔗 Link Post (Feed Card)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPostMode('gallery');
                    setButtonText(isKa ? '🚀 გამოაქვეყნე გალერეა Facebook-ზე' : '🚀 Publish Multi-Photo Gallery');
                    setButtonColor('#1877F2');
                    setStatusAlert(null);
                  }}
                  className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    postMode === 'gallery'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ImageIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isKa ? '📸 ფოტო ალბომი (Gallery)' : '📸 Multi-Photo Gallery'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPostMode('reel');
                    setButtonText(isKa ? 'Publish Reel to Facebook' : 'Publish Reel to Facebook');
                    setButtonColor('#1877F2');
                    setStatusAlert(null);
                  }}
                  className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    postMode === 'reel'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Video className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isKa ? 'Reels ვიდეო (9:16)' : 'Reels Video (9:16)'}</span>
                </button>
              </div>

              {/* Feed Post Preview Card */}
              {postMode === 'feed' && (
                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center gap-3">
                  {images[0] && (
                    <img
                      src={images[0]}
                      alt={product.title}
                      className="w-16 h-16 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-blue-600 dark:text-blue-400 font-black">dbuystore.com</div>
                    <div className="text-sm font-bold truncate text-slate-900 dark:text-white">{product.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">https://www.dbuystore.com/product/{product.id}</div>
                  </div>
                </div>
              )}

              {/* Photo Gallery Selector */}
              {postMode === 'gallery' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="flex justify-between items-center mb-2.5">
                    <div>
                      <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        {isKa ? 'გალერეის ფოტოები (დააკლიკეთ მთავარ ფოტოდ ასარჩევად)' : 'Gallery Photos (Click photo to set Lead, toggle check to include)'}
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedImages.length < images.length && (
                        <button
                          type="button"
                          onClick={selectAllPhotos}
                          className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {isKa ? 'ყველას მონიშვნა' : 'Select All'}
                        </button>
                      )}
                      <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {selectedImages.length}/{images.length} {isKa ? 'არჩეული' : 'selected'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {images.map((url, i) => {
                      const selectedIdx = selectedImages.indexOf(url);
                      const isSelected = selectedIdx !== -1;
                      const isMain = selectedIdx === 0;
                      return (
                        <div
                          key={url + i}
                          onClick={() => setAsMainPhoto(url)}
                          className={`relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer transition-all group ${
                            isMain
                              ? 'border-blue-500 scale-[1.03] shadow-xs'
                              : isSelected
                              ? 'border-blue-400/70 opacity-95 hover:opacity-100'
                              : 'border-slate-300 dark:border-slate-700 opacity-45 hover:opacity-75'
                          }`}
                        >
                          <img
                            src={url}
                            className="w-full h-full object-cover"
                            alt=""
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectPhoto(url);
                            }}
                            title={isSelected ? (isKa ? 'ამოღება' : 'Remove from gallery') : (isKa ? 'დამატება' : 'Include in gallery')}
                            className={`absolute top-1 right-1 w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold transition shadow-xs cursor-pointer ${
                              isSelected
                                ? 'bg-blue-600 text-white'
                                : 'bg-white/90 text-slate-500 border border-slate-300'
                            }`}
                          >
                            {isSelected ? <Check className="w-3 h-3" /> : ''}
                          </button>
                          {isSelected && (
                            <span className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-black leading-none ${
                              isMain ? 'bg-blue-600 text-white' : 'bg-slate-900/75 text-white'
                            }`}>
                              {isMain ? (isKa ? 'მთავარი' : 'Lead #1') : `#${selectedIdx + 1}`}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Reels Video (9:16) Uploader, Generator & Compact Preview */}
              {postMode === 'reel' && (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {isKa ? 'ვერტიკალური Reels ვიდეო (MP4, 9:16)' : 'Vertical Reel Video (MP4, 9:16)'}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isKa
                            ? 'ატვირთეთ MP4 ფაილი, აირჩიეთ პროდუქტის ვიდეო ან დააგენერირეთ 9:16 Reel'
                            : 'Upload an MP4 file, pick a product video, or generate a 9:16 Reel via the video studio'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFbShowVideoGenerator((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                          fbShowVideoGenerator
                            ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {fbShowVideoGenerator
                            ? (isKa ? 'გენერატორის დამალვა' : 'Hide Video Generator')
                            : (isKa ? 'Generate Reel Video' : 'Generate Reel Video')}
                        </span>
                      </button>
                    </div>

                    {fbShowVideoGenerator && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                        <CommercialVideoStudio
                          product={product}
                          images={images}
                          accentTheme="cyan"
                          defaultAspectRatio="9:16"
                          isKa={isKa}
                          onVideoGenerated={handleFbReelStudioVideoGenerated}
                          onError={(msg) => setStatusAlert({ type: 'error', message: msg, errorType: 'upload' })}
                          onToast={addToast}
                        />
                      </div>
                    )}

                    <input
                      ref={fbReelFileInputRef}
                      type="file"
                      accept="video/mp4,video/*"
                      className="hidden"
                      onChange={(e) => handleSelectFbReelFile(e.target.files?.[0] || null)}
                    />

                    {!fbReelFile && !fbReelVideoUrl.trim() ? (
                      <button
                        type="button"
                        onClick={() => fbReelFileInputRef.current?.click()}
                        className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-blue-500 dark:hover:border-blue-400 bg-white/70 dark:bg-slate-900/50 flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                          <Upload className="w-5 h-5" />
                        </div>
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {isKa ? 'აირჩიეთ 9:16 MP4 ვიდეო ფაილი' : 'Click to upload a 9:16 MP4 video'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          MP4 (H.264) · 9:16 Vertical · up to 100 MB
                        </div>
                      </button>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                        <div className="w-full sm:w-[136px] aspect-[9/16] max-h-[240px] rounded-xl overflow-hidden bg-black border border-slate-700 shrink-0 flex items-center justify-center">
                          <video
                            key={fbReelPreviewUrl || fbReelVideoUrl}
                            src={fbReelPreviewUrl || fbReelVideoUrl}
                            controls
                            playsInline
                            className="w-full h-full object-cover bg-black"
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-2">
                          {fbReelGeneratedByStudio && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-[10px] font-bold">
                              <Sparkles className="w-3 h-3" />
                              <span>
                                Generated {fbReelMeta?.aspectRatio || '9:16'}
                                {fbReelMeta?.durationSec ? ` · ${fbReelMeta.durationSec}s` : ''}
                                {fbReelMeta?.hasVoiceover ? ' · Voiceover' : ''}
                              </span>
                            </span>
                          )}
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {fbReelFile ? fbReelFile.name : 'Selected MP4 URL'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                            {fbReelFile
                              ? `${(fbReelFile.size / (1024 * 1024)).toFixed(2)} MB · ${fbReelFile.type || 'video/mp4'}`
                              : fbReelVideoUrl}
                          </div>
                          <div className="flex flex-wrap gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => fbReelFileInputRef.current?.click()}
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {isKa ? 'ვიდეოს შეცვლა' : 'Replace MP4'}
                            </button>
                            {fbReelFile && fbReelPreviewUrl && (
                              <a
                                href={fbReelPreviewUrl}
                                download={fbReelFile.name}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white border border-slate-700 text-xs font-bold hover:bg-slate-800"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{isKa ? 'ჩამოტვირთვა' : 'Download'}</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setFbReelFile(null);
                                setFbReelVideoUrl('');
                                setFbReelGeneratedByStudio(false);
                                setFbReelMeta(null);
                                if (fbReelFileInputRef.current) fbReelFileInputRef.current.value = '';
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                            >
                              {isKa ? 'წაშლა' : 'Remove'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Optional quick-pick product MP4s & public URL input */}
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700/80 space-y-2">
                      {ttProductVideos.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {isKa ? 'პროდუქტის ვიდეოები:' : 'Product MP4s:'}
                          </span>
                          {ttProductVideos.map((vid, idx) => (
                            <button
                              key={`${vid.url}-fb-${idx}`}
                              type="button"
                              onClick={() => {
                                setFbReelFile(null);
                                setFbReelVideoUrl(vid.url);
                                setFbReelGeneratedByStudio(false);
                                setStatusAlert(null);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                !fbReelFile && fbReelVideoUrl === vid.url
                                  ? 'bg-blue-600 text-white border-blue-500'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-blue-500'
                              }`}
                            >
                              {vid.title}
                            </button>
                          ))}
                        </div>
                      )}
                      <input
                        type="url"
                        value={fbReelVideoUrl}
                        onChange={(e) => {
                          setFbReelFile(null);
                          setFbReelVideoUrl(e.target.value);
                          setFbReelGeneratedByStudio(false);
                        }}
                        placeholder={
                          isKa
                            ? 'ან ჩასვით საჯარო HTTPS MP4 ბმული (https://...)'
                            : 'Or paste a public HTTPS MP4 video URL (https://...)'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Optional offer / notes & vibe selector for AI Reel copywriting */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {isKa ? 'შეთავაზება ან შენიშვნა AI ტექსტისთვის (არასავალდებულო)' : 'Offer or Notes for AI Caption (optional)'}
                      </label>
                      <input
                        type="text"
                        value={fbOfferNotes}
                        onChange={(e) => setFbOfferNotes(e.target.value)}
                        placeholder={
                          isKa
                            ? 'მაგ: 40% ფასდაკლება, უფასო მიტანა'
                            : 'e.g., $48 (40% OFF) or free shipping today'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        {isKa ? 'ტონი (Vibe)' : 'Caption Vibe'}
                      </label>
                      <select
                        value={fbVibe}
                        onChange={(e) => setFbVibe(e.target.value as CaptionVibe)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                      >
                        {CAPTION_VIBE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {isKa ? opt.labelKa : opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Ad Copy Textarea */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isKa ? 'სარეკლამო ტექსტი (Ad Message)' : 'Ad Copy Message'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isGeneratingFbCopy}
                      onClick={regenerate}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-50"
                    >
                      {isGeneratingFbCopy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>
                        {isGeneratingFbCopy
                          ? (isKa ? 'გენერირდება...' : 'Generating...')
                          : (isKa ? 'ტექსტის განახლება' : 'Regenerate')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? (isKa ? 'დაკოპირდა!' : 'Copied!') : (isKa ? 'კოპირება' : 'Copy')}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  ref={textareaRef}
                  value={caption}
                  onChange={(e) => {
                    captionSourceRef.current = 'manual';
                    setCaption(e.target.value);
                  }}
                  className="w-full p-3 h-32 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm focus:ring-2 focus:ring-blue-500 focus:outline-hidden resize-none"
                />
              </div>

              {/* Status Alert Banner */}
              {statusAlert && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-3 ${
                    statusAlert.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <span className="shrink-0 mt-0.5">{statusAlert.type === 'success' ? '✅' : '⚠️'}</span>
                    <div className="min-w-0 space-y-0.5">
                      <span className="break-words">{statusAlert.message}</span>
                      {statusAlert.type === 'error' && statusAlert.step && (
                        <div className="text-[11px] font-normal opacity-80">
                          Stage: {statusAlert.step}
                          {statusAlert.errorType === 'permission'
                            ? ' · Required scopes: pages_manage_posts, pages_read_engagement'
                            : ''}
                        </div>
                      )}
                    </div>
                  </div>
                  {(statusAlert.reelUrl || statusAlert.postId) && statusAlert.type === 'success' && (
                    <a
                      href={statusAlert.reelUrl || `https://www.facebook.com/${statusAlert.postId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 transition shrink-0"
                    >
                      <span>{statusAlert.reelUrl ? 'View Reel' : (isKa ? 'ნახვა FB-ზე' : 'View on Facebook')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {statusAlert.type === 'error' && postMode !== 'reel' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (postMode === 'gallery') {
                          downloadPhotosAndOpenFacebook();
                        } else {
                          const productLink = `https://www.dbuystore.com/product/${encodeURIComponent(String(product.id))}`;
                          window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(productLink)}&quote=${encodeURIComponent(caption)}`, '_blank');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shrink-0 cursor-pointer"
                    >
                      <span>{postMode === 'gallery' ? (isKa ? 'ფოტოების ჩამოტვირთვა & FB' : 'Download & Open FB') : (isKa ? 'გაზიარება FB-ზე' : 'Share via FB')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {statusAlert.type === 'error' && postMode === 'reel' && (statusAlert.errorType === 'permission' || statusAlert.errorType === 'auth_expired') && (
                    <button
                      type="button"
                      onClick={() => setShowTokenEditor(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition shrink-0 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Update Token</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {/* ============================================================== */}
          {/* INSTAGRAM POST PUBLISHER TAB (Carousel v26.0 + /bio CTA)       */}
          {/* ============================================================== */}
          {activePlatform === 'instagram' && (
            <>
              {/* Target @dbuy.store Profile Preview & Graph API Status */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 text-slate-100 p-3.5 text-xs transition-colors">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {igConnection?.profilePictureUrl ? (
                      <img
                        src={igConnection.profilePictureUrl}
                        alt={igHandle}
                        className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                    ) : (
                      <InstagramOriginalLogo size="md" showHoverEffect={false} />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">{igHandle}</span>
                        <span className="text-[11px] text-slate-400">
                          {igConnection?.igName || 'DBUY Store'}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          igConnection?.connected
                            ? 'text-emerald-400'
                            : isCheckingIgStatus
                            ? 'text-slate-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {isCheckingIgStatus
                          ? (isKa ? 'მოწმდება Instagram Business კავშირი...' : 'Verifying Instagram Business Account via Graph API v26.0...')
                          : igConnection?.connected
                          ? (isKa
                              ? `დაკავშირებულია (${igConnection.igUserId}) · Carousel API v26.0 აქტიურია`
                              : `Connected (${igConnection.igUserId}) · Carousel Graph API v26.0 Active`)
                          : (igConnection?.error || (isKa ? 'საჭიროა Meta Page Access Token' : 'Meta Page Access Token required'))}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTokenEditor(v => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 shrink-0 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>{showTokenEditor ? (isKa ? 'დამალვა' : 'Hide') : (igConnection?.connected ? (isKa ? 'ტოკენის შეცვლა' : 'Update Token') : (isKa ? 'ტოკენის განახლება' : 'Reconnect Token'))}</span>
                  </button>
                </div>

                {showTokenEditor && (
                  <div className="mt-3 pt-3 border-t border-slate-700/60 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                      <span>
                        {isKa
                          ? 'ჩასვით Meta Page Access Token (instagram_basic, instagram_content_publish):'
                          : 'Paste a Meta Page Access Token with instagram_basic & instagram_content_publish scopes:'}
                      </span>
                      <a
                        href={`https://developers.facebook.com/tools/explorer/?app_id=${FB_APP_ID}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-pink-400 hover:underline"
                      >
                        <span>{isKa ? 'Graph API Explorer-ის გახსნა' : 'Open Graph API Explorer'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={tokenInput}
                        onChange={(e) => setTokenInput(e.target.value)}
                        placeholder="EAA..."
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:ring-2 focus:ring-pink-500 focus:outline-hidden"
                      />
                      <button
                        type="button"
                        disabled={isSavingToken || !tokenInput.trim()}
                        onClick={handleVerifyAndSaveToken}
                        className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white font-bold text-xs transition disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {isSavingToken ? (isKa ? 'მოწმდება...' : 'Verifying...') : (isKa ? 'შემოწმება & შენახვა' : 'Verify & Connect')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Image Selector (2–10 High-Resolution Product Photos) */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-2.5">
                  <div>
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {isKa
                        ? 'აირჩიეთ 2–10 ფოტო Instagram კარუსელისთვის'
                        : 'Select 2–10 High-Resolution Photos for Carousel'}
                    </h4>
                  </div>
                  <div className="flex items-center gap-3">
                    {igSelectedImages.length < Math.min(10, images.length) && (
                      <button
                        type="button"
                        onClick={selectUpTo10IgPhotos}
                        className="text-[11px] font-bold text-pink-600 dark:text-pink-400 hover:underline cursor-pointer"
                      >
                        {isKa ? 'არჩევა (10-მდე)' : 'Select Up to 10'}
                      </button>
                    )}
                    <span className={`text-[11px] font-bold tabular-nums ${
                      igSelectedImages.length >= 2 && igSelectedImages.length <= 10
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}>
                      {igSelectedImages.length}/10 {isKa ? 'არჩეული (მინ. 2)' : 'selected (2–10 req.)'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {images.map((url, i) => {
                    const selectedIdx = igSelectedImages.indexOf(url);
                    const isSelected = selectedIdx !== -1;
                    const isCover = selectedIdx === 0;
                    return (
                      <button
                        key={`ig-pick-${url}-${i}`}
                        type="button"
                        onClick={() => toggleIgPhoto(url)}
                        className={`relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer transition-all text-left ${
                          isCover
                            ? 'border-pink-500 scale-[1.02] shadow-xs'
                            : isSelected
                            ? 'border-pink-400/75 opacity-100'
                            : 'border-slate-300 dark:border-slate-700 opacity-50 hover:opacity-85'
                        }`}
                      >
                        <img src={url} className="w-full h-full object-cover" alt="" />
                        <span
                          className={`absolute top-1 right-1 w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shadow-xs ${
                            isSelected
                              ? 'bg-pink-600 text-white'
                              : 'bg-white/90 text-slate-500 border border-slate-300'
                          }`}
                        >
                          {isSelected ? <Check className="w-3 h-3" /> : ''}
                        </span>
                        {isSelected && (
                          <span className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-black leading-none tabular-nums ${
                            isCover ? 'bg-pink-600 text-white' : 'bg-slate-900/80 text-white'
                          }`}>
                            {isCover ? (isKa ? 'გარეკანი #1' : 'Cover #1') : `#${selectedIdx + 1}`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Carousel Image Sorter & Live Instagram Swipeable Carousel Preview */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                {/* Left: Carousel Image Sorter */}
                <div className="md:col-span-6 p-4 rounded-2xl bg-slate-900 border border-slate-800 text-slate-100 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-pink-400 shrink-0" />
                      <h4 className="text-xs font-bold text-white">
                        {isKa ? 'კარუსელის თანმიმდევრობა (Sorter)' : 'Carousel Image Sorter'}
                      </h4>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {isKa ? 'გადაადგილეთ სლაიდები' : 'Drag or use arrows'}
                    </span>
                  </div>

                  {igSelectedImages.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400 text-center">
                      {isKa ? 'აირჩიეთ 2-დან 10-მდე ფოტო ზემოთ.' : 'Select 2 to 10 photos above to arrange your carousel.'}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {igSelectedImages.map((url, idx) => {
                        const isActive = idx === igActiveSlide;
                        return (
                          <div
                            key={`sorter-${url}-${idx}`}
                            draggable
                            onDragStart={() => setDragIndex(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleDropSlide(idx)}
                            onClick={() => setIgActiveSlide(idx)}
                            className={`flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-slate-800 border-pink-500/70'
                                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="text-[11px] font-bold text-slate-300 w-6 tabular-nums shrink-0">
                              #{idx + 1}
                            </span>
                            <img
                              src={url}
                              alt=""
                              className="w-10 h-10 rounded-lg object-cover border border-slate-700 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-[11px] font-semibold text-white truncate">
                                {idx === 0 ? (isKa ? 'მთავარი სლაიდი (Cover)' : 'Lead Cover Slide') : `Carousel Slide ${idx + 1}`}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {idx === 0 ? 'Shown on @dbuy.store & /bio grid' : 'Swipe item'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                              {idx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => makeIgLeadSlide(idx)}
                                  title="Make Cover (#1)"
                                  className="px-1.5 py-1 rounded-md bg-slate-800 hover:bg-pink-600/30 text-[10px] font-bold text-pink-300 cursor-pointer"
                                >
                                  #1
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveIgSlide(idx, -1)}
                                title="Move earlier"
                                className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === igSelectedImages.length - 1}
                                onClick={() => moveIgSlide(idx, 1)}
                                title="Move later"
                                className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleIgPhoto(url)}
                                title="Remove slide"
                                className="p-1 rounded-md bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {igSelectedImages.length < 2 && (
                    <div className="text-[11px] text-amber-300 bg-amber-950/50 border border-amber-800/60 rounded-xl px-3 py-2">
                      {isKa
                        ? '⚠️ Instagram კარუსელის გამოსაქვეყნებლად საჭიროა მინიმუმ 2 ფოტო.'
                        : '⚠️ Select at least 2 photos to enable Instagram Carousel publishing.'}
                    </div>
                  )}
                </div>

                {/* Right: Swipeable Instagram Carousel Preview */}
                <div className="md:col-span-6 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col">
                  {/* Mock IG Post Top Bar */}
                  <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <InstagramOriginalLogo size="xs" showHoverEffect={false} />
                      <div className="leading-tight">
                        <div className="text-xs font-bold text-white">{igHandle}</div>
                        <div className="text-[10px] text-slate-400">dbuystore.com/bio</div>
                      </div>
                    </div>
                    {igSelectedImages.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] font-bold text-slate-200 tabular-nums">
                        {igActiveSlide + 1}/{igSelectedImages.length}
                      </span>
                    )}
                  </div>

                  {/* Swipeable Image Viewport */}
                  <div
                    className="relative aspect-square bg-white flex items-center justify-center overflow-hidden select-none"
                    onTouchStart={(e) => {
                      touchStartXRef.current = e.touches[0]?.clientX ?? null;
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartXRef.current === null || igSelectedImages.length < 2) return;
                      const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                      const diff = touchStartXRef.current - endX;
                      if (diff > 35 && igActiveSlide < igSelectedImages.length - 1) {
                        setIgActiveSlide((s) => s + 1);
                      } else if (diff < -35 && igActiveSlide > 0) {
                        setIgActiveSlide((s) => s - 1);
                      }
                      touchStartXRef.current = null;
                    }}
                  >
                    {igSelectedImages[igActiveSlide] ? (
                      <img
                        src={igSelectedImages[igActiveSlide]}
                        alt={`${product.title} slide ${igActiveSlide + 1}`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="text-xs text-slate-400">No slides selected</div>
                    )}

                    {igSelectedImages.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={igActiveSlide === 0}
                          onClick={() => setIgActiveSlide((s) => Math.max(0, s - 1))}
                          className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-950/65 text-white flex items-center justify-center hover:bg-slate-950/85 disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={igActiveSlide === igSelectedImages.length - 1}
                          onClick={() => setIgActiveSlide((s) => Math.min(igSelectedImages.length - 1, s + 1))}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-950/65 text-white flex items-center justify-center hover:bg-slate-950/85 disabled:opacity-25 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Pagination Dots & Preview Caption Footer */}
                  <div className="px-3.5 py-2.5 bg-slate-950 border-t border-slate-800/80 space-y-2">
                    {igSelectedImages.length > 1 && (
                      <div className="flex items-center justify-center gap-1.5">
                        {igSelectedImages.map((_, idx) => (
                          <button
                            key={`dot-${idx}`}
                            type="button"
                            onClick={() => setIgActiveSlide(idx)}
                            aria-label={`Slide ${idx + 1}`}
                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                              idx === igActiveSlide ? 'w-4 bg-pink-500' : 'w-1.5 bg-slate-700 hover:bg-slate-500'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                      <span className="font-bold text-white mr-1.5">{igHandle.replace('@', '')}</span>
                      {igCaption}
                    </p>
                  </div>
                </div>
              </div>

              {/* Auto-Generated AI Instagram Caption */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isKa ? 'Instagram აღწერა + Link in Bio CTA' : 'Instagram Caption + Link in Bio CTA'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isEnhancingIgCopy}
                      onClick={enhanceIgCaptionWithAi}
                      className="inline-flex items-center gap-1 text-xs text-pink-600 dark:text-pink-400 hover:underline font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-pink-50 dark:hover:bg-pink-950/40 disabled:opacity-50"
                    >
                      {isEnhancingIgCopy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      <span>{isKa ? 'AI ტექსტი' : 'AI Caption'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={regenerateIgCaption}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{isKa ? 'განახლება' : 'Regenerate'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyIgCaption}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {igCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{igCopied ? (isKa ? 'დაკოპირდა!' : 'Copied!') : (isKa ? 'კოპირება' : 'Copy')}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  ref={igTextareaRef}
                  value={igCaption}
                  onChange={(e) => setIgCaption(e.target.value)}
                  className="w-full p-3 h-36 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm focus:ring-2 focus:ring-pink-500 focus:outline-hidden resize-none"
                />
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyDirectProductLink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    {igLinkCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <LinkIcon className="w-3.5 h-3.5 text-pink-500" />}
                    <span>
                      {igLinkCopied
                        ? (isKa ? 'ბმული დაკოპირდა!' : 'Link Copied!')
                        : (isKa ? 'პროდუქტის ბმულის კოპირება' : 'Copy Direct Product Link')}
                    </span>
                  </button>
                  <a
                    href="https://dbuystore.com/bio"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-pink-50 dark:bg-pink-950/40 hover:bg-pink-100 dark:hover:bg-pink-900/50 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/60 text-xs font-bold transition-colors"
                  >
                    <span>{isKa ? 'გახსენი /bio მაღაზია' : 'Open /bio Shop Page'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* Instagram Status Alert Banner */}
              {igStatusAlert && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-3 ${
                    igStatusAlert.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : igStatusAlert.type === 'info'
                      ? 'bg-slate-900 text-slate-100 border-slate-700'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {igStatusAlert.type === 'info' && <Loader2 className="w-4 h-4 animate-spin text-pink-400 shrink-0" />}
                    {igStatusAlert.type === 'success' && <span className="shrink-0">✅</span>}
                    {igStatusAlert.type === 'error' && <span className="shrink-0">⚠️</span>}
                    <div className="min-w-0">
                      <div className="break-words">{igStatusAlert.message}</div>
                      {igProgress?.detail && igStatusAlert.type === 'info' && (
                        <div className="text-[11px] font-normal text-slate-400">{igProgress.detail}</div>
                      )}
                    </div>
                  </div>
                  {igStatusAlert.type === 'success' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          setCurrentPage('bio');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 dark:bg-slate-800 text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition cursor-pointer"
                      >
                        <span>{isKa ? 'ნახვა /bio-ზე' : 'View on /bio'}</span>
                      </button>
                      {igStatusAlert.permalink && (
                        <a
                          href={igStatusAlert.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-pink-600 text-white rounded-lg text-xs font-bold hover:bg-pink-700 transition"
                        >
                          <span>{isKa ? 'ნახვა IG-ზე' : 'View on Instagram'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ============================================================== */}
          {/* TIKTOK VIDEO PUBLISHER TAB (OAuth 2.0 + Content Posting v2)    */}
          {/* ============================================================== */}
          {activePlatform === 'tiktok' && (
            <>
              {/* TikTok OAuth 2.0 Connection Card */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 text-slate-100 p-3.5 text-xs transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {ttConnection?.connected && ttAvatar ? (
                      <img
                        src={ttAvatar}
                        alt={ttHandle}
                        className="w-10 h-10 rounded-xl object-cover border border-cyan-400/40 shrink-0"
                      />
                    ) : (
                      <TikTokOriginalLogo size="md" showHoverEffect={false} />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">
                          {ttConnection?.connected ? ttHandle : 'TikTok Login Kit v2'}
                        </span>
                        {ttConnection?.connected && ttCreatorInfo?.creatorUsername && (
                          <span className="text-[11px] text-cyan-300 font-semibold truncate">
                            @{ttCreatorInfo.creatorUsername}
                          </span>
                        )}
                        {ttConnection?.connected && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                            Connected
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          ttConnection?.connected
                            ? 'text-emerald-400'
                            : isCheckingTtStatus
                            ? 'text-slate-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {isCheckingTtStatus
                          ? (isKa ? 'მოწმდება TikTok კავშირი...' : 'Checking TikTok OAuth 2.0 connection...')
                          : ttConnection?.connected
                          ? `OAuth Active (${ttConnection.scope || 'user.info.basic,video.upload,video.publish'})`
                          : ttConnection?.configured === false
                          ? (isKa
                              ? 'დაამატეთ TIKTOK_CLIENT_KEY და TIKTOK_CLIENT_SECRET სერვერზე'
                              : 'Requires TIKTOK_CLIENT_KEY & TIKTOK_CLIENT_SECRET env vars')
                          : (ttConnection?.error ||
                              (isKa ? 'დააკავშირეთ TikTok ანგარიში ვიდეოს ასატვირთად' : 'Connect your TikTok account to publish MP4 videos'))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowTtRedirectHelper((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                      title="Show TikTok Callback URI"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{showTtRedirectHelper ? (isKa ? 'დამალვა' : 'Hide URI') : 'Callback URI'}</span>
                    </button>

                    {ttConnection?.connected ? (
                      <>
                        <button
                          type="button"
                          onClick={handleRefreshTikTokStatus}
                          disabled={isCheckingTtStatus}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer disabled:opacity-50"
                          title="Refresh status"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isCheckingTtStatus ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={handleDisconnectTikTok}
                          disabled={isDisconnectingTt}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-800/70 cursor-pointer disabled:opacity-50"
                        >
                          {isDisconnectingTt ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <LogOut className="w-3 h-3" />
                          )}
                          <span>{isKa ? 'გათიშვა' : 'Disconnect'}</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleConnectTikTok}
                        disabled={isConnectingTt}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-[#25F4EE] to-[#FE2C55] text-slate-950 hover:brightness-105 cursor-pointer disabled:opacity-60"
                      >
                        {isConnectingTt ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <TikTokOriginalLogo size="xs" showHoverEffect={false} />
                        )}
                        <span className="text-white drop-shadow-xs">
                          {isConnectingTt
                            ? (isKa ? 'იხსნება TikTok...' : 'Connecting...')
                            : (isKa ? 'TikTok-ის დაკავშირება' : 'Connect TikTok')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {showTtRedirectHelper && (
                  <div className="mt-3 pt-3 border-t border-slate-800 space-y-1.5 text-[11px] text-slate-300">
                    <div className="font-semibold text-cyan-300">
                      TikTok Developer Portal → Login Kit Redirect URI:
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 truncate font-mono text-[11px]">
                        {ttConnection?.redirectUri || `${window.location.origin}/api/tiktok/callback`}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          const uri = ttConnection?.redirectUri || `${window.location.origin}/api/tiktok/callback`;
                          const ok = await copyTextSafely(uri);
                          if (ok) addToast('✅ Callback URI copied!', 'success');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer shrink-0"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Product Link Reference Card (Matches Facebook Feed Card Styling) */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center gap-3">
                {images[0] && (
                  <img
                    src={images[0]}
                    alt={product.title}
                    className="w-14 h-14 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] uppercase tracking-wider text-cyan-600 dark:text-cyan-400 font-black">
                    DBUYSTORE.COM
                  </div>
                  <div className="text-sm font-bold truncate text-slate-900 dark:text-white">{product.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    https://www.dbuystore.com/product/{product.id}
                  </div>
                </div>
              </div>

              {/* Video Source Switcher: Upload MP4 Video | Product / Public MP4 URL | ✨ AI Promo Video Generator */}
              <div className="grid grid-cols-1 sm:grid-cols-3 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setTtVideoSourceMode('file');
                    setTtStatusAlert(null);
                  }}
                  className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    ttVideoSourceMode === 'file'
                      ? 'bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isKa ? 'MP4 ფაილის ატვირთვა' : 'Upload MP4 Video'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTtVideoSourceMode('url');
                    setTtStatusAlert(null);
                  }}
                  className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    ttVideoSourceMode === 'url'
                      ? 'bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LinkIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isKa ? 'საჯარო MP4 ბმული' : 'Product / Public MP4 URL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTtVideoSourceMode('generator');
                    setTtStatusAlert(null);
                  }}
                  className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    ttVideoSourceMode === 'generator'
                      ? 'bg-gradient-to-r from-[#25F4EE] via-[#19B5FE] to-[#F97316] text-slate-950 shadow-md font-extrabold'
                      : 'bg-slate-900/5 dark:bg-slate-900/60 text-cyan-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white border border-cyan-500/30'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isKa ? '✨ AI პრომო ვიდეო' : '✨ AI Promo Video Generator'}</span>
                </button>
              </div>

              {/* Upgraded 4-Stage Commercial Video Studio */}
              {ttVideoSourceMode === 'generator' && (
                <CommercialVideoStudio
                  product={product}
                  images={images}
                  accentTheme="cyan"
                  defaultAspectRatio="9:16"
                  isKa={isKa}
                  onVideoGenerated={handleTtStudioVideoGenerated}
                  onError={(msg) => setTtStatusAlert({ type: 'error', message: msg })}
                  onToast={addToast}
                />
              )}

              {/* MP4 Video Picker & Preview (Used for Upload MP4 Video OR Generated AI Promo Video Preview) */}
              {ttVideoSourceMode !== 'url' ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <input
                    ref={ttFileInputRef}
                    type="file"
                    accept="video/mp4,video/*"
                    className="hidden"
                    onChange={(e) => handleSelectTtVideoFile(e.target.files?.[0] || null)}
                  />

                  {!ttVideoFile ? (
                    <button
                      type="button"
                      onClick={() => ttFileInputRef.current?.click()}
                      className="w-full py-7 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-cyan-500 dark:hover:border-cyan-400 bg-white/60 dark:bg-slate-900/50 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
                        <Video className="w-6 h-6" />
                      </div>
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {isKa ? 'აირჩიეთ MP4 ვიდეო TikTok-ზე გასაზიარებლად' : 'Click to select an MP4 video file'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isKa
                          ? 'რეკომენდებულია ვერტიკალური 9:16 MP4 (H.264)'
                          : 'MP4 (H.264) recommended · Or use ✨ AI Promo Video Generator above'}
                      </div>
                    </button>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div
                        className={`sm:col-span-5 rounded-xl overflow-hidden ${
                          ttGeneratedMeta?.aspectRatio === '16:9'
                            ? 'aspect-video w-full mx-auto bg-black'
                            : 'aspect-[9/16] w-full max-w-[360px] mx-auto bg-black'
                        } flex items-center justify-center border border-slate-700`}
                      >
                        {ttVideoPreviewUrl ? (
                          <video
                            key={ttVideoPreviewUrl}
                            src={ttVideoPreviewUrl}
                            controls
                            playsInline
                            className={
                              ttGeneratedMeta?.aspectRatio === '16:9'
                                ? 'w-full h-full object-contain'
                                : 'aspect-[9/16] w-full max-w-[360px] mx-auto object-cover bg-black'
                            }
                          />
                        ) : (
                          <Play className="w-8 h-8 text-slate-500" />
                        )}
                      </div>
                      <div className="sm:col-span-7 space-y-2.5 min-w-0">
                        {ttGeneratedByStudio && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 text-[10px] font-extrabold">
                            <Sparkles className="w-3 h-3" />
                            <span>
                              AI Commercial {ttGeneratedMeta?.aspectRatio || '9:16'}
                              {ttGeneratedMeta?.hasVoiceover ? ' · Voiceover + Auto-Ducking' : ''}
                            </span>
                          </span>
                        )}
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {ttVideoFile.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Size: {(ttVideoFile.size / (1024 * 1024)).toFixed(2)} MB · {ttVideoFile.type || 'video/mp4'}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => ttFileInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {isKa ? 'ვიდეოს შეცვლა' : 'Replace Video'}
                          </button>
                          {ttVideoPreviewUrl && (
                            <a
                              href={ttVideoPreviewUrl}
                              download={ttVideoFile.name}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-cyan-300 border border-slate-700 text-xs font-bold hover:bg-slate-800"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{isKa ? 'ჩამოტვირთვა' : 'Download MP4'}</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setTtVideoFile(null);
                              setTtGeneratedByStudio(false);
                              if (ttFileInputRef.current) ttFileInputRef.current.value = '';
                            }}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                          >
                            {isKa ? 'წაშლა' : 'Remove'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isKa ? 'საჯარო HTTPS MP4 ვიდეოს ბმული' : 'Public HTTPS MP4 Video URL'}
                  </label>
                  <input
                    type="url"
                    value={ttVideoUrlInput}
                    onChange={(e) => setTtVideoUrlInput(e.target.value)}
                    placeholder="https://www.dbuystore.com/uploads/product-demo.mp4"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs focus:ring-2 focus:ring-cyan-500 focus:outline-hidden"
                  />
                  {ttProductVideos.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isKa ? 'პროდუქტის ვიდეოები:' : 'Product videos:'}
                      </span>
                      {ttProductVideos.map((vid, idx) => (
                        <button
                          key={`${vid.url}-${idx}`}
                          type="button"
                          onClick={() => setTtVideoUrlInput(vid.url)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                            ttVideoUrlInput === vid.url
                              ? 'bg-cyan-600 text-white border-cyan-500'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-cyan-500'
                          }`}
                        >
                          {vid.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {ttVideoUrlInput.trim().startsWith('https://') && (
                    <div className="aspect-[9/16] w-full max-w-[360px] mx-auto rounded-xl overflow-hidden bg-black flex items-center justify-center border border-slate-700">
                      <video
                        src={ttVideoUrlInput.trim()}
                        controls
                        playsInline
                        className="aspect-[9/16] w-full max-w-[360px] mx-auto object-cover bg-black"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* TikTok Publish Mode, Privacy, Interactions & Commercial Content Disclosure */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isKa ? 'გამოქვეყნების რეჟიმი (Publish Mode)' : 'TikTok Publish Mode'}
                  </label>
                  <select
                    value={ttPublishMode}
                    onChange={(e) => setTtPublishMode(e.target.value as TikTokPublishMode)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-cyan-500 focus:outline-hidden"
                  >
                    <option value="inbox">
                      Send to TikTok Drafts (Sandbox Compatible)
                    </option>
                    <option value="direct">
                      Direct Post (Production)
                    </option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {ttPublishMode === 'inbox'
                      ? isKa
                        ? 'იყენებს TikTok Inbox/Drafts API-ს (/v2/post/publish/inbox/video/init/). ვიდეო გაიგზავნება თქვენს TikTok Drafts-ში.'
                        : 'Uses TikTok Inbox/Drafts endpoint (/v2/post/publish/inbox/video/init/ with source_info only). Ideal for Sandbox testing and finalizing your post inside TikTok.'
                      : isKa
                        ? 'იყენებს Direct Post API-ს (/v2/post/publish/video/init/) — საჭიროებს დამტკიცებულ Production აპლიკაციას.'
                        : 'Uses Direct Post endpoint (/v2/post/publish/video/init/) for approved Production apps.'}
                  </p>
                </div>

                {ttPublishMode === 'direct' && (
                  <>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isKa ? 'ხილვადობა (Privacy Level)' : 'Who can watch this video'}
                        </label>
                        <select
                          value={ttPrivacyLevel}
                          onChange={(e) => {
                            const nextPrivacy = e.target.value as TikTokPrivacyLevel;
                            setTtPrivacyLevel(nextPrivacy);
                            if (nextPrivacy === 'SELF_ONLY') {
                              setTtBrandContent(false);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold focus:ring-2 focus:ring-cyan-500 focus:outline-hidden"
                        >
                          {(ttCreatorInfo?.privacyLevelOptions?.length
                            ? ttCreatorInfo.privacyLevelOptions
                            : (['SELF_ONLY', 'PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS'] as TikTokPrivacyLevel[])
                          ).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt === 'PUBLIC_TO_EVERYONE'
                                ? 'Public (Everyone — Audited Apps)'
                                : opt === 'MUTUAL_FOLLOW_FRIENDS'
                                ? 'Friends (Mutual Followers)'
                                : opt === 'FOLLOWER_OF_CREATOR'
                                ? 'Followers Only'
                                : 'Private (Only Me / Sandbox Default)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-300 sm:pt-4">
                        <label className={`inline-flex items-center gap-1.5 ${ttCreatorInfo?.commentDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            checked={!ttDisableComment && !ttCreatorInfo?.commentDisabled}
                            disabled={Boolean(ttCreatorInfo?.commentDisabled)}
                            onChange={(e) => setTtDisableComment(!e.target.checked)}
                            className="rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                          />
                          <span>{isKa ? 'კომენტარები' : 'Comments'}</span>
                        </label>
                        <label className={`inline-flex items-center gap-1.5 ${ttCreatorInfo?.duetDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            checked={!ttDisableDuet && !ttCreatorInfo?.duetDisabled}
                            disabled={Boolean(ttCreatorInfo?.duetDisabled)}
                            onChange={(e) => setTtDisableDuet(!e.target.checked)}
                            className="rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                          />
                          <span>{isKa ? 'დუეტი' : 'Duet'}</span>
                        </label>
                        <label className={`inline-flex items-center gap-1.5 ${ttCreatorInfo?.stitchDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            checked={!ttDisableStitch && !ttCreatorInfo?.stitchDisabled}
                            disabled={Boolean(ttCreatorInfo?.stitchDisabled)}
                            onChange={(e) => setTtDisableStitch(!e.target.checked)}
                            className="rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                          />
                          <span>Stitch</span>
                        </label>
                      </div>
                    </div>

                    {/* Commercial Content Disclosure Toggle */}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-700/80 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            {isKa ? 'კომერციული კონტენტის გამჟღავნება' : 'Commercial Content Disclosure'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isKa
                              ? 'ჩართეთ, თუ ვიდეო არეკლამებს თქვენს ბრენდს (DBuy Store) ან პარტნიორს.'
                              : 'Disclose video content that promotes yourself, DBuy Store, or a third party.'}
                          </div>
                        </div>
                        <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={ttDiscloseCommercial}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              setTtDiscloseCommercial(enabled);
                              if (enabled && !ttBrandOrganic && !ttBrandContent) {
                                setTtBrandOrganic(true);
                              }
                            }}
                            className="w-4 h-4 rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                          />
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            {isKa ? 'გამჟღავნება' : 'Disclose video content'}
                          </span>
                        </label>
                      </div>

                      {ttDiscloseCommercial && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ttBrandOrganic}
                              onChange={(e) => setTtBrandOrganic(e.target.checked)}
                              className="mt-0.5 rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                            />
                            <div className="text-[11px]">
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                Your Brand
                              </div>
                              <div className="text-slate-500 dark:text-slate-400">
                                Promoting DBuy Store / your own business
                              </div>
                            </div>
                          </label>

                          <label
                            className={`flex items-start gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 ${
                              ttPrivacyLevel === 'SELF_ONLY' ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                            }`}
                            title={
                              ttPrivacyLevel === 'SELF_ONLY'
                                ? 'Branded content visibility cannot be Private (Only Me)'
                                : undefined
                            }
                          >
                            <input
                              type="checkbox"
                              checked={ttBrandContent && ttPrivacyLevel !== 'SELF_ONLY'}
                              disabled={ttPrivacyLevel === 'SELF_ONLY'}
                              onChange={(e) => setTtBrandContent(e.target.checked)}
                              className="mt-0.5 rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                            />
                            <div className="text-[11px]">
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                Branded Content
                              </div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {ttPrivacyLevel === 'SELF_ONLY'
                                  ? 'Unavailable while Privacy is Only Me'
                                  : 'Paid partnership with a third party'}
                              </div>
                            </div>
                          </label>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Editable TikTok Video Caption */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isKa ? 'TikTok ვიდეოს აღწერა' : 'TikTok Video Caption'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={isKa ? 'TikTok ტონი' : 'TikTok caption vibe'}
                      value={ttVibe}
                      onChange={(e) => setTtVibe(e.target.value as CaptionVibe)}
                      className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-cyan-500 focus:outline-hidden"
                    >
                      {CAPTION_VIBE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {isKa ? opt.labelKa : opt.label}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none px-1">
                      <input
                        type="checkbox"
                        checked={ttIncludeDirectLink}
                        onChange={(e) => setTtIncludeDirectLink(e.target.checked)}
                        className="rounded border-slate-400 text-cyan-500 focus:ring-cyan-500"
                      />
                      <span>{isKa ? 'ბმული' : 'Direct link'}</span>
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {ttCaption.length}/2200
                    </span>
                    <button
                      type="button"
                      disabled={isGeneratingTtCopy}
                      onClick={regenerateTtCaption}
                      className="inline-flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-cyan-50 dark:hover:bg-cyan-950/40 disabled:opacity-50"
                    >
                      {isGeneratingTtCopy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>
                        {isGeneratingTtCopy
                          ? (isKa ? 'გენერირდება...' : 'Generating...')
                          : (isKa ? 'AI განახლება' : 'AI Caption')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyTtCaption}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {ttCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{ttCopied ? (isKa ? 'დაკოპირდა!' : 'Copied!') : (isKa ? 'კოპირება' : 'Copy')}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  ref={ttTextareaRef}
                  value={ttCaption}
                  maxLength={2200}
                  onChange={(e) => setTtCaption(e.target.value)}
                  className="w-full p-3 h-32 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm focus:ring-2 focus:ring-cyan-500 focus:outline-hidden resize-none"
                />
              </div>

              {/* Upload Progress & Status Feedback */}
              {ttProgress && isPublishingTt && (
                <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-200 font-semibold">
                    <span className="flex items-center gap-2 truncate">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400 shrink-0" />
                      <span className="truncate">{ttProgress.message}</span>
                    </span>
                    <span className="text-cyan-400 tabular-nums shrink-0">{ttProgress.progressPct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#25F4EE] to-[#FE2C55] transition-all duration-300"
                      style={{ width: `${Math.max(4, Math.min(100, ttProgress.progressPct))}%` }}
                    />
                  </div>
                  {ttProgress.detail && (
                    <div className="text-[11px] text-slate-400 truncate">{ttProgress.detail}</div>
                  )}
                </div>
              )}

              {ttStatusAlert && (!isPublishingTt || ttStatusAlert.type !== 'info') && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-3 ${
                    ttStatusAlert.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : ttStatusAlert.type === 'info'
                      ? 'bg-slate-900 text-slate-100 border-slate-700'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="shrink-0">
                      {ttStatusAlert.type === 'success' ? '✅' : ttStatusAlert.type === 'error' ? '⚠️' : '⏳'}
                    </span>
                    <div className="min-w-0">
                      {ttStatusAlert.type === 'error' ? (
                        <div className="space-y-0.5">
                          {ttStatusAlert.errorCode && (
                            <div className="text-[11px] font-mono font-bold tracking-tight opacity-95 break-all">
                              error.code: {ttStatusAlert.errorCode}
                            </div>
                          )}
                          <div className="break-words">
                            {ttStatusAlert.errorCode
                              ? `error.message: ${ttStatusAlert.errorMessage || ttStatusAlert.message}`
                              : ttStatusAlert.message}
                          </div>
                        </div>
                      ) : (
                        <div className="break-words">{ttStatusAlert.message}</div>
                      )}
                      {ttStatusAlert.publishId && (
                        <div className="text-[11px] font-normal opacity-80">
                          Publish ID: {ttStatusAlert.publishId}
                        </div>
                      )}
                    </div>
                  </div>
                  {ttStatusAlert.type === 'success' && (
                    <a
                      href="https://www.tiktok.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition shrink-0"
                    >
                      <span>{isKa ? 'TikTok-ის გახსნა' : 'Open TikTok'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Action Button */}
        <div className="p-5 border-t border-slate-100 dark:border-slate-800">
          {activePlatform === 'facebook' ? (
            <button
              disabled={
                isPublishing ||
                (postMode === 'gallery' && selectedImages.length === 0) ||
                (postMode === 'reel' && !fbReelFile && !fbReelVideoUrl.trim())
              }
              onClick={
                postMode === 'feed'
                  ? handlePublishToFacebook
                  : postMode === 'gallery'
                  ? publishGalleryToFacebook
                  : handlePublishReelToFacebook
              }
              style={{ backgroundColor: buttonColor }}
              className="w-full py-4 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPublishing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : postMode === 'reel' ? (
                <Video className="w-5 h-5" />
              ) : (
                <Megaphone className="w-5 h-5" />
              )}
              <span>{buttonText}</span>
            </button>
          ) : activePlatform === 'instagram' ? (
            <button
              type="button"
              disabled={isPublishingIg || igSelectedImages.length < 2 || igSelectedImages.length > 10}
              onClick={handlePublishToInstagram}
              className="w-full py-4 text-white font-bold rounded-2xl flex items-center justify-center gap-2.5 shadow-lg hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: igProgress?.stage === 'published'
                  ? '#10B981'
                  : 'linear-gradient(90deg, #f58529 0%, #dd2a7b 55%, #8134af 100%)',
              }}
            >
              {isPublishingIg ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{igProgress?.message || (isKa ? 'იტვირთება Instagram-ზე...' : 'Uploading media...')}</span>
                </>
              ) : igProgress?.stage === 'published' ? (
                <>
                  <Check className="w-5 h-5" />
                  <span>{isKa ? `წარმატებით გამოქვეყნდა ${igHandle}-ზე!` : `Published successfully to ${igHandle}!`}</span>
                </>
              ) : (
                <>
                  <InstagramOriginalLogo size="xs" showHoverEffect={false} />
                  <span>
                    {isKa
                      ? `გამოქვეყნება Instagram-ზე (${igSelectedImages.length} ფოტო)`
                      : `Publish to Instagram (${igSelectedImages.length} Carousel Slides)`}
                  </span>
                </>
              )}
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="px-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 text-center space-y-0.5">
                <div className="font-semibold text-slate-600 dark:text-slate-300">
                  By posting, you agree to TikTok&apos;s Music Usage Confirmation
                  {ttDiscloseCommercial && ttBrandContent && ttPrivacyLevel !== 'SELF_ONLY'
                    ? ' and Branded Content Policy'
                    : ''}.
                </div>
                <div>
                  Note: Processing takes a few moments after clicking Publish before your video appears on TikTok.
                </div>
              </div>
              <button
                type="button"
                disabled={
                  isPublishingTt ||
                  !ttConnection?.connected ||
                  (ttPublishMode === 'direct' && ttDiscloseCommercial && !ttBrandOrganic && !ttBrandContent) ||
                  (ttVideoSourceMode !== 'url' ? !ttVideoFile : !ttVideoUrlInput.trim())
                }
                onClick={handlePublishToTikTok}
                className="w-full py-4 text-white font-bold rounded-2xl flex items-center justify-center gap-2.5 shadow-lg hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  background:
                    ttProgress?.stage === 'published'
                      ? '#10B981'
                      : 'linear-gradient(90deg, #020611 0%, #0f172a 50%, #fe2c55 100%)',
                }}
              >
                {isPublishingTt ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>
                      {ttProgress?.message || (isKa ? 'იტვირთება TikTok-ზე...' : 'Uploading MP4 to TikTok...')}
                    </span>
                  </>
                ) : ttProgress?.stage === 'published' ? (
                  <>
                    <Check className="w-5 h-5" />
                    <span>
                      {ttPublishMode === 'inbox'
                        ? isKa
                          ? 'ვიდეო გაიგზავნა TikTok Drafts-ში!'
                          : 'Video Sent to TikTok Drafts!'
                        : isKa
                        ? 'ვიდეო გამოქვეყნდა TikTok-ზე!'
                        : 'Video Published to TikTok!'}
                    </span>
                  </>
                ) : (
                  <>
                    <TikTokOriginalLogo size="xs" showHoverEffect={false} />
                    <span>
                      {ttPublishMode === 'inbox'
                        ? isKa
                          ? 'TikTok Drafts-ში გაგზავნა (Sandbox)'
                          : 'Send MP4 to TikTok Drafts'
                        : isKa
                        ? 'ვიდეოს გამოქვეყნება TikTok-ზე'
                        : 'Publish MP4 Video to TikTok'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
