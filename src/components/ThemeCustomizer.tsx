import React from 'react';
import { Snowflake, ShieldCheck, Sparkles } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useStore } from '../context/StoreContext';
import { themes } from '../data/themes';
import { FrostCornerAccents } from './FrostCornerAccents';

export const ThemeCustomizer: React.FC = () => {
  const { currentTheme, setTheme } = useTheme();
  const { theme, updateTheme, language } = useStore();
  const isKa = language === 'ka';

  const frostEnabled = theme?.frostThemeEnabled !== false;
  const particlesEnabled = theme?.frostParticlesEnabled !== false;

  const handleToggleFrost = () => {
    updateTheme({ frostThemeEnabled: !frostEnabled });
  };

  const handleToggleParticles = () => {
    updateTheme({ frostParticlesEnabled: !particlesEnabled });
  };

  return (
    <div className="space-y-4 max-w-4xl">
      {/* Frosted Ice / Winter Glacier Theme Control Card */}
      <div className="glacier-admin-card rounded-3xl p-5 sm:p-6">
        <FrostCornerAccents variant="dark" size="sm" includeCracks={true} className="opacity-75" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-sky-200/20 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Snowflake className="w-5 h-5 text-[#94e0ff] shrink-0" />
              <h3 className="text-base sm:text-lg font-bold text-[#F8FCFF] tracking-tight">
                {isKa ? 'Frosted Ice / Winter Glacier თემა' : 'Frosted Ice / Winter Glacier Theme'}
              </h3>
            </div>
            <p className="text-xs text-[#E2F4FF]/90 max-w-xl leading-relaxed">
              {isKa
                ? 'ღრმა ყინულის ლურჯი ჩარჩოები, კუთხის კრისტალები და მსუბუქი თოვლის ნაწილაკები — პროდუქტის ფოტოები, ტექსტები და ფასები რჩება 100% მკვეთრი და წაკითხვადი.'
                : 'Deep glacier blue-teal frosted edges, subtle corner frost crystals, faint ice crack lines, and ultra-light ambient snow dust — keeping all product photos, titles, prices, and buttons crystal clear.'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={frostEnabled}
            onClick={handleToggleFrost}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
              frostEnabled
                ? 'bg-[#94e0ff]/20 border-[#94e0ff]/60 text-[#F8FCFF] shadow-[0_0_16px_rgba(148,224,255,0.22)] hover:bg-[#94e0ff]/30'
                : 'bg-slate-900/60 border-slate-500/50 text-[#E2F4FF] hover:border-sky-200/40'
            }`}
          >
            <Snowflake className={`w-3.5 h-3.5 ${frostEnabled ? 'text-[#94e0ff]' : 'text-slate-400'}`} />
            <span>{frostEnabled ? (isKa ? 'ჩართულია (ON)' : 'Glacier Theme: ON') : (isKa ? 'გამორთულია (OFF)' : 'Glacier Theme: OFF')}</span>
          </button>
        </div>

        {/* Sub-control: Snow / Ice Dust Particles + Read-Only Safety Note */}
        <div className="relative z-10 mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11px] text-[#E2F4FF]/85">
            <ShieldCheck className="w-4 h-4 text-[#94e0ff] shrink-0" />
            <span>
              {isKa
                ? 'მხოლოდ UI/CSS შრე: Cloudflare D1, R2 ფოტოები და პროდუქტის მონაცემები უცვლელია.'
                : 'UI/CSS layer only — saved locally with zero changes to Cloudflare D1 products, R2 images, or analytics.'}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={particlesEnabled}
            disabled={!frostEnabled}
            onClick={handleToggleParticles}
            className={`px-3.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              !frostEnabled
                ? 'opacity-45 cursor-not-allowed border-sky-200/20 text-[#E2F4FF]/60 bg-slate-900/40'
                : particlesEnabled
                ? 'cursor-pointer bg-[#164257] border-[#94e0ff]/45 text-[#F8FCFF] hover:bg-[#1b5069]'
                : 'cursor-pointer bg-slate-900/50 border-sky-200/25 text-[#E2F4FF] hover:border-sky-200/45'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#94e0ff]" />
            <span>
              {particlesEnabled
                ? isKa ? 'თოვლის ნაწილაკები: ON' : 'Snow Dust Particles: ON'
                : isKa ? 'თოვლის ნაწილაკები: OFF' : 'Snow Dust Particles: OFF'}
            </span>
          </button>
        </div>
      </div>

      {/* Existing Color Preset Selector */}
      <div className="p-4 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-[var(--border-radius)]">
        <h3 className="text-sm font-bold text-[var(--text-primary)] mb-3">
          {isKa ? 'ფერის პალიტრა' : 'Quick Accent Presets'}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {themes.map((tPreset) => (
            <button
              key={tPreset.id}
              type="button"
              onClick={() => setTheme(tPreset.id)}
              className={`p-2 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${
                currentTheme.id === tPreset.id ? 'ring-2 ring-[var(--accent-primary)]' : 'hover:opacity-85'
              }`}
              style={{ backgroundColor: tPreset.colors.cardBg, color: tPreset.colors.textPrimary }}
            >
              {tPreset.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
