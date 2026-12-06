import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DBUY_PROMO_DURATION_SEC,
  DBUY_PROMO_HEIGHT,
  DBUY_PROMO_SCENES,
  DBUY_PROMO_WIDTH,
  DBUY_REF_ENDCARD_IMAGE_URL,
  DBUY_REF_PRODUCT_IMAGE_URL,
  DbuyPromoAssets,
  DbuyPromoExportProgress,
  DbuyPromoExportResult,
  exportDbuyReferencePromoMp4,
  loadDbuyPromoAssets,
  renderDbuyPromoFrame,
} from '../utils/dbuyReferencePromoRenderer';
import { renderCommercialAudioMix } from '../utils/tiktokVideoGenerator';

const DIRECTOR_PROMPT_TEXT = `Vertical 9:16 short-form promo video (20 seconds, 1080x1920) for DBuy Store (DBUYStore.com) anchored on the two reference images:
- Start immediately at 00:00 with a bright, well-lit, high-contrast royal-blue studio reveal of the sleek metallic wireless earbuds charging case (never start dark, dimmed, or on the end card).
- 00:00-00:05 (Bright Hook & Product Reveal): Smooth push-in, cyan rim sweep, clean top hook caption ("SLEEK SOUND. BUILT FOR YOU.").
- 00:05-00:12 (Key Value & Feature Highlights): Three fast, bright visual cuts (metallic alloy & cyan LED, USB-C fast power & one-tap sync, illuminated pedestal stance) with bright studio rim lighting and zero dark fades.
- 00:12-00:16 (Offer & Store Transition): Smooth bright-blue palette transition highlighting "Only $24" and "Shop Now at DBUYStore.com".
- 00:16-00:20 (Final Official End Card): Hold cleanly on the official DBuy end card showing the blue shopping bag checkmark icon, "DBuy", "Tech for a Better You", "Only $24", "Shop Now at DBUYStore.com", and "SHOP NOW · OFFICIAL STORE" with subtle ambient glow and zero fake play or volume icons.`;

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.min(DBUY_PROMO_DURATION_SEC, sec));
  const whole = Math.floor(clamped);
  const tenths = Math.floor((clamped - whole) * 10);
  return `00:${String(whole).padStart(2, '0')}.${tenths}`;
}

export const PromoVideoStudioPage: React.FC = () => {
  const { setCurrentPage, addToast } = useStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<DbuyPromoAssets | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);
  const currentTimeRef = useRef<number>(0);

  // Web Audio preview state synced to playhead
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioGainRef = useRef<GainNode | null>(null);

  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<DbuyPromoExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<DbuyPromoExportResult | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const drawAtTime = useCallback((tSec: number) => {
    const canvas = canvasRef.current;
    const assets = assetsRef.current;
    if (!canvas || !assets) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    renderDbuyPromoFrame(ctx, assets, tSec, DBUY_PROMO_WIDTH, DBUY_PROMO_HEIGHT);
  }, []);

  const stopAudioPreview = useCallback(() => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
      audioSourceRef.current.disconnect();
      audioSourceRef.current = null;
    }
  }, []);

  const ensureAudioBuffer = useCallback(async (): Promise<AudioBuffer | null> => {
    if (audioBufferRef.current) return audioBufferRef.current;
    try {
      const { audioBuffer } = await renderCommercialAudioMix({
        musicMood: 'upbeat_tech',
        requestedDurationSec: DBUY_PROMO_DURATION_SEC,
        exactDurationSec: DBUY_PROMO_DURATION_SEC,
        voiceStartOffsetSec: 0,
      });
      audioBufferRef.current = audioBuffer;
      return audioBuffer;
    } catch {
      return null;
    }
  }, []);

  const startAudioPreviewFrom = useCallback(
    async (offsetSec: number) => {
      stopAudioPreview();
      if (isMuted) return;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      const buf = await ensureAudioBuffer();
      if (!buf) return;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }

      const gain = audioCtxRef.current.createGain();
      gain.gain.value = isMuted ? 0 : 0.85;
      gain.connect(audioCtxRef.current.destination);
      audioGainRef.current = gain;

      const src = audioCtxRef.current.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      const safeOffset = Math.max(0, Math.min(buf.duration - 0.05, offsetSec));
      src.start(0, safeOffset);
      audioSourceRef.current = src;
    },
    [ensureAudioBuffer, isMuted, stopAudioPreview]
  );

  // Load both reference images and immediately paint bright Frame 0 (00:00)
  useEffect(() => {
    let cancelled = false;
    loadDbuyPromoAssets()
      .then((assets) => {
        if (cancelled) return;
        assetsRef.current = assets;
        setAssetsLoaded(true);
        currentTimeRef.current = 0;
        setCurrentTime(0);
        drawAtTime(0);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err?.message || 'Unable to load reference visual anchors.');
      });

    return () => {
      cancelled = true;
      stopAudioPreview();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [drawAtTime, stopAudioPreview]);

  // Revoke exported blob URL on replace/unmount
  useEffect(() => {
    return () => {
      if (exportResult?.blobUrl) {
        URL.revokeObjectURL(exportResult.blobUrl);
      }
    };
  }, [exportResult]);

  // Sync mute state on live gain node
  useEffect(() => {
    if (audioGainRef.current) {
      audioGainRef.current.gain.value = isMuted ? 0 : 0.85;
    }
    if (isPlaying && !isMuted && !audioSourceRef.current) {
      void startAudioPreviewFrom(currentTimeRef.current);
    } else if (isMuted) {
      stopAudioPreview();
    }
  }, [isMuted, isPlaying, startAudioPreviewFrom, stopAudioPreview]);

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying || !assetsLoaded) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTsRef.current = null;
      return;
    }

    const step = (ts: number) => {
      if (lastFrameTsRef.current === null) {
        lastFrameTsRef.current = ts;
      }
      const deltaSec = Math.min(0.1, (ts - lastFrameTsRef.current) / 1000);
      lastFrameTsRef.current = ts;

      const nextTime = currentTimeRef.current + deltaSec;
      if (nextTime >= DBUY_PROMO_DURATION_SEC) {
        currentTimeRef.current = DBUY_PROMO_DURATION_SEC;
        setCurrentTime(DBUY_PROMO_DURATION_SEC);
        drawAtTime(DBUY_PROMO_DURATION_SEC);
        setIsPlaying(false);
        stopAudioPreview();
        return;
      }

      currentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      drawAtTime(nextTime);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTsRef.current = null;
    };
  }, [assetsLoaded, drawAtTime, isPlaying, stopAudioPreview]);

  const handleTogglePlay = async () => {
    if (!assetsLoaded) return;
    if (isPlaying) {
      setIsPlaying(false);
      stopAudioPreview();
      return;
    }

    const startFrom =
      currentTimeRef.current >= DBUY_PROMO_DURATION_SEC - 0.05 ? 0 : currentTimeRef.current;
    currentTimeRef.current = startFrom;
    setCurrentTime(startFrom);
    drawAtTime(startFrom);
    setIsPlaying(true);
    if (!isMuted) {
      await startAudioPreviewFrom(startFrom);
    }
  };

  const handleRestart = async () => {
    if (!assetsLoaded) return;
    currentTimeRef.current = 0;
    setCurrentTime(0);
    drawAtTime(0);
    setIsPlaying(true);
    if (!isMuted) {
      await startAudioPreviewFrom(0);
    }
  };

  const handleSeek = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(DBUY_PROMO_DURATION_SEC, nextSec));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    drawAtTime(clamped);
    if (isPlaying && !isMuted) {
      void startAudioPreviewFrom(clamped);
    }
  };

  const handleExportMp4 = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportProgress({
      stage: 'loading',
      progressPct: 5,
      message: 'Preparing 1080×1920 export...',
    });

    try {
      const result = await exportDbuyReferencePromoMp4((prog) => {
        setExportProgress(prog);
      });
      setExportResult((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return result;
      });
      addToast('9:16 Promo Video exported and ready to download.', 'success');

      // Automatically trigger file download
      const link = document.createElement('a');
      link.href = result.blobUrl;
      link.download = result.file.name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      addToast(err?.message || 'Failed to export 9:16 MP4 video.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(DIRECTOR_PROMPT_TEXT);
      setCopiedPrompt(true);
      addToast('Scene-by-scene promo prompt copied.', 'success');
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      addToast('Could not copy prompt automatically.', 'warning');
    }
  };

  const activeScene =
    DBUY_PROMO_SCENES.find((s) => currentTime >= s.startSec && currentTime < s.endSec) ||
    DBUY_PROMO_SCENES[DBUY_PROMO_SCENES.length - 1];

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-8 sm:py-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Clean Editorial Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setCurrentPage('home')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to DBUYStore.com</span>
            </button>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
              DBuy Store 9:16 Vertical Promo Video
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              <span>9:16 Vertical (1080×1920)</span>
              <span aria-hidden="true">·</span>
              <span>20.0 Seconds</span>
              <span aria-hidden="true">·</span>
              <span>Bright Blue Studio Anchor</span>
              <span aria-hidden="true">·</span>
              <span>Only $24 Offer &amp; Official End Card</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedPrompt ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              <span>{copiedPrompt ? 'Copied Prompt' : 'Copy Video Prompt'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportMp4}
              disabled={!assetsLoaded || isExporting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-colors shadow-sm cursor-pointer whitespace-nowrap"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Exporting {exportProgress?.progressPct ?? 0}%</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Export 1080×1920 MP4</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main 2-Column Studio Stage & Scene Timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: Clean 9:16 Stage Canvas & External Playback Controls */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[360px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
              {/* Crisp 9:16 Video Frame — ZERO fake play or volume icons inside the frame */}
              <div className="relative w-full aspect-[9/16] rounded-xl overflow-hidden bg-[#073B9E]">
                <canvas
                  ref={canvasRef}
                  width={DBUY_PROMO_WIDTH}
                  height={DBUY_PROMO_HEIGHT}
                  className="w-full h-full object-cover block"
                />
                {!assetsLoaded && !loadError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#073B9E] text-white gap-2">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span className="text-xs font-medium">Loading reference anchors...</span>
                  </div>
                )}
                {loadError && (
                  <div className="absolute inset-0 flex items-center justify-center p-6 text-center bg-slate-900 text-red-300 text-xs">
                    {loadError}
                  </div>
                )}
              </div>

              {/* Clean Scrubber & Transport Controls Outside the Video Frame */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>{formatClock(currentTime)}</span>
                  <span className="text-slate-400 dark:text-slate-500">
                    Scene {activeScene.number} · {activeScene.timeRange}
                  </span>
                  <span>00:20.0</span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={DBUY_PROMO_DURATION_SEC}
                  step={0.05}
                  value={currentTime}
                  onChange={(e) => handleSeek(parseFloat(e.target.value))}
                  aria-label="Promo video timeline scrubber"
                  className="w-full accent-blue-600 cursor-pointer"
                />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      disabled={!assetsLoaded}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleRestart}
                      disabled={!assetsLoaded}
                      aria-label="Restart promo video"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsMuted((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{isMuted ? 'Muted' : 'Sound On'}</span>
                  </button>
                </div>
              </div>

              {/* Export Progress / Download Ready Notice */}
              {isExporting && exportProgress && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
                    <span>{exportProgress.message}</span>
                    <span className="tabular-nums">{exportProgress.progressPct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-150"
                      style={{ width: `${exportProgress.progressPct}%` }}
                    />
                  </div>
                  {exportProgress.detail && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {exportProgress.detail}
                    </p>
                  )}
                </div>
              )}

              {exportResult && !isExporting && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {exportResult.file.name}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {(exportResult.file.size / (1024 * 1024)).toFixed(2)} MB · {exportResult.width}×{exportResult.height}
                    </span>
                  </div>
                  <a
                    href={exportResult.blobUrl}
                    download={exportResult.file.name}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save File</span>
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Interactive 4-Scene Timeline & Visual Anchors */}
          <div className="lg:col-span-7 space-y-6">
            {/* Scene-by-Scene Structure */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Scene-by-Scene Structure
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Select any segment to jump the 9:16 preview directly to that timestamp.
                  </p>
                </div>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                  20.0s Total
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {DBUY_PROMO_SCENES.map((scene) => {
                  const isActive = activeScene.id === scene.id;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => handleSeek(scene.startSec)}
                      className={`w-full text-left py-4 px-3 -mx-3 rounded-xl transition-colors cursor-pointer flex items-start justify-between gap-4 ${
                        isActive
                          ? 'bg-blue-50/80 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span
                            className={`font-bold ${
                              isActive
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {scene.number}. {scene.title}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{scene.timeRange}</span>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {scene.description}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 mt-0.5 ${
                          isActive
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        Jump
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Attached Reference Image Anchors */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Film className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Reference Visual Anchors</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Locked strictly to the two provided reference layouts with no altered catalog data or invented prices.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="aspect-[9/16] max-h-[300px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#073B9E]">
                    <img
                      src={DBUY_REF_PRODUCT_IMAGE_URL}
                      alt="Bright blue studio showcase of sleek metallic wireless earbuds charging case"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Anchor 01 · Opening &amp; Middle Scenes
                    </span>
                    <span className="block">00:00–00:14 · Bright Blue Studio Product Reveal</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="aspect-[9/16] max-h-[300px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#041434]">
                    <img
                      src={DBUY_REF_ENDCARD_IMAGE_URL}
                      alt="Official DBuy Store end card showing Only $24 and Shop Now at DBUYStore.com"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Anchor 02 · Final End Card
                    </span>
                    <span className="block">00:16–00:20 · DBuy · Only $24 · DBUYStore.com</span>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
