import React from 'react';

interface FrostCornerAccentsProps {
  variant?: 'dark' | 'light' | 'auto';
  size?: 'sm' | 'md' | 'lg';
  includeCracks?: boolean;
  className?: string;
}

/**
 * Lightweight inline SVG corner frost crystal & hairline ice crack accents.
 * Strictly decorative, pointer-events-none, tucked into outer container corners
 * so center imagery and typography remain 100% crisp and unobstructed.
 */
export const FrostCornerAccents: React.FC<FrostCornerAccentsProps> = ({
  variant = 'auto',
  size = 'md',
  includeCracks = true,
  className = '',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'w-11 h-11 sm:w-14 sm:h-14'
      : size === 'lg'
      ? 'w-20 h-20 sm:w-28 sm:h-28'
      : 'w-14 h-14 sm:w-20 sm:h-20';

  const variantClass =
    variant === 'dark'
      ? 'frost-corner-dark'
      : variant === 'light'
      ? 'frost-corner-light'
      : 'frost-corner-auto';

  const svgContent = (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full"
      aria-hidden="true"
    >
      {/* Subtle translucent corner ice sheen */}
      <path
        d="M0 0 L42 0 Q20 14 0 42 Z"
        fill="currentColor"
        fillOpacity="0.09"
      />
      <path
        d="M0 0 L24 0 Q10 10 0 24 Z"
        fill="currentColor"
        fillOpacity="0.16"
      />

      {/* Primary dendritic frost crystal spines */}
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {/* Main diagonal spine */}
        <path d="M1 1 L36 36" strokeWidth="1.05" strokeOpacity="0.62" />
        <path d="M12 12 L20 10 M12 12 L10 20" strokeWidth="0.85" strokeOpacity="0.52" />
        <path d="M22 22 L31 20 M22 22 L20 31" strokeWidth="0.75" strokeOpacity="0.44" />
        <path d="M30 30 L37 29 M30 30 L29 37" strokeWidth="0.6" strokeOpacity="0.34" />

        {/* Upper horizontal crystal branch */}
        <path d="M1 1 L54 7" strokeWidth="0.95" strokeOpacity="0.54" />
        <path d="M18 3 L26 11 M31 4.5 L38 11.5 M42 6 L47 2" strokeWidth="0.65" strokeOpacity="0.4" />

        {/* Left vertical crystal branch */}
        <path d="M1 1 L7 54" strokeWidth="0.95" strokeOpacity="0.54" />
        <path d="M3 18 L11 26 M4.5 31 L11.5 38 M6 42 L2 47" strokeWidth="0.65" strokeOpacity="0.4" />

        {/* Tiny delicate frost rim edge ticks */}
        <path d="M62 1.5 L68 5.5 M1.5 62 L5.5 68" strokeWidth="0.55" strokeOpacity="0.32" />

        {/* Faint semi-transparent ice crack hairlines */}
        {includeCracks && (
          <>
            <path
              d="M0 16 L13 21 L18 34 L28 39 L31 48"
              strokeWidth="0.55"
              strokeOpacity="0.28"
            />
            <path
              d="M16 0 L21 13 L35 17 L44 26 L56 28"
              strokeWidth="0.55"
              strokeOpacity="0.28"
            />
            <path
              d="M35 17 L41 11 M18 34 L12 41"
              strokeWidth="0.45"
              strokeOpacity="0.22"
            />
          </>
        )}
      </g>

      {/* Tiny crystalline pinpoint glints */}
      <circle cx="15" cy="15" r="1.2" fill="currentColor" fillOpacity="0.72" />
      <circle cx="36" cy="36" r="0.9" fill="currentColor" fillOpacity="0.48" />
      <circle cx="48" cy="7" r="0.8" fill="currentColor" fillOpacity="0.42" />
      <circle cx="7" cy="48" r="0.8" fill="currentColor" fillOpacity="0.42" />
    </svg>
  );

  return (
    <div
      className={`frost-corners-layer pointer-events-none select-none ${variantClass} ${className}`}
      aria-hidden="true"
    >
      {/* Top-Left */}
      <div className={`absolute top-0 left-0 ${sizeClass}`}>{svgContent}</div>
      {/* Top-Right */}
      <div className={`absolute top-0 right-0 ${sizeClass} -scale-x-100`}>{svgContent}</div>
      {/* Bottom-Left */}
      <div className={`absolute bottom-0 left-0 ${sizeClass} -scale-y-100`}>{svgContent}</div>
      {/* Bottom-Right */}
      <div className={`absolute bottom-0 right-0 ${sizeClass} -scale-x-100 -scale-y-100`}>
        {svgContent}
      </div>
    </div>
  );
};
