import React from 'react';
import { Check, ChevronRight, Lock, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export interface SecurityTrustCardProps {
  /** Optional className for outer card container positioning */
  className?: string;
  /** Compact density for narrower side columns */
  compact?: boolean;
  /** Optional custom click handlers for "Learn more" links */
  onLearnMorePrivacy?: () => void;
  onLearnMoreProtection?: () => void;
}

/**
 * Custom dark-mode vector trust badges for DBUY Store's security row.
 * Rendered inline as SVGs so every mark stays crisp on high-DPI dark surfaces
 * without relying on fragile external image hosts.
 */
const PciDssBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#00C285]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="PCI DSS Compliant"
    aria-label="PCI DSS Compliant"
  >
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.2L4.5 5.4v6.2c0 4.9 3.2 9.2 7.5 10.6 4.3-1.4 7.5-5.7 7.5-10.6V5.4L12 2.2z"
        fill="#00C285"
        fillOpacity="0.16"
        stroke="#00C285"
        strokeWidth="1.6"
      />
      <path
        d="M8.8 12.1l2.1 2.1 4.4-4.5"
        stroke="#00C285"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
    <div className="flex flex-col leading-none">
      <span className="text-[11px] font-extrabold tracking-tight text-white whitespace-nowrap">
        PCI DSS
      </span>
      <span className="text-[8.5px] font-medium text-[#94A3B8] tracking-wide whitespace-nowrap mt-0.5">
        Compliant
      </span>
    </div>
  </div>
);

const VisaSecureBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#38BDF8]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="Visa Secure"
    aria-label="Visa Secure"
  >
    <div className="flex flex-col leading-none items-start">
      <svg
        className="h-[11px] w-auto"
        viewBox="0 0 1000 324.68"
        fill="#FFFFFF"
        aria-hidden="true"
      >
        <path d="m651.19.5c-70.93,0-134.32,36.77-134.32,104.69,0,77.9,112.42,83.28,112.42,122.42,0,16.48-18.88,31.23-51.14,31.23-45.77,0-79.98-20.61-79.98-20.61l-14.64,68.55s39.41,17.41,91.73,17.41c77.55,0,138.58-38.57,138.58-107.66,0-82.32-112.89-87.54-112.89-123.86,0-12.91,15.5-27.05,47.66-27.05,36.29,0,65.89,14.99,65.89,14.99l14.33-66.2S696.61.5,651.18.5h0ZM2.22,5.5L.5,15.49s29.84,5.46,56.72,16.36c34.61,12.49,37.07,19.77,42.9,42.35l63.51,244.83h85.14L379.93,5.5h-84.94l-84.28,213.17-34.39-180.7c-3.15-20.68-19.13-32.48-38.68-32.48,0,0-135.41,0-135.41,0Zm411.87,0l-66.63,313.53h81L494.85,5.5h-80.76Zm451.76,0c-19.53,0-29.88,10.46-37.47,28.73l-118.67,284.8h84.94l16.43-47.47h103.48l9.99,47.47h74.95L934.12,5.5h-68.27Zm11.05,84.71l25.18,117.65h-67.45l42.28-117.65h0Z" />
      </svg>
      <span className="text-[8.5px] font-bold tracking-[0.14em] text-[#38BDF8] whitespace-nowrap mt-0.5">
        SECURE
      </span>
    </div>
  </div>
);

const MastercardIdCheckBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#F79E1B]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="Mastercard ID Check"
    aria-label="Mastercard ID Check"
  >
    <svg
      className="w-[22px] h-[14px] shrink-0"
      viewBox="0 0 999.2 618"
      aria-hidden="true"
    >
      <rect x="364" y="66.1" fill="#FF5A00" width="270.4" height="485.8" />
      <path
        fill="#EB001B"
        d="M382,309c0-98.7,46.4-186.3,117.6-242.9C447.2,24.9,381.1,0,309,0C138.2,0,0,138.2,0,309s138.2,309,309,309c72.1,0,138.2-24.9,190.6-66.1C428.3,496.1,382,407.7,382,309z"
      />
      <path
        fill="#F79E1B"
        d="M999.2,309c0,170.8-138.2,309-309,309c-72.1,0-138.2-24.9-190.6-66.1c72.1-56.7,117.6-144.2,117.6-242.9S570.8,122.7,499.6,66.1C551.9,24.9,618,0,690.1,0C861,0,999.2,139.1,999.2,309z"
      />
    </svg>
    <div className="flex flex-col leading-none">
      <span className="text-[10px] font-bold tracking-tight text-white whitespace-nowrap">
        Mastercard
      </span>
      <span className="text-[8.5px] font-semibold text-[#CBD5E1] whitespace-nowrap mt-0.5">
        ID Check
      </span>
    </div>
  </div>
);

const AmexSafeKeyBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#38BDF8]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="American Express SafeKey"
    aria-label="American Express SafeKey"
  >
    <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-[#006FCF] text-white text-[8px] font-black tracking-tight leading-none shrink-0">
      AMEX
    </span>
    <div className="flex flex-col leading-none">
      <span className="text-[10px] font-bold text-white whitespace-nowrap">
        American Express
      </span>
      <span className="text-[8.5px] font-semibold text-[#38BDF8] whitespace-nowrap mt-0.5">
        SafeKey
      </span>
    </div>
  </div>
);

const DiscoverProtectBuyBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#FF6000]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="Discover ProtectBuy"
    aria-label="Discover ProtectBuy"
  >
    <div className="flex flex-col leading-none">
      <span className="text-[10px] font-black tracking-tight text-white whitespace-nowrap flex items-center">
        DISC
        <span
          className="inline-block w-[8px] h-[8px] rounded-full bg-[#FF6000] mx-[1px] shrink-0"
          aria-hidden="true"
        />
        VER
      </span>
      <span className="text-[8.5px] font-semibold text-[#CBD5E1] whitespace-nowrap mt-0.5">
        ProtectBuy
      </span>
    </div>
  </div>
);

const ApwgBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#38BDF8]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="Anti-Phishing Working Group (APWG)"
    aria-label="APWG"
  >
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.2" stroke="#38BDF8" strokeWidth="1.5" />
      <ellipse cx="12" cy="12" rx="4.2" ry="9.2" stroke="#38BDF8" strokeWidth="1.2" strokeOpacity="0.85" />
      <path d="M3.2 9h17.6M3.2 15h17.6" stroke="#38BDF8" strokeWidth="1.2" strokeOpacity="0.7" />
    </svg>
    <div className="flex flex-col leading-none">
      <span className="text-[11px] font-extrabold tracking-wide text-white whitespace-nowrap">
        APWG
      </span>
      <span className="text-[8px] font-medium text-[#94A3B8] whitespace-nowrap mt-0.5">
        Anti-Phishing
      </span>
    </div>
  </div>
);

const PayPalBuyerProtectionBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`flex items-center gap-1.5 rounded-lg bg-[#0F192E] border border-[#1E293B] hover:border-[#38BDF8]/45 transition-colors select-none shrink-0 ${compact ? 'px-2 py-1.5' : 'px-3 py-2'}`}
    title="PayPal Buyer Protection"
    aria-label="PayPal Buyer Protection"
  >
    <svg
      className="w-[15px] h-[17px] shrink-0"
      viewBox="0 0 26 30"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M7.27 29.15l.52-3.32-1.17-.03H1.06L4.93 1.29A.74.74 0 0 1 5.66.68h9.38c3.11 0 5.26.65 6.39 1.93.53.6.86 1.23 1.02 1.92.17.72.17 1.59.01 2.64v.75l.53.3c.44.24.8.5 1.07.81.45.51.74 1.17.86 1.94.13.8.09 1.74-.12 2.81-.24 1.23-.63 2.31-1.15 3.18a6.9 6.9 0 0 1-1.83 2 7.8 7.8 0 0 1-2.46 1.11c-.91.24-1.94.36-3.07.36h-.73c-.52 0-1.03.19-1.43.53a2.2 2.2 0 0 0-.74 1.33l-.06.3-.92 5.86-.04.22a.2.2 0 0 1-.15.16H7.27z"
        fill="#0070BA"
      />
      <path
        d="M23.05 7.67l-.1.55c-1.24 6.35-5.47 8.55-10.87 8.55H9.33a1.33 1.33 0 0 0-1.32 1.13l-1.41 8.94-.4 2.53a.7.7 0 0 0 .7.81h4.88c.58 0 1.07-.42 1.16-.99l.05-.25.92-5.83.06-.32a1.18 1.18 0 0 1 1.16-.99h.73c4.73 0 8.43-1.92 9.51-7.48.45-2.32.22-4.26-.98-5.62-.36-.42-.81-.76-1.34-1.03z"
        fill="#38BDF8"
      />
    </svg>
    <div className="flex flex-col leading-none">
      <span className="text-[10px] font-bold text-white whitespace-nowrap">
        PayPal
      </span>
      <span className="text-[8.5px] font-semibold text-[#38BDF8] whitespace-nowrap mt-0.5">
        Buyer Protection
      </span>
    </div>
  </div>
);

/**
 * Shopping protection shield icon with integrated cart motif for Section 3.
 */
const PurchaseProtectionShieldIcon: React.FC<{ className?: string }> = ({
  className = 'w-6 h-6',
}) => (
  <svg
    className={className}
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M14 2.4L4.2 6.4v7.2c0 5.9 4.1 11.1 9.8 12.6 5.7-1.5 9.8-6.7 9.8-12.6V6.4L14 2.4z"
      fill="#00C285"
      fillOpacity="0.14"
      stroke="#00C285"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path
      d="M9.4 10.6h1.5l1.1 5.2h5.5l1.1-3.6h-6.1"
      stroke="#00C285"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12.6" cy="18.2" r="1.1" fill="#00C285" />
    <circle cx="16.9" cy="18.2" r="1.1" fill="#00C285" />
    <path
      d="M14.1 13.7l1.3 1.3 2.4-2.5"
      stroke="#00C285"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.9"
    />
  </svg>
);

export const SecurityTrustCard: React.FC<SecurityTrustCardProps> = ({
  className = '',
  compact = false,
  onLearnMorePrivacy,
  onLearnMoreProtection,
}) => {
  const { language, setCurrentPage } = useStore();
  const isKa = language === 'ka';

  const cardSecurityBullets = compact
    ? isKa
      ? [
          'ბარათის მონაცემების დამუშავებისას DBUY Store იცავს PCI DSS სტანდარტს',
          'ბარათის ინფორმაცია დაცულია და არ არის კომპრომეტირებული',
          'ყველა ტრანზაქცია და მონაცემი დაცულია',
          'DBUY Store არასოდეს ყიდის თქვენი ბარათის ინფორმაციას',
        ]
      : [
          'DBUY Store follows PCI DSS when handling card data',
          'Card information is secure and uncompromised',
          'All transactions and data are safeguarded',
          'DBUY Store never sells your card information',
        ]
    : isKa
      ? [
          'ბარათის მონაცემების დამუშავებისას DBUY Store იცავს გადახდის ბარათების ინდუსტრიის მონაცემთა უსაფრთხოების სტანდარტს (PCI DSS)',
          'ბარათის ინფორმაცია სრულად დაშიფრულია, დაცულია და არ არის კომპრომეტირებული',
          'ყველა ტრანზაქცია და მონაცემი დაცულია გაძლიერებული დაშიფვრით',
          'DBUY Store არასოდეს ყიდის თქვენი ბარათის ინფორმაციას',
        ]
      : [
          'DBUY Store follows Payment Card Industry Data Security Standard (PCI DSS) when handling card data',
          'Card information is fully encrypted, secure, and uncompromised',
          'All transactions and data are safeguarded with advanced encryption',
          'DBUY Store never sells your card information',
        ];

  const privacyText = compact
    ? isKa
      ? 'თქვენი კონფიდენციალურობის დაცვა ჩვენი უმაღლესი პრიორიტეტია. თქვენი პირადი ინფორმაცია დაშიფრულია და ინახება უსაფრთხოდ.'
      : 'Protecting your privacy is our highest priority. Your personal information is encrypted and kept secure.'
    : isKa
      ? 'თქვენი კონფიდენციალურობის დაცვა ჩვენი უმაღლესი პრიორიტეტია. თქვენი პირადი ინფორმაცია დაშიფრულია და ინახება სრულად უსაფრთხოდ. ჩვენ არ ვყიდით თქვენს პერსონალურ მონაცემებს და ვიყენებთ მათ მხოლოდ უსაფრთხო გადახდის, შეკვეთის შესრულებისა და ხარისხიანი მომსახურებისთვის.'
      : 'Protecting your privacy is our highest priority. Your personal information is encrypted and kept completely secure and uncompromised. We do not sell your personal data and strictly use it to provide secure checkout, order fulfillment, and seamless service.';

  const protectionText = compact
    ? isKa
      ? 'იშოპინგეთ თავდაჯერებულად ჩვენი 7-დღიანი ჩანაცვლების გარანტიითა და თანხის უსაფრთხო დაბრუნების პოლიტიკით.'
      : 'Shop confidently with our 7-Day Replacement Guarantee and secure refund policies.'
    : isKa
      ? 'იშოპინგეთ თავდაჯერებულად DBUY Store-ზე — თუ რაიმე შეფერხება მოხდება, ჩვენ ყოველთვის თქვენ გვერდით ვართ 7-დღიანი ჩანაცვლების გარანტიითა და თანხის უსაფრთხო დაბრუნების პოლიტიკით.'
      : "Shop confidently on DBUY Store knowing that if anything goes wrong, we've always got your back with our 7-Day Replacement Guarantee and secure refund policies.";

  const handlePrivacyClick = () => {
    if (onLearnMorePrivacy) {
      onLearnMorePrivacy();
    } else {
      setCurrentPage('privacy-policy');
    }
  };

  const handleProtectionClick = () => {
    if (onLearnMoreProtection) {
      onLearnMoreProtection();
    } else {
      setCurrentPage('refund-policy');
    }
  };

  const sectionPadding = compact ? 'p-5' : 'p-6 sm:p-8';
  const dividerClass = compact ? 'border-t border-[#1E293B] mx-5' : 'border-t border-[#1E293B] mx-6 sm:mx-8';
  const iconBoxClass = compact
    ? 'w-9 h-9 rounded-xl bg-[#00C285]/12 border border-[#00C285]/28 flex items-center justify-center shrink-0 mt-0.5'
    : 'w-10 h-10 rounded-xl bg-[#00C285]/12 border border-[#00C285]/28 flex items-center justify-center shrink-0 mt-0.5';
  const titleClass = compact
    ? 'text-[15.5px] font-bold tracking-[-0.01em] leading-snug text-white'
    : 'text-lg sm:text-[20px] font-bold tracking-[-0.015em] leading-snug text-white';

  return (
    <section
      aria-label={isKa ? 'DBUY Store უსაფრთხოება და მყიდველის დაცვა' : 'DBUY Store Security and Buyer Protection'}
      className={`w-full rounded-2xl border border-[#1E293B] bg-gradient-to-b from-[#0D162B] to-[#0B1120] text-[#F8FAFC] shadow-[0_18px_48px_-16px_rgba(2,6,23,0.75)] overflow-hidden ${className}`.trim()}
    >
      {/* Top Section: Card & Payment Security */}
      <div className={sectionPadding}>
        <div className={`flex items-start ${compact ? 'gap-3' : 'gap-3.5'}`}>
          <div className={iconBoxClass}>
            <ShieldCheck className={compact ? 'w-[18px] h-[18px] text-[#00C285]' : 'w-5 h-5 text-[#00C285]'} strokeWidth={2.1} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className={titleClass}>
              {isKa
                ? 'DBUY Store იცავს თქვენი ბარათის ინფორმაციას'
                : 'DBUY Store protects your card information'}
            </h2>

            <ul className={compact ? 'mt-3 space-y-2' : 'mt-4 space-y-2.5'}>
              {cardSecurityBullets.map((item, idx) => (
                <li
                  key={idx}
                  className={`flex items-start gap-2 text-[#CBD5E1] ${compact ? 'text-[12.5px] leading-[1.45]' : 'text-[13.5px] sm:text-[14.5px] leading-[1.55] gap-2.5'}`}
                >
                  <Check
                    className={`text-[#00C285] shrink-0 ${compact ? 'w-3.5 h-3.5 mt-[3px]' : 'w-4 h-4 mt-[4px]'}`}
                    strokeWidth={2.6}
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            {/* Trust Badges Row */}
            <div
              className={`flex flex-wrap items-center ${compact ? 'mt-4 gap-1.5' : 'mt-6 gap-2 sm:gap-2.5'}`}
              role="list"
              aria-label={isKa ? 'უსაფრთხოების სერტიფიკატები და გადახდის დაცვა' : 'Security certifications and payment protections'}
            >
              <div role="listitem"><PciDssBadge compact={compact} /></div>
              <div role="listitem"><VisaSecureBadge compact={compact} /></div>
              <div role="listitem"><MastercardIdCheckBadge compact={compact} /></div>
              <div role="listitem"><AmexSafeKeyBadge compact={compact} /></div>
              <div role="listitem"><DiscoverProtectBuyBadge compact={compact} /></div>
              <div role="listitem"><ApwgBadge compact={compact} /></div>
              <div role="listitem"><PayPalBuyerProtectionBadge compact={compact} /></div>
            </div>
          </div>
        </div>
      </div>

      {/* Hairline Divider */}
      <div className={dividerClass} aria-hidden="true" />

      {/* Middle Section: Privacy & Data Protection */}
      <div className={sectionPadding}>
        <div className={`flex items-start ${compact ? 'gap-3' : 'gap-3.5'}`}>
          <div className={iconBoxClass}>
            <Lock className={compact ? 'w-[18px] h-[18px] text-[#00C285]' : 'w-5 h-5 text-[#00C285]'} strokeWidth={2.1} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className={titleClass}>
              {isKa ? 'დაცული კონფიდენციალურობა' : 'Secure privacy'}
            </h3>
            <p className={`text-[#A0AEC0] max-w-[68ch] ${compact ? 'mt-1.5 text-[12.5px] leading-[1.55]' : 'mt-2.5 text-[14px] sm:text-[14.5px] leading-[1.65]'}`}>
              {privacyText}
            </p>
            <button
              type="button"
              onClick={handlePrivacyClick}
              className={`inline-flex items-center gap-0.5 font-semibold text-[#38BDF8] hover:text-[#00C285] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] rounded ${compact ? 'mt-2.5 text-[12.5px]' : 'mt-3.5 text-[13.5px] gap-1'}`}
            >
              <span>{isKa ? 'გაიგეთ მეტი' : 'Learn more'}</span>
              <ChevronRight className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Hairline Divider */}
      <div className={dividerClass} aria-hidden="true" />

      {/* Bottom Section: Purchase Protection */}
      <div className={sectionPadding}>
        <div className={`flex items-start ${compact ? 'gap-3' : 'gap-3.5'}`}>
          <div className={iconBoxClass}>
            <PurchaseProtectionShieldIcon className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className={titleClass}>
              {isKa ? 'DBUY Store მყიდველის დაცვა' : 'DBUY Store purchase protection'}
            </h3>
            <p className={`text-[#A0AEC0] max-w-[68ch] ${compact ? 'mt-1.5 text-[12.5px] leading-[1.55]' : 'mt-2.5 text-[14px] sm:text-[14.5px] leading-[1.65]'}`}>
              {protectionText}
            </p>
            <button
              type="button"
              onClick={handleProtectionClick}
              className={`inline-flex items-center gap-0.5 font-semibold text-[#38BDF8] hover:text-[#00C285] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] rounded ${compact ? 'mt-2.5 text-[12.5px]' : 'mt-3.5 text-[13.5px] gap-1'}`}
            >
              <span>{isKa ? 'გაიგეთ მეტი' : 'Learn more'}</span>
              <ChevronRight className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SecurityTrustCard;
