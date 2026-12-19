import React, { useEffect, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  CookieConsentChoice,
  getCookieConsent,
  saveCookieConsent,
} from '../utils/cookieConsent';

/**
 * Slim, friendly, non-intrusive Frosted Ice Cookie Notice bar.
 * - Strictly two balanced actions ("Accept All" and "Reject Optional") + subtle X dismiss
 *   (X defaults to rejecting optional cookies). No Settings button or preferences modal.
 * - Non-blocking: pointer-events strictly on the bar itself, zero dimming, zero scroll lock.
 * - Positioned bottom-left / center-left with safe right clearance so it never overlaps
 *   the bottom-right "Chat with us" widget on desktop or mobile.
 */
export const CookieConsentBanner: React.FC = () => {
  const { currentPage } = useStore();
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const saved = getCookieConsent();
    if (!saved) {
      // Short idle delay so initial paint and product grid stay instantaneous
      const timer = window.setTimeout(() => setVisible(true), 250);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, []);

  if (!visible || currentPage === 'admin') {
    return null;
  }

  const handleDecision = (choice: CookieConsentChoice) => {
    if (closing) return;
    saveCookieConsent(choice);
    setClosing(true);
    window.setTimeout(() => {
      setVisible(false);
    }, 220);
  };

  return (
    <div
      className="glacier-cookie-wrapper"
      role="region"
      aria-label="Cookie notice"
      aria-live="polite"
    >
      <div
        className={`glacier-cookie-bar ${closing ? 'is-closing' : 'is-open'}`}
      >
        {/* Subtle decorative frost sheen tucked into outer left & right corners */}
        <svg
          className="glacier-cookie-frost-tl"
          viewBox="0 0 80 56"
          fill="none"
          aria-hidden="true"
        >
          <path d="M0 0 L52 0 Q20 12 0 42 Z" fill="rgba(186, 230, 253, 0.22)" />
          <path
            d="M1 1 L32 22 M10 7 L18 6 M10 7 L9 15 M22 15 L29 14"
            stroke="rgba(224, 242, 254, 0.55)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <circle cx="14" cy="10" r="1.2" fill="rgba(240, 249, 255, 0.72)" />
          <circle cx="32" cy="22" r="0.85" fill="rgba(186, 230, 253, 0.58)" />
        </svg>

        <svg
          className="glacier-cookie-frost-br"
          viewBox="0 0 80 56"
          fill="none"
          aria-hidden="true"
        >
          <path d="M80 56 L28 56 Q60 44 80 14 Z" fill="rgba(186, 230, 253, 0.18)" />
          <path
            d="M79 55 L46 34 M68 48 L60 49 M68 48 L69 40 M56 40 L48 42"
            stroke="rgba(224, 242, 254, 0.48)"
            strokeWidth="0.85"
            strokeLinecap="round"
          />
          <circle cx="64" cy="45" r="1.1" fill="rgba(240, 249, 255, 0.65)" />
        </svg>

        <div className="glacier-cookie-inner">
          <div className="glacier-cookie-message">
            <span className="glacier-cookie-icon" aria-hidden="true">
              <Cookie className="w-4 h-4" />
            </span>
            <p className="glacier-cookie-text">
              We use essential cookies for cart &amp; session, plus optional analytics.
            </p>
            <button
              type="button"
              onClick={() => handleDecision('rejected')}
              className="glacier-cookie-close lg:hidden"
              aria-label="Dismiss cookie notice and reject optional cookies"
              title="Reject optional cookies"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="glacier-cookie-actions">
            <button
              type="button"
              onClick={() => handleDecision('accepted')}
              className="glacier-cookie-btn glacier-cookie-btn-accept"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={() => handleDecision('rejected')}
              className="glacier-cookie-btn glacier-cookie-btn-reject"
            >
              Reject Optional
            </button>
            <button
              type="button"
              onClick={() => handleDecision('rejected')}
              className="glacier-cookie-close hidden lg:inline-flex"
              aria-label="Dismiss cookie notice and reject optional cookies"
              title="Reject optional cookies"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
