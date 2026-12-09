import React, { useState, useEffect, useRef } from 'react';
import { Product } from '../types';
import { useStore } from '../context/StoreContext';
import {
  Video,
  Sparkles,
  Play,
  Pause,
  Download,
  CloudUpload,
  RefreshCw,
  Check,
  AlertCircle,
  Copy,
  Clock,
  Film,
  Sliders,
  ChevronDown,
  Search,
  ExternalLink,
  Layers,
  Wand2,
} from 'lucide-react';
import {
  KlingTaskResult,
  KlingGenerateParams,
  KLING_MODEL_OPTIONS,
  KLING_NEGATIVE_PROMPT,
  KLING_PROMPT_PRESETS,
  generateDefaultKlingPrompt,
  initiateKlingVideo,
  pollKlingTaskUntilComplete,
  saveKlingVideoToR2,
  downloadKlingVideo,
  shouldFallbackToLocalCanvas,
} from '../utils/klingVideoApi';
import {
  DBUY_OUTRO_DURATION_SEC,
  isPlaceholderOrInvalidImageUrl,
} from '../utils/product3dStageRenderer';
import { wrapVideoClipWithDbuyIntroAndOutro } from '../utils/veoCommercialCompositor';
import {
  generateCommercialVoiceover,
  generateTikTokPromoVideo,
} from '../utils/tiktokVideoGenerator';
import {
  buildDirectorFallbackScenes,
  buildProductBoundInitialScript,
  getSpeakingRateForTone,
} from '../utils/videoPromptOptimizer';

interface KlingAiVideoStudioProps {
  initialProduct?: Product | null;
  onClose?: () => void;
  onVideoGenerated?: (result: {
    videoUrl: string;
    videoFile?: File;
    r2Url?: string;
    duration: number;
    prompt: string;
    title: string;
  }) => void;
  isKa?: boolean;
}

export const KlingAiVideoStudio: React.FC<KlingAiVideoStudioProps> = ({
  initialProduct,
  onClose,
  onVideoGenerated,
  isKa = false,
}) => {
  const { products, addToast } = useStore();

  // Selected Product State
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(() => {
    if (initialProduct) return initialProduct;
    if (products && products.length > 0) return products[0];
    return null;
  });

  const [productSearch, setProductSearch] = useState('');
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  // Video Generation Controls
  const [motionPrompt, setMotionPrompt] = useState<string>('');
  const [negativePrompt, setNegativePrompt] = useState<string>(KLING_NEGATIVE_PROMPT);
  const [duration, setDuration] = useState<'5' | '10'>('5');
  const [qualityMode, setQualityMode] = useState<'std' | 'pro'>('std');
  const [modelName, setModelName] = useState<string>('kling-4.0-flash');
  const [activePresetId, setActivePresetId] = useState<string>('studio_360');

  // Generation Task State
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentTaskId, setCurrentTaskId] = useState<string>('');
  const [taskStatus, setTaskStatus] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [fallbackProgressPct, setFallbackProgressPct] = useState<number>(0);
  const [renderSource, setRenderSource] = useState<'kling' | 'canvas-fallback'>('kling');
  const [fallbackNotice, setFallbackNotice] = useState<{
    klingError: string;
    statusCode?: number;
    requestUrl?: string;
    responseText?: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<{
    text: string;
    type?: 'auth' | 'credit' | 'safety' | 'validation' | 'not_found' | 'network' | 'general';
    statusCode?: number;
    requestUrl?: string;
    responseText?: string;
  } | null>(null);

  // Completed Video State
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string>('');
  const [generatedVideoFile, setGeneratedVideoFile] = useState<File | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(5);
  const [isSavingToR2, setIsSavingToR2] = useState(false);
  const [savedR2Url, setSavedR2Url] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Video player element
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Clean up wrapped blob URL on replacement/unmount
  useEffect(() => {
    return () => {
      if (generatedVideoUrl && generatedVideoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(generatedVideoUrl);
      }
    };
  }, [generatedVideoUrl]);

  // Filter products for dropdown
  const filteredProducts = (products || []).filter((p) => {
    if (!productSearch) return true;
    const term = productSearch.toLowerCase();
    return (
      p.title?.toLowerCase().includes(term) ||
      p.category?.toLowerCase().includes(term) ||
      p.id?.toLowerCase().includes(term)
    );
  });

  // Extract available images for selected product without fallback placeholders
  const availableImages: string[] = React.useMemo(() => {
    if (!selectedProduct) return [];
    const list: string[] = [];
    if (
      selectedProduct.image &&
      typeof selectedProduct.image === 'string' &&
      selectedProduct.image.trim() &&
      !isPlaceholderOrInvalidImageUrl(selectedProduct.image.trim())
    ) {
      list.push(selectedProduct.image.trim());
    }
    if (Array.isArray(selectedProduct.images)) {
      for (const img of selectedProduct.images) {
        if (typeof img === 'string') {
          const trimmed = img.trim();
          if (trimmed && !isPlaceholderOrInvalidImageUrl(trimmed) && !list.includes(trimmed)) {
            list.push(trimmed);
          }
        }
      }
    }
    return list;
  }, [selectedProduct]);

  // Sync initial product and default prompt
  useEffect(() => {
    if (initialProduct) {
      setSelectedProduct(initialProduct);
    }
  }, [initialProduct]);

  useEffect(() => {
    if (selectedProduct) {
      setSelectedImageIndex(0);
      const defaultP = generateDefaultKlingPrompt(selectedProduct);
      setMotionPrompt(defaultP);
      setActivePresetId('studio_360');
      setErrorMessage(null);
      setFallbackNotice(null);
    }
  }, [selectedProduct?.id]);

  const activeImageUrl = availableImages[selectedImageIndex] || availableImages[0] || '';

  // Handle Preset Selection
  const handleSelectPreset = (presetId: string) => {
    setActivePresetId(presetId);
    const preset = KLING_PROMPT_PRESETS.find((p) => p.id === presetId);
    if (preset && selectedProduct) {
      const promptText = preset.promptBuilder(selectedProduct.title, selectedProduct.category);
      setMotionPrompt(promptText);
    }
  };

  // Local 9:16 HTML5 Canvas Purple Podium 3D Product Card Fallback
  const runLocalPurplePodiumFallback = async (reasonInfo: {
    klingError: string;
    statusCode?: number;
    requestUrl?: string;
    responseText?: string;
  }) => {
    if (!selectedProduct || !activeImageUrl) return;

    setFallbackNotice(reasonInfo);
    setErrorMessage(null);
    setRenderSource('canvas-fallback');
    setTaskStatus('fallback');
    setFallbackProgressPct(8);

    const calmRate = getSpeakingRateForTone('calm_luxury');
    setStatusMessage(
      isKa
        ? 'Kling AI მიუწვდომელია — ავტომატურად ირთვება 9:16 იასამნისფერი 3D პოდიუმის სტუდია...'
        : `Kling AI unavailable — smoothly switching to local 9:16 Purple Podium 3D Studio (${calmRate.toFixed(2)}x calm voiceover + ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s www.dbuystore.com outro)...`
    );

    addToast(
      isKa
        ? 'Kling AI-ის ნაცვლად ჩაირთო ლოკალური 9:16 Purple Podium 3D რენდერი.'
        : 'Kling AI unavailable — automatically rendering with local 9:16 Purple Podium 3D Studio.',
      'warning'
    );

    const orderedImages = Array.from(
      new Set([activeImageUrl, ...availableImages].filter((u) => !isPlaceholderOrInvalidImageUrl(u)))
    );

    const calmScript = buildProductBoundInitialScript(selectedProduct);
    const calmScenes = buildDirectorFallbackScenes(selectedProduct, 'minimalist_studio', 'calm_luxury');

    let voiceoverAudioBase64: string | undefined;
    try {
      setFallbackProgressPct(12);
      setStatusMessage(
        isKa
          ? `მშვიდი ხმის (${calmRate.toFixed(2)}x) სინთეზი...`
          : `Synthesizing calm English voiceover (${calmRate.toFixed(2)}x pacing)...`
      );
      const ttsResult = await generateCommercialVoiceover({
        script: calmScript,
        voiceTone: 'calm_luxury',
        accent: 'us',
      });
      voiceoverAudioBase64 = ttsResult.audioBase64;
    } catch {
      // Gracefully continue with calm storyboard pacing + luxury_ambient studio music
      voiceoverAudioBase64 = undefined;
    }

    const fallbackResult = await generateTikTokPromoVideo(
      {
        product: selectedProduct,
        selectedImages: orderedImages,
        visualTheme: 'minimalist_studio',
        aspectRatio: '9:16',
        musicMood: 'luxury_ambient',
        includeWebLinkOverlay: true,
        scenes: calmScenes,
        voiceoverScript: calmScript,
        voiceoverAudioBase64,
        voiceTone: 'calm_luxury',
        isKa,
      },
      (prog) => {
        setFallbackProgressPct(prog.progressPct);
        setStatusMessage(prog.detail ? `${prog.message} — ${prog.detail}` : prog.message);
      }
    );

    const localBlobUrl = URL.createObjectURL(fallbackResult.file);
    setIsGenerating(false);
    setGeneratedVideoFile(fallbackResult.file);
    setGeneratedVideoUrl(localBlobUrl);
    setVideoDurationSec(fallbackResult.durationSec);
    setFallbackProgressPct(100);
    setStatusMessage(
      isKa
        ? `✨ 9:16 Purple Podium 3D ვიდეო (${DBUY_OUTRO_DURATION_SEC.toFixed(1)}წმ www.dbuystore.com აუტრო) მზადაა!`
        : `✨ 9:16 Purple Podium 3D Video (${fallbackResult.durationSec.toFixed(1)}s · ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s www.dbuystore.com Subscribe Outro) is ready!`
    );

    addToast(
      isKa
        ? '✨ 9:16 Purple Podium 3D ვიდეო წარმატებით შეიქმნა!'
        : `✨ 9:16 Purple Podium 3D Promo Video (${fallbackResult.durationSec.toFixed(1)}s) is ready!`,
      'success'
    );

    if (onVideoGenerated) {
      onVideoGenerated({
        videoUrl: localBlobUrl,
        videoFile: fallbackResult.file,
        duration: fallbackResult.durationSec,
        prompt: motionPrompt,
        title: selectedProduct.title,
      });
    }
  };

  // Trigger Video Generation
  const handleGenerateVideo = async () => {
    if (isGenerating) return;

    if (!selectedProduct) {
      setErrorMessage({
        text: isKa ? 'გთხოვთ აირჩიოთ პროდუქტი კატალოგიდან.' : 'Please select a product from the catalog.',
        type: 'validation',
      });
      return;
    }

    if (!activeImageUrl) {
      setErrorMessage({
        text: isKa
          ? 'ამ პროდუქტს არ აქვს ორიგინალი სურათი. გთხოვთ აირჩიოთ პროდუქტი რეალური სურათით.'
          : 'This product has no original image. Please select a product with a valid original photo.',
        type: 'validation',
      });
      return;
    }

    if (!motionPrompt.trim()) {
      setErrorMessage({
        text: isKa ? 'გთხოვთ შეიყვანოთ ვიდეოს მოძრაობის აღწერა.' : 'Please enter an English video motion prompt.',
        type: 'validation',
      });
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    setFallbackNotice(null);
    setFallbackProgressPct(0);
    setRenderSource('kling');
    setGeneratedVideoUrl('');
    setGeneratedVideoFile(null);
    setSavedR2Url('');
    setElapsedSeconds(0);
    setStatusMessage(isKa ? 'იგზავნება მოთხოვნა Kling AI API-ში...' : 'Submitting task to Kling AI Video API...');
    setTaskStatus('submitted');

    try {
      const params: KlingGenerateParams = {
        imageUrl: activeImageUrl,
        prompt: motionPrompt.trim(),
        negativePrompt: negativePrompt.trim() || KLING_NEGATIVE_PROMPT,
        duration,
        aspectRatio: '9:16',
        mode: qualityMode,
        modelName,
        productTitle: selectedProduct.title,
      };

      const initResult = await initiateKlingVideo(params);

      if (!initResult.success || !initResult.taskId) {
        const initErrText = initResult.error || 'Failed to initialize Kling AI video generation task.';
        if (shouldFallbackToLocalCanvas({
          errorType: initResult.errorType,
          statusCode: initResult.statusCode,
          error: initErrText,
        })) {
          await runLocalPurplePodiumFallback({
            klingError: initErrText,
            statusCode: initResult.statusCode,
            requestUrl: initResult.requestUrl,
            responseText: initResult.responseText,
          });
          return;
        }

        setIsGenerating(false);
        setErrorMessage({
          text: initErrText,
          type: (initResult.errorType as any) || 'general',
          statusCode: initResult.statusCode,
          requestUrl: initResult.requestUrl,
          responseText: initResult.responseText,
        });
        addToast(initErrText, 'error');
        return;
      }

      setCurrentTaskId(initResult.taskId);
      setStatusMessage(
        isKa
          ? 'დავალება მიღებულია. მიმდინარეობს 9:16 ვიდეოს რენდერი Kling AI-ზე...'
          : 'Task accepted. Kling AI is rendering 9:16 vertical video...'
      );
      setTaskStatus('processing');

      // Poll until complete
      const pollResult: KlingTaskResult = await pollKlingTaskUntilComplete(
        initResult.taskId,
        modelName,
        (currentStatus, elapsed) => {
          setElapsedSeconds(elapsed);
          setTaskStatus(currentStatus.status);
          if (currentStatus.status === 'processing') {
            setStatusMessage(
              isKa
                ? `Kling AI ამუშავებს კადრებს... (${elapsed}წმ)`
                : `Kling AI neural video engine synthesizing frames... (${elapsed}s elapsed)`
            );
          }
        },
        3000,
        240000 // 4 minute timeout
      );

      if (!pollResult.success || pollResult.status !== 'succeed' || !pollResult.videoUrl) {
        const pollErrText = pollResult.error || 'Video rendering failed on Kling AI servers.';
        if (shouldFallbackToLocalCanvas({
          errorType: pollResult.errorType,
          statusCode: pollResult.statusCode,
          error: pollErrText,
        })) {
          await runLocalPurplePodiumFallback({
            klingError: pollErrText,
            statusCode: pollResult.statusCode,
            requestUrl: pollResult.requestUrl,
            responseText: pollResult.responseText,
          });
          return;
        }

        setIsGenerating(false);
        setErrorMessage({
          text: pollErrText,
          type: (pollResult.errorType as any) || 'general',
          statusCode: pollResult.statusCode,
          requestUrl: pollResult.requestUrl,
          responseText: pollResult.responseText,
        });
        addToast(pollErrText, 'error');
        return;
      }

      // Wrap generated 9:16 Kling AI clip with cohesive 3.0s DBUY STORE purple studio outro
      setStatusMessage(
        isKa
          ? `ემატება ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}წმ www.dbuystore.com სოც. აუტრო...`
          : `Adding ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s www.dbuystore.com Brand & Subscribe Outro...`
      );

      let wrapped;
      try {
        wrapped = await wrapVideoClipWithDbuyIntroAndOutro(
          {
            clipUrlOrBlob: pollResult.videoUrl,
            product: selectedProduct,
            aspectRatio: '9:16',
            musicMood: 'luxury_ambient',
            includeWebLinkOverlay: true,
          },
          (_pct, msg) => {
            setStatusMessage(msg);
          }
        );
      } catch (wrapErr: any) {
        await runLocalPurplePodiumFallback({
          klingError: wrapErr?.message || 'Failed to download or composite Kling AI clip.',
          requestUrl: pollResult.videoUrl,
        });
        return;
      }

      const wrappedBlobUrl = URL.createObjectURL(wrapped.file);
      setIsGenerating(false);
      setRenderSource('kling');
      setGeneratedVideoFile(wrapped.file);
      setGeneratedVideoUrl(wrappedBlobUrl);
      setVideoDurationSec(wrapped.durationSec);
      setStatusMessage(isKa ? 'ბრენდირებული 9:16 ვიდეო მზადაა!' : 'Branded 9:16 video successfully generated!');
      addToast(
        isKa
          ? `✨ Kling AI 9:16 სარეკლამო ვიდეო (${DBUY_OUTRO_DURATION_SEC.toFixed(1)}წმ აუტრო) მზადაა!`
          : `✨ Kling AI 9:16 Promo Video with ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s www.dbuystore.com Outro is ready!`,
        'success'
      );

      if (onVideoGenerated) {
        onVideoGenerated({
          videoUrl: wrappedBlobUrl,
          videoFile: wrapped.file,
          duration: wrapped.durationSec,
          prompt: motionPrompt,
          title: selectedProduct.title,
        });
      }
    } catch (err: any) {
      const errText = err?.message || 'Unexpected error during video generation process.';
      if (shouldFallbackToLocalCanvas({ errorType: 'network', error: errText })) {
        try {
          await runLocalPurplePodiumFallback({ klingError: errText });
          return;
        } catch (fallbackErr: any) {
          const fbMsg = fallbackErr?.message || errText;
          setIsGenerating(false);
          setErrorMessage({ text: fbMsg, type: 'general' });
          addToast(fbMsg, 'error');
          return;
        }
      }
      setIsGenerating(false);
      setErrorMessage({
        text: errText,
        type: 'general',
      });
      addToast(errText, 'error');
    }
  };

  // Save generated video to Cloudflare R2 (/promo-videos/ prefix)
  const handleSaveToR2 = async () => {
    if (!generatedVideoUrl || isSavingToR2) return;
    setIsSavingToR2(true);

    try {
      const res = await saveKlingVideoToR2(
        generatedVideoUrl,
        selectedProduct?.title || 'kling-promo-short',
        generatedVideoFile
      );

      setIsSavingToR2(false);

      if (!res.success || !res.url) {
        addToast(res.error || 'Failed to save video to Cloudflare R2', 'error');
        return;
      }

      setSavedR2Url(res.url);
      addToast(
        isKa
          ? 'Cloudflare R2-ში შენახულია (/promo-videos/)!'
          : 'Saved to Cloudflare R2 under /promo-videos/ successfully!',
        'success'
      );

      if (onVideoGenerated && selectedProduct) {
        onVideoGenerated({
          videoUrl: generatedVideoUrl,
          videoFile: generatedVideoFile || undefined,
          r2Url: res.url,
          duration: videoDurationSec,
          prompt: motionPrompt,
          title: selectedProduct.title,
        });
      }
    } catch (err: any) {
      setIsSavingToR2(false);
      addToast(err?.message || 'Error saving video to Cloudflare R2', 'error');
    }
  };

  // Copy R2 URL
  const handleCopyR2Url = () => {
    if (!savedR2Url) return;
    navigator.clipboard.writeText(savedR2Url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
    addToast(isKa ? 'R2 URL დაკოპირდა!' : 'Cloudflare R2 URL copied to clipboard!', 'info');
  };

  // Toggle Video Playback
  const handleTogglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className="flex flex-col h-full max-h-[85vh] overflow-y-auto p-4 md:p-6 space-y-6 text-slate-900 dark:text-slate-100">
      {/* Header Info Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-pink-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <span>{isKa ? 'Kling AI ვიდეო გენერატორი' : 'Kling AI Video Generator'}</span>
              <span className="text-[10px] font-semibold tracking-wide uppercase px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                9:16 Vertical Short
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isKa
                ? 'შექმენით 9:16 ვერტიკალური სარეკლამო ვიდეო პირდაპირ პროდუქტის ორიგინალი ფოტოდან'
                : 'Create high-fidelity 9:16 promotional vertical videos directly from genuine product photos'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
          <span>Target: Cloudflare Pages + R2</span>
          <span>·</span>
          <span>API: Kling International</span>
        </div>
      </div>

      {/* Main Two-Column Workflow */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Product Selection & Controls */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Product Selector */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-purple-600" />
                <span>{isKa ? '1. აირჩიეთ პროდუქტი კატალოგიდან' : '1. Select Product from Catalog'}</span>
              </label>
              {selectedProduct && (
                <span className="text-xs text-slate-500 font-mono">
                  ID: {selectedProduct.id}
                </span>
              )}
            </div>

            {/* Dropdown Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsProductDropdownOpen(!isProductDropdownOpen)}
                className="w-full flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-750 transition-colors text-left"
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  {selectedProduct && activeImageUrl ? (
                    <img
                      src={activeImageUrl}
                      alt={selectedProduct.title}
                      className="w-10 h-10 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0 text-slate-400">
                      <Film className="w-5 h-5" />
                    </div>
                  )}
                  <div className="truncate">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {selectedProduct ? selectedProduct.title : (isKa ? 'აირჩიეთ პროდუქტი...' : 'Select a product...')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {selectedProduct ? `${selectedProduct.category || 'Product'} · $${selectedProduct.price}` : ''}
                    </p>
                  </div>
                </div>
                <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${isProductDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Dropdown List */}
              {isProductDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-2 z-30 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl space-y-2 max-h-60 overflow-y-auto">
                  <div className="px-2 pt-1 pb-2">
                    <input
                      type="text"
                      placeholder={isKa ? 'ძიება პროდუქტის სახელით...' : 'Search products by title or category...'}
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-hidden focus:ring-1 focus:ring-purple-500"
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1">
                    {filteredProducts.map((p) => {
                      const img = p.image || (Array.isArray(p.images) ? p.images[0] : '');
                      const isSel = selectedProduct?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedProduct(p);
                            setIsProductDropdownOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 p-2 rounded-lg text-left transition-colors ${
                            isSel
                              ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {img ? (
                            <img
                              src={img}
                              alt={p.title}
                              className="w-8 h-8 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-md bg-slate-200 dark:bg-slate-700 shrink-0" />
                          )}
                          <div className="truncate flex-1">
                            <p className="text-xs font-semibold truncate">{p.title}</p>
                            <p className="text-[10px] text-slate-500 truncate">${p.price} · {p.category}</p>
                          </div>
                          {isSel && <Check className="w-4 h-4 text-purple-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Product Image Gallery Selector */}
            {availableImages.length > 1 && (
              <div className="pt-2">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5 block">
                  {isKa ? 'აირჩიეთ წყარო სურათი ვიდეოსთვის:' : 'Select source frame from gallery:'}
                </label>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {availableImages.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedImageIndex(idx)}
                      className={`relative w-14 h-14 rounded-lg overflow-hidden border-2 transition-all shrink-0 ${
                        selectedImageIndex === idx
                          ? 'border-purple-600 ring-2 ring-purple-500/30'
                          : 'border-slate-200 dark:border-slate-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={img} alt={`Frame ${idx + 1}`} className="w-full h-full object-cover" />
                      {selectedImageIndex === idx && (
                        <div className="absolute inset-0 bg-purple-600/20 flex items-center justify-center">
                          <Check className="w-4 h-4 text-white drop-shadow-sm" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2. Motion Prompt & Creative Presets */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-purple-600" />
                <span>{isKa ? '2. ვიდეო მოძრაობის სცენარი (Motion Prompt)' : '2. Video Motion Prompt (English)'}</span>
              </label>
              <button
                type="button"
                onClick={() => selectedProduct && handleSelectPreset(activePresetId)}
                className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
                title="Reset to default preset prompt"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isKa ? 'აღდგენა' : 'Reset'}</span>
              </button>
            </div>

            {/* Presets Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {KLING_PROMPT_PRESETS.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      isActive
                        ? 'border-purple-600 bg-purple-50/70 dark:bg-purple-950/40 text-purple-950 dark:text-purple-200 ring-1 ring-purple-600/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <p className="text-xs font-bold flex items-center justify-between">
                      <span>{isKa ? preset.nameKa : preset.name}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Prompt Textarea */}
            <div>
              <textarea
                value={motionPrompt}
                onChange={(e) => setMotionPrompt(e.target.value)}
                rows={3}
                placeholder={isKa ? 'შეიყვანეთ ინგლისური მოძრაობის აღწერა...' : 'Describe camera movement, lighting, reflections, and dynamics...'}
                className="w-full p-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-hidden focus:ring-2 focus:ring-purple-500 font-sans"
              />
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                {isKa
                  ? 'Kling AI საუკეთესო შედეგს იძლევა კინემატოგრაფიული კამერის მოძრაობის (orbit, zoom, levitation) დეტალური აღწერით.'
                  : 'Kling AI performs best with cinematic camera verbs (smooth 360 orbit, slow macro zoom, floating tilt) and lighting directives.'}
              </p>
            </div>
          </div>

          {/* 3. Duration & Generation Parameters */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-purple-600" />
                <span>{isKa ? '3. ხანგრძლივობა & პარამეტრები' : '3. Duration & Output Settings'}</span>
              </label>
              <span className="text-[11px] font-mono font-medium text-slate-500">
                Aspect: 9:16 Vertical
              </span>
            </div>

            <div className="space-y-3">
              {/* Model / Version Selection */}
              <div>
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 block">
                  {isKa ? 'Kling API მოდელი & ვერსია:' : 'Kling AI Model & Engine Version:'}
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {KLING_MODEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModelName(opt.id)}
                      className={`py-1.5 text-[11px] font-bold rounded-lg transition-colors ${
                        modelName === opt.id
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                      title={`${opt.title} · ${opt.endpointHint}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
              {/* Duration Toggle: 5s vs 10s */}
              <div>
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 block">
                  {isKa ? 'ვიდეოს ხანგრძლივობა:' : 'Clip Duration:'}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setDuration('5')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      duration === '5'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    5 Seconds
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuration('10')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      duration === '10'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    10 Seconds
                  </button>
                </div>
              </div>

              {/* Quality Mode: std vs pro */}
              <div>
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1 block">
                  {isKa ? 'ხარისხის რეჟიმი:' : 'Quality Mode:'}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setQualityMode('std')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      qualityMode === 'std'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Standard (std)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQualityMode('pro')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      qualityMode === 'pro'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Pro Cinematic
                  </button>
                </div>
              </div>
            </div></div>

            {/* Local Canvas Fallback Notice (with Kling Diagnostic Details) */}
            {fallbackNotice && (
              <div className="p-3.5 rounded-xl text-xs flex items-start gap-2.5 bg-purple-50 dark:bg-purple-950/40 text-purple-950 dark:text-purple-100 border border-purple-200 dark:border-purple-800">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-purple-600 dark:text-purple-300" />
                <div className="flex-1 space-y-1 min-w-0">
                  <p className="font-semibold">
                    {isKa
                      ? 'ავტომატური გადართვა: ლოკალური 9:16 Purple Podium 3D სტუდია'
                      : 'Auto-Fallback Active: Local 9:16 Purple Podium 3D Studio'}
                  </p>
                  <p className="text-[11px] opacity-90 leading-relaxed">
                    {isKa
                      ? `Kling AI-მ დააბრუნა შეცდომა, ამიტომ ვიდეო შეიქმნა 3D პროდუქტის ბარათებით, მშვიდი ხმით (${getSpeakingRateForTone('calm_luxury').toFixed(2)}x) და ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}წმ www.dbuystore.com აუტროთი.`
                      : `Kling AI could not complete remotely, so your 9:16 video rendered locally with 3D product cards on the Purple Spotlight podium, calm ${getSpeakingRateForTone('calm_luxury').toFixed(2)}x voiceover pacing, and the ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s www.dbuystore.com Subscribe outro.`}
                  </p>
                  <div className="mt-1.5 p-2 rounded-lg bg-black/5 dark:bg-black/30 font-mono text-[10px] break-all space-y-0.5">
                    <div>{fallbackNotice.klingError}</div>
                    {typeof fallbackNotice.statusCode === 'number' && (
                      <div>Status: {fallbackNotice.statusCode}{fallbackNotice.requestUrl ? ` · URL: ${fallbackNotice.requestUrl}` : ''}</div>
                    )}
                    {fallbackNotice.responseText && (
                      <div className="opacity-80 line-clamp-2">Response: {fallbackNotice.responseText}</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Error Message Alert */}
            {errorMessage && (
              <div
                className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 ${
                  errorMessage.type === 'auth'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800'
                    : errorMessage.type === 'credit'
                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200 border border-red-200 dark:border-red-800'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold">
                    {errorMessage.type === 'auth'
                      ? 'Kling AI Authentication Notice'
                      : errorMessage.type === 'credit'
                        ? 'Kling AI Credit Balance Notice'
                        : 'Video Generation Error'}
                  </p>
                  <p className="mt-0.5 leading-relaxed break-words">{errorMessage.text}</p>
                  {errorMessage.requestUrl && (
                    <p className="mt-1 font-mono text-[10px] opacity-85 break-all">
                      Endpoint: {errorMessage.requestUrl}
                      {typeof errorMessage.statusCode === 'number' ? ` (HTTP ${errorMessage.statusCode})` : ''}
                    </p>
                  )}
                  {errorMessage.responseText && (
                    <p className="mt-0.5 font-mono text-[10px] opacity-80 break-all">
                      Response: {errorMessage.responseText}
                    </p>
                  )}
                  {errorMessage.type === 'auth' && (
                    <p className="mt-1.5 text-[11px] opacity-85">
                      Configure your <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono">KLING_API_KEY</code> variable in Cloudflare Pages dashboard under Settings &gt; Environment variables.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Generate Action Button */}
            <button
              type="button"
              onClick={handleGenerateVideo}
              disabled={isGenerating || !selectedProduct || !activeImageUrl}
              className={`w-full py-3.5 px-4 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer ${
                isGenerating || !selectedProduct || !activeImageUrl
                  ? 'bg-slate-400 dark:bg-slate-700 cursor-not-allowed opacity-75'
                  : 'bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:opacity-95 active:scale-[0.99]'
              }`}
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>
                    {isKa ? `გენერირდება... (${elapsedSeconds}წმ)` : `Generating with Kling AI... (${elapsedSeconds}s)`}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>
                    {isKa ? 'ვიდეოს გენერირება Kling AI-ით' : 'Generate 9:16 Video with Kling AI'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Live Progress & 9:16 Video Player Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col items-center">
            <div className="w-full flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-purple-600" />
                <span>{isKa ? '9:16 ვიდეო გადახედვა' : '9:16 Video Preview'}</span>
              </span>
              <span className="text-xs text-slate-500 font-mono">
                {generatedVideoUrl ? `${videoDurationSec}s MP4` : 'Ready'}
              </span>
            </div>

            {/* 9:16 Vertical Container */}
            <div className="relative aspect-[9/16] w-full max-w-[360px] mx-auto rounded-2xl overflow-hidden bg-black border border-slate-800 shadow-lg flex items-center justify-center">
              {generatedVideoUrl ? (
                <>
                  <video
                    ref={videoRef}
                    src={generatedVideoUrl}
                    playsInline
                    loop
                    controls
                    autoPlay
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    className="aspect-[9/16] w-full max-w-[360px] mx-auto object-cover bg-black"
                  />
                  {/* Subtle watermarking indicator */}
                  <div className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-xs text-[10px] font-mono text-white/90">
                    {renderSource === 'canvas-fallback' ? 'Purple Podium 3D · 9:16' : 'Kling AI · 9:16'}
                  </div>
                </>
              ) : isGenerating ? (
                <div className="flex flex-col items-center justify-center text-center p-6 space-y-4 text-white">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-full border-4 border-purple-500/30 border-t-purple-500 animate-spin" />
                    <Sparkles className="w-6 h-6 text-amber-300 absolute inset-0 m-auto animate-pulse" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold">
                      {renderSource === 'canvas-fallback'
                        ? isKa
                          ? '9:16 Purple Podium 3D რენდერი'
                          : 'Purple Podium 3D Rendering'
                        : isKa
                          ? 'Kling AI რენდერი'
                          : 'Kling AI Rendering'}
                    </p>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {renderSource === 'canvas-fallback'
                        ? `${fallbackProgressPct}% · 1080×1920 30fps`
                        : `${elapsedSeconds}s elapsed · ~45-90s`}
                    </p>
                  </div>
                  <div className="text-[11px] text-purple-300/90 max-w-[240px] leading-relaxed">
                    {statusMessage}
                  </div>
                </div>
              ) : activeImageUrl ? (
                <div className="relative w-full h-full">
                  <img
                    src={activeImageUrl}
                    alt="Source"
                    className="w-full h-full object-cover opacity-60"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent flex flex-col justify-end p-4 text-white">
                    <span className="text-[10px] uppercase tracking-wider text-purple-300 font-bold mb-1">
                      {isKa ? 'საწყისი კადრი' : 'Source Photo'}
                    </span>
                    <p className="text-xs font-semibold line-clamp-2">
                      {selectedProduct?.title || 'Selected Product'}
                    </p>
                    <p className="text-[11px] text-slate-300 mt-2">
                      {isKa
                        ? 'დააჭირეთ „ვიდეოს გენერირება“-ს 9:16 კლიპის მისაღებად.'
                        : 'Click "Generate Video with Kling AI" to render motion.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="text-center p-6 text-slate-500 space-y-2">
                  <Video className="w-8 h-8 mx-auto opacity-40" />
                  <p className="text-xs">
                    {isKa ? 'აირჩიეთ პროდუქტი ვიდეოს გენერირებისთვის' : 'Select a product with a genuine photo'}
                  </p>
                </div>
              )}
            </div>

            {/* Generated Video Action Bar */}
            {generatedVideoUrl && (
              <div className="w-full max-w-[280px] mt-4 space-y-2">
                {/* Download Button */}
                <button
                  type="button"
                  onClick={() =>
                    downloadKlingVideo(
                      generatedVideoUrl,
                      `${renderSource === 'canvas-fallback' ? 'dbuy-purple-podium' : 'dbuy-kling'}-${selectedProduct?.id || 'promo'}-9x16.mp4`
                    )
                  }
                  className="w-full py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5 text-purple-600" />
                  <span>{isKa ? 'ჩამოტვირთვა (MP4)' : 'Download Video (MP4)'}</span>
                </button>

                {/* Save to R2 Button */}
                <button
                  type="button"
                  onClick={handleSaveToR2}
                  disabled={isSavingToR2 || Boolean(savedR2Url)}
                  className={`w-full py-2.5 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs ${
                    savedR2Url
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 cursor-default'
                      : isSavingToR2
                        ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800 cursor-wait'
                        : 'bg-purple-600 hover:bg-purple-700 text-white'
                  }`}
                >
                  {isSavingToR2 ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>{isKa ? 'ინახება Cloudflare R2-ში...' : 'Saving to Cloudflare R2...'}</span>
                    </>
                  ) : savedR2Url ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{isKa ? 'შენახულია Cloudflare R2-ში' : 'Saved to Cloudflare R2'}</span>
                    </>
                  ) : (
                    <>
                      <CloudUpload className="w-3.5 h-3.5" />
                      <span>{isKa ? 'შენახვა R2-ში (/promo-videos/)' : 'Save to Cloudflare R2 (/promo-videos/)'}</span>
                    </>
                  )}
                </button>

                {/* Saved R2 Link Box */}
                {savedR2Url && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-left space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>R2 Storage Path: /promo-videos/</span>
                      <button
                        type="button"
                        onClick={handleCopyR2Url}
                        className="text-purple-600 hover:underline flex items-center gap-0.5"
                      >
                        {copiedUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedUrl ? 'Copied!' : 'Copy URL'}</span>
                      </button>
                    </div>
                    <p className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate">
                      {savedR2Url}
                    </p>
                    <p className="text-[9px] text-slate-400">
                      Zero product records modified · Stored permanently in R2.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
