import React, { useEffect, useRef } from 'react';
import { useStore } from '../context/StoreContext';
import { FrostCornerAccents } from './FrostCornerAccents';

interface FrostParticle {
  x: number;
  y: number;
  radius: number;
  vy: number;
  vxDrift: number;
  phase: number;
  swayAmp: number;
  swaySpeed: number;
  baseAlpha: number;
  kind: 'dust' | 'sparkle';
  edgeBias: boolean;
}

/**
 * Ambient Frosted Ice / Winter Glacier atmospheric layer.
 * - Purely visual, pointer-events-none, zero impact on layout or data.
 * - Low opacity (<= 0.34), subtly weighted toward viewport side margins so the
 *   center shopping area and all product photos stay crystal clear.
 * - Fully respects `prefers-reduced-motion` and pauses when tab is hidden.
 */
export const FrostAtmosphere: React.FC = () => {
  const { theme, currentPage, isDarkMode } = useStore();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isEnabled = theme?.frostThemeEnabled !== false && currentPage !== 'admin';
  const showParticles = isEnabled && theme?.frostParticlesEnabled !== false;

  useEffect(() => {
    if (!showParticles || typeof window === 'undefined') return;

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motionQuery?.matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animFrameId: number | null = null;
    let lastTime = performance.now();
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const createParticle = (initialY?: number): FrostParticle => {
      // Gently favor outer viewport edges (left/right 22%) so center stays super clean
      const edgeBias = Math.random() < 0.62;
      let x = Math.random() * width;
      if (edgeBias) {
        x =
          Math.random() < 0.5
            ? Math.random() * (width * 0.22)
            : width - Math.random() * (width * 0.22);
      }

      const kind: 'dust' | 'sparkle' = Math.random() < 0.24 ? 'sparkle' : 'dust';
      return {
        x,
        y: initialY !== undefined ? initialY : -12 - Math.random() * 60,
        radius: kind === 'sparkle' ? 1.8 + Math.random() * 1.4 : 0.9 + Math.random() * 1.6,
        vy: 10 + Math.random() * 16,
        vxDrift: (Math.random() - 0.5) * 4,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 6 + Math.random() * 12,
        swaySpeed: 0.35 + Math.random() * 0.45,
        // Cap opacity strictly <= 0.34; fainter in the middle content area
        baseAlpha: edgeBias
          ? 0.14 + Math.random() * 0.18
          : 0.07 + Math.random() * 0.10,
        kind,
        edgeBias,
      };
    };

    resize();
    const isMobile = width < 768;
    const count = isMobile ? 16 : 32;
    const particles: FrostParticle[] = Array.from({ length: count }, () =>
      createParticle(Math.random() * height)
    );

    const drawSparkle = (
      x: number,
      y: number,
      r: number,
      alpha: number,
      fillRgb: string
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = `rgba(${fillRgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.45);
      ctx.quadraticCurveTo(0.28, -0.28, r * 1.45, 0);
      ctx.quadraticCurveTo(0.28, 0.28, 0, r * 1.45);
      ctx.quadraticCurveTo(-0.28, 0.28, -r * 1.45, 0);
      ctx.quadraticCurveTo(-0.28, -0.28, 0, -r * 1.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const tick = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        animFrameId = window.requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.06);
      lastTime = now;
      ctx.clearRect(0, 0, width, height);

      const dark = document.documentElement.classList.contains('dark');
      const particleRgb = dark ? '206, 238, 255' : '56, 134, 168';

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += p.swaySpeed * dt;
        p.y += p.vy * dt;
        p.x += p.vxDrift * dt;

        const drawX = p.x + Math.sin(p.phase) * p.swayAmp * 0.25;
        const twinkle =
          p.kind === 'sparkle'
            ? 0.65 + 0.35 * Math.sin(p.phase * 2.2)
            : 1;
        const alpha = Math.min(0.34, p.baseAlpha * twinkle);

        if (p.kind === 'sparkle') {
          drawSparkle(drawX, p.y, p.radius, alpha, particleRgb);
        } else {
          ctx.fillStyle = `rgba(${particleRgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(drawX, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }

        if (p.y > height + 18 || p.x < -20 || p.x > width + 20) {
          particles[i] = createParticle();
        }
      }

      animFrameId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      resize();
    };

    const handleMotionChange = () => {
      if (motionQuery?.matches && animFrameId !== null) {
        window.cancelAnimationFrame(animFrameId);
        animFrameId = null;
        ctx.clearRect(0, 0, width, height);
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });
    motionQuery?.addEventListener?.('change', handleMotionChange);
    animFrameId = window.requestAnimationFrame(tick);

    return () => {
      if (animFrameId !== null) {
        window.cancelAnimationFrame(animFrameId);
      }
      window.removeEventListener('resize', handleResize);
      motionQuery?.removeEventListener?.('change', handleMotionChange);
    };
  }, [showParticles, isDarkMode]);

  if (!isEnabled) return null;

  return (
    <div
      className="frost-atmosphere-root fixed inset-0 pointer-events-none select-none overflow-hidden z-20"
      aria-hidden="true"
    >
      {/* Ultra-subtle outer viewport edge frost frame (never touches center content) */}
      <div className="frost-viewport-rim absolute inset-0" />

      {/* Delicate corner frost crystal vectors tucked into screen corners */}
      <FrostCornerAccents
        variant={isDarkMode ? 'dark' : 'light'}
        size="lg"
        includeCracks={true}
        className="opacity-60 sm:opacity-75"
      />

      {/* Lightweight GPU-accelerated snow / ice dust particle canvas */}
      {showParticles && (
        <canvas
          ref={canvasRef}
          className="frost-particles-canvas absolute inset-0 w-full h-full pointer-events-none"
        />
      )}
    </div>
  );
};
