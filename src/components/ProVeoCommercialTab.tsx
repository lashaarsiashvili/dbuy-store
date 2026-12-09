import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Loader2,
  Mic,
  Music,
  RefreshCw,
  Sparkles,
  Video,
  Wand2,
} from 'lucide-react';
import { Product } from '../types';
import {
  COMMERCIAL_MUSIC_MOOD_OPTIONS,
  COMMERCIAL_VOICE_ACCENT_OPTIONS,
  COMMERCIAL_VOICE_TONE_OPTIONS,
  CommercialAspectRatio,
  CommercialMusicMood,
  CommercialScenePlan,
  CommercialVideoPlan,
  CommercialVoiceAccent,
  CommercialVoiceTone,
  generateCommercialVoiceover,
  planCommercialVideoAd,
  PromoVideoGenerationResult,
} from '../utils/tiktokVideoGenerator';
import {
  buildDirectorFallbackScenes,
  buildProductBoundInitialScript,
  countWords,
  DBUY_SHORTS_ENGINE_CONFIG,
  ENFORCED_NEGATIVE_PROMPT,
  estimateSpeechDurationSec,
  getSpeakingRateForTone,
  sanitizeSpokenVoiceoverScript,
} from '../utils/videoPromptOptimizer';
import {
  composeVeoCommercialVideo,
  generateVeoVideoClip,
  prepareProductImagesForAi,
} from '../utils/veoCommercialCompositor';
import {
  DBUY_OUTRO_DURATION_SEC,
  isPlaceholderOrInvalidImageUrl,
} from '../utils/product3dStageRenderer';

interface ProVeoCommercialTabProps {
  product: Product;
  images: string[];
  isKa?: boolean;
  onVideoGenerated: (result: PromoVideoGenerationResult) => void;
  onError?: (message: string) => void;
  onToast?: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

type VeoWorkflowStep = 0 | 1 | 2 | 3 | 4;

const WORKFLOW_STEPS: Array<{ step: 1 | 2 | 3 | 4; label: string; labelKa: string }> = [
  { step: 1, label: '1/4 Writing AI script...', labelKa: '1/4 AI სცენარის შექმნა...' },
  { step: 2, label: '2/4 Rendering real Veo AI video...', labelKa: '2/4 Veo AI ვიდეოს რენდერი...' },
  { step: 3, label: '3/4 Mixing voiceover & music...', labelKa: '3/4 ხმისა და მუსიკის მიქსი...' },
  { step: 4, label: '4/4 Finalizing MP4...', labelKa: '4/4 MP4 ფაილის დასრულება...' },
];

export const ProVeoCommercialTab: React.FC<ProVeoCommercialTabProps> = ({
  product,
  images,
  isKa = false,
  onVideoGenerated,
  onError,
  onToast,
}) => {
  const validImages = React.useMemo(
    () => images.filter((u) => !isPlaceholderOrInvalidImageUrl(u)),
    [images]
  );
  const firstValidProductImage =
    !isPlaceholderOrInvalidImageUrl(product.image) && product.image ? product.image : '';

  const [heroImageUrl, setHeroImageUrl] = useState<string>(
    validImages[0] || firstValidProductImage || ''
  );
  const [aspectRatio, setAspectRatio] = useState<CommercialAspectRatio>('9:16');
  const [voiceTone, setVoiceTone] = useState<CommercialVoiceTone>('energetic');
  const [voiceAccent, setVoiceAccent] = useState<CommercialVoiceAccent>('us');
  const [musicMood, setMusicMood] = useState<CommercialMusicMood>('upbeat_tech');

  const [voiceoverScript, setVoiceoverScript] = useState<string>(() =>
    buildProductBoundInitialScript(product)
  );
  const [veoPrompt, setVeoPrompt] = useState<string>(
    `Vibrant deep-purple and royal-violet commercial studio cyclorama (#2E1065 to #6D28D9) with dramatic overhead volumetric spotlight beams and floating purple bokeh particles, showcasing ONLY the cleanly extracted 3D ${product.title || 'product'} hovering effortlessly above a glowing silver-and-white circular pedestal with concentric violet floor rings, smooth 3D orbit and macro push-in highlighting craft and key details, zero people, zero 2D picture frames, zero source text overlays, zero watermarks.`
  );
  const [activePlan, setActivePlan] = useState<CommercialVideoPlan | null>(null);
  const [scenes, setScenes] = useState<CommercialScenePlan[]>(() =>
    buildDirectorFallbackScenes(product, 'minimalist_studio')
  );

  const [isPlanning, setIsPlanning] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentStep, setCurrentStep] = useState<VeoWorkflowStep>(0);
  const [progressPct, setProgressPct] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusDetail, setStatusDetail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const voWordCount = countWords(voiceoverScript);
  const voEstimatedSec = estimateSpeechDurationSec(voiceoverScript, getSpeakingRateForTone(voiceTone));

  useEffect(() => {
    const firstImg = validImages[0] || firstValidProductImage || '';
    setHeroImageUrl(firstImg);
    setVoiceoverScript(buildProductBoundInitialScript(product));
    setVeoPrompt(
      `Vibrant deep-purple and royal-violet commercial studio cyclorama (#2E1065 to #6D28D9) with overhead volumetric spotlight beams and subtle bokeh particles, showcasing ONLY the cleanly extracted 3D ${product.title || 'this product'} floating above a glowing silver-and-white circular pedestal with concentric violet rings, smooth orbital reveal and macro detail push-in, zero people, zero 2D frames, zero source text overlays, zero watermarks.`
    );
    setActivePlan(null);
    setScenes(buildDirectorFallbackScenes(product, 'minimalist_studio'));
    setErrorMessage(null);
    setCurrentStep(0);
    setProgressPct(0);
  }, [product?.id]);

  const handlePlanScriptOnly = async () => {
    if (isPlanning || isGenerating) return;
    const refUrls = Array.from(
      new Set([heroImageUrl, ...validImages, firstValidProductImage].filter((u) => !isPlaceholderOrInvalidImageUrl(u)))
    ).slice(0, 3);
    if (refUrls.length === 0) {
      const msg = 'No valid original product image found. Placeholder graphics are blocked.';
      setErrorMessage(msg);
      onError?.(msg);
      return;
    }
    setIsPlanning(true);
    setErrorMessage(null);
    try {
      const imagePayloads = await prepareProductImagesForAi(refUrls, {
        maxDim: 512,
        maxCount: 3,
        quality: 0.82,
      });

      const plan = await planCommercialVideoAd({
        product,
        visualTheme: 'minimalist_studio',
        aspectRatio,
        voiceTone,
        musicMood,
        productImages: imagePayloads,
      });

      setActivePlan(plan);
      if (plan.fullVoiceoverScript) {
        setVoiceoverScript(sanitizeSpokenVoiceoverScript(plan.fullVoiceoverScript));
      }
      if (plan.combinedActionPrompt) {
        setVeoPrompt(plan.combinedActionPrompt);
      }
      if (plan.scenes && plan.scenes.length > 0) {
        setScenes(plan.scenes);
      }
      if (plan.recommendedMusicMood) {
        setMusicMood(plan.recommendedMusicMood);
      }
      onToast?.('✨ Gemini Pro AI Commercial script & Veo prompt updated!', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate AI commercial script.';
      setErrorMessage(msg);
      onError?.(msg);
    } finally {
      setIsPlanning(false);
    }
  };

  const handleGenerateVeoCommercial = async () => {
    if (isGenerating) return;
    const chosenHeroCandidate = heroImageUrl || validImages[0] || firstValidProductImage;
    const chosenHero = !isPlaceholderOrInvalidImageUrl(chosenHeroCandidate) ? chosenHeroCandidate : '';
    if (!chosenHero) {
      const msg =
        'No genuine original product image found. Placeholder graphics are strictly blocked.';
      setErrorMessage(msg);
      onError?.(msg);
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    setCurrentStep(1);
    setProgressPct(8);
    setStatusMessage(WORKFLOW_STEPS[0].label);
    setStatusDetail('Isolating product object & analyzing original photos via Gemini 2.5 Pro...');

    try {
      // STEP 1/4: Writing AI script, cinematic Veo Image-to-Video prompt, and music mood via Gemini
      const refUrls = Array.from(
        new Set([chosenHero, ...validImages].filter((u) => !isPlaceholderOrInvalidImageUrl(u)))
      ).slice(0, 3);
      const visionPayloads = await prepareProductImagesForAi(refUrls, {
        maxDim: 512,
        maxCount: 3,
        quality: 0.82,
      });

      let planToUse = activePlan;
      let scriptToUse = voiceoverScript.trim();
      let promptToUse = veoPrompt.trim();
      let scenesToUse = scenes;
      let moodToUse: CommercialMusicMood = musicMood;

      if (!planToUse) {
        const freshPlan = await planCommercialVideoAd({
          product,
          visualTheme: 'minimalist_studio',
          aspectRatio,
          voiceTone,
          musicMood,
          productImages: visionPayloads,
        });
        planToUse = freshPlan;
        setActivePlan(freshPlan);

        if (freshPlan.fullVoiceoverScript) {
          scriptToUse = sanitizeSpokenVoiceoverScript(freshPlan.fullVoiceoverScript);
          setVoiceoverScript(scriptToUse);
        }
        if (freshPlan.combinedActionPrompt) {
          promptToUse = freshPlan.combinedActionPrompt;
          setVeoPrompt(promptToUse);
        }
        if (freshPlan.scenes && freshPlan.scenes.length > 0) {
          scenesToUse = freshPlan.scenes;
          setScenes(scenesToUse);
        }
        if (freshPlan.recommendedMusicMood) {
          moodToUse = freshPlan.recommendedMusicMood;
          setMusicMood(moodToUse);
        }
      }

      if (!scriptToUse) {
        scriptToUse = buildProductBoundInitialScript(product);
        setVoiceoverScript(scriptToUse);
      }

      // STEP 2/4: Rendering real Veo AI video (NO slideshow fallback, verified Blob with videoWidth > 0)
      setCurrentStep(2);
      setProgressPct(20);
      setStatusMessage(WORKFLOW_STEPS[1].label);
      setStatusDetail('Uploading R2 hero image & generating real AI motion via Google Veo...');

      const veoClip = await generateVeoVideoClip(
        {
          heroImageUrl: chosenHero,
          prompt: promptToUse,
          negativePrompt: planToUse?.negativePrompt || ENFORCED_NEGATIVE_PROMPT,
          aspectRatio,
          durationSeconds: 8,
        },
        (prog) => {
          const pct = Math.max(20, Math.min(66, prog.progressPct));
          setProgressPct(pct);
          setStatusMessage(WORKFLOW_STEPS[1].label);
          setStatusDetail(prog.detail || prog.message);
        }
      );

      // STEP 3/4: Mixing voiceover & auto-ducking ambient music via AudioContext
      setCurrentStep(3);
      setProgressPct(68);
      setStatusMessage(WORKFLOW_STEPS[2].label);
      setStatusDetail('Synthesizing AI studio voiceover & auto-ducked background music...');

      let voiceoverAudioBase64: string | undefined;
      try {
        const ttsResult = await generateCommercialVoiceover({
          script: scriptToUse,
          voiceTone,
          accent: voiceAccent,
        });
        voiceoverAudioBase64 = ttsResult.audioBase64;
      } catch (ttsErr: any) {
        throw new Error(
          `AI Voiceover synthesis failed: ${ttsErr?.message || 'Unable to generate voiceover audio.'}`
        );
      }

      // STEP 4/4: Compositing Purple Spotlight Hook + Veo clip + Calm Voiceover + 3.0s www.dbuystore.com Outro
      setCurrentStep(4);
      setProgressPct(74);
      setStatusMessage(WORKFLOW_STEPS[3].label);
      setStatusDetail(
        `Compositing Veo 3D podium motion + calm ${getSpeakingRateForTone(voiceTone).toFixed(2)}x voiceover + ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s www.dbuystore.com Outro...`
      );

      const result = await composeVeoCommercialVideo(
        {
          veoClip,
          product,
          aspectRatio,
          musicMood: moodToUse,
          scenes: scenesToUse,
          voiceoverScript: scriptToUse,
          voiceoverAudioBase64,
          includeWebLinkOverlay: true,
        },
        (prog) => {
          if (prog.progressPct >= 73) {
            setCurrentStep(4);
            setProgressPct(Math.max(74, prog.progressPct));
            setStatusMessage(prog.progressPct >= 100 ? 'Pro AI Commercial Ready!' : WORKFLOW_STEPS[3].label);
            setStatusDetail(prog.detail || prog.message);
          }
        }
      );

      setProgressPct(100);
      setStatusMessage('Pro AI Commercial Ready!');
      setStatusDetail(`${result.durationSec.toFixed(1)}s MP4 verified (${result.width}×${result.height})`);
      onVideoGenerated(result);
    } catch (err: any) {
      const msg =
        err?.message || 'Google Veo AI Commercial generation failed. Please inspect your API configuration.';
      setErrorMessage(msg);
      onError?.(msg);
      onToast?.(`❌ ${msg}`, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 sm:p-5 space-y-4 text-slate-100">
      {/* Mode Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600 via-red-600 to-orange-500 flex items-center justify-center shadow-lg shadow-red-950/50 shrink-0">
            <Film className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
              <span>{isKa ? 'Pro AI რეკლამა (Google Veo)' : 'Pro AI Commercial (Real Veo Video)'}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-black text-emerald-300 uppercase">
                Calm Pacing · Up to {Math.round(DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.maxTotalVideoDurationSec)}s
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Purple 3D Podium Veo Video + Calm AI Voiceover + {DBUY_OUTRO_DURATION_SEC.toFixed(1)}s Subscribe &amp; www.dbuystore.com Outro
            </p>
          </div>
        </div>

        {/* Aspect Ratio */}
        <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800 shrink-0">
          {(['9:16', '16:9'] as CommercialAspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              disabled={isGenerating}
              onClick={() => setAspectRatio(ratio)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
                aspectRatio === ratio
                  ? 'bg-red-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>

      {/* Hero Product R2 Image Picker */}
      {images.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
            Hero Product Image (Sent to Veo Image-to-Video)
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {images.slice(0, 6).map((imgUrl, idx) => {
              const selected = heroImageUrl === imgUrl;
              return (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setHeroImageUrl(imgUrl)}
                  className={`relative w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 transition cursor-pointer ${
                    selected
                      ? 'border-red-500 ring-2 ring-red-500/30'
                      : 'border-slate-800 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={imgUrl} alt={`Product ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Voice & Music Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="space-y-1">
          <label className="flex items-center gap-1 text-[11px] font-bold text-slate-300">
            <Mic className="w-3.5 h-3.5 text-red-400" />
            <span>Voice Tone</span>
          </label>
          <select
            value={voiceTone}
            disabled={isGenerating}
            onChange={(e) => setVoiceTone(e.target.value as CommercialVoiceTone)}
            className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-white focus:outline-none focus:border-red-500"
          >
            {COMMERCIAL_VOICE_TONE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="flex items-center gap-1 text-[11px] font-bold text-slate-300">
            <Mic className="w-3.5 h-3.5 text-sky-400" />
            <span>Voice Accent</span>
          </label>
          <select
            value={voiceAccent}
            disabled={isGenerating}
            onChange={(e) => setVoiceAccent(e.target.value as CommercialVoiceAccent)}
            className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-white focus:outline-none focus:border-red-500"
          >
            {COMMERCIAL_VOICE_ACCENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="flex items-center gap-1 text-[11px] font-bold text-slate-300">
            <Music className="w-3.5 h-3.5 text-amber-400" />
            <span>Music Mood</span>
          </label>
          <select
            value={musicMood}
            disabled={isGenerating}
            onChange={(e) => setMusicMood(e.target.value as CommercialMusicMood)}
            className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-white focus:outline-none focus:border-red-500"
          >
            {COMMERCIAL_MUSIC_MOOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Commercial Script & Veo Motion Prompt */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
            Commercial Voiceover Script ({voWordCount} words · ~{voEstimatedSec}s @ {getSpeakingRateForTone(voiceTone).toFixed(2)}x)
          </label>
          <button
            type="button"
            disabled={isPlanning || isGenerating}
            onClick={handlePlanScriptOnly}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-sky-300 border border-slate-700 cursor-pointer disabled:opacity-50"
          >
            {isPlanning ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            <span>Write Script with Gemini</span>
          </button>
        </div>

        <textarea
          value={voiceoverScript}
          disabled={isGenerating}
          onChange={(e) => setVoiceoverScript(e.target.value)}
          rows={2}
          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-red-500 resize-none"
          placeholder="Calm commercial voiceover synced ahead of the 3.0s www.dbuystore.com outro..."
        />

        <div className="space-y-1">
          <label className="block text-[11px] font-bold text-slate-400">
            Veo Image-to-Video Motion Prompt
          </label>
          <textarea
            value={veoPrompt}
            disabled={isGenerating}
            onChange={(e) => setVeoPrompt(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-300 font-mono focus:outline-none focus:border-red-500 resize-none"
          />
        </div>
      </div>

      {/* 4-Step Real-Time Workflow Tracker */}
      {(isGenerating || currentStep > 0) && (
        <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-white flex items-center gap-2 truncate">
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin text-red-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="truncate">{statusMessage}</span>
            </span>
            <span className="text-red-400 tabular-nums shrink-0">{progressPct}%</span>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 transition-all duration-300"
              style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
            />
          </div>

          {statusDetail && (
            <div className="text-[11px] text-slate-400 truncate">{statusDetail}</div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
            {WORKFLOW_STEPS.map((s) => {
              const done = !isGenerating && progressPct === 100 ? true : currentStep > s.step;
              const active = isGenerating && currentStep === s.step;
              return (
                <div
                  key={s.step}
                  className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold truncate ${
                    done
                      ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                      : active
                      ? 'bg-red-950/60 border-red-600/70 text-red-200 animate-pulse'
                      : 'bg-slate-950/60 border-slate-800 text-slate-500'
                  }`}
                >
                  {isKa ? s.labelKa : s.label}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Exact Readable Error Message in Red */}
      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-600/60 text-rose-200 text-xs font-semibold flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0 break-words leading-relaxed">
            <div className="font-black text-rose-300 mb-0.5">Pro AI Commercial Error</div>
            <div>{errorMessage}</div>
          </div>
        </div>
      )}

      {/* Primary Generate Button */}
      <button
        type="button"
        disabled={isGenerating}
        onClick={handleGenerateVeoCommercial}
        className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-950/50 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {isGenerating ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{statusMessage || 'Rendering Pro AI Commercial...'}</span>
          </>
        ) : (
          <>
            <Video className="w-4 h-4" />
            <Wand2 className="w-4 h-4 text-yellow-200" />
            <span>
              {isKa
                ? 'Pro AI რეკლამის შექმნა (Google Veo MP4)'
                : 'Generate Pro AI Commercial (Real Veo Video + Voice + Music)'}
            </span>
            <Sparkles className="w-3.5 h-3.5 text-yellow-200" />
          </>
        )}
      </button>
    </div>
  );
};
