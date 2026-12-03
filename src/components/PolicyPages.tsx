import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export interface PolicyPagesProps {
  policyType: 'guarantee' | 'returns' | 'privacy' | 'deliveries';
  onBack?: () => void;
}

export const PolicyPages: React.FC<PolicyPagesProps> = ({ policyType, onBack }) => {
  const { setCurrentPage } = useStore();

  const handleBack = () => {
    if (onBack) onBack();
    else setCurrentPage('home');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Back Button */}
        <button
          onClick={handleBack}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Store</span>
        </button>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 shadow-xs">
          
          {/* 1. 7-DAY REPLACEMENT & REFUND GUARANTEE */}
          {policyType === 'guarantee' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 text-[11px] font-bold">
                  Legal Terms &amp; Conditions
                </span>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-2">7-Day Replacement &amp; Refund Guarantee</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Effective Date: December 2026</p>
              </div>

              <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                  <h3 className="font-extrabold text-slate-900 dark:text-white mb-1">1. 7-Day Replacement or Full Refund Guarantee</h3>
                  <p className="text-xs leading-relaxed">
                    DBUY Store (www.dbuystore.com) offers a 7-Day Replacement or Full Refund Guarantee from the date of delivery for any damaged, defective, or incorrect items, with free replacement shipping.
                  </p>
                </div>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">2. Non-Defective Items &amp; Change of Mind</h3>
                <p className="text-xs leading-relaxed">
                  Due to international fulfillment logistics across our global warehouse network, non-defective items and change-of-mind returns are not accepted. Claims for damaged, defective, or incorrect items must be submitted within 7 days of delivery with clear photo or video evidence.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">3. Reimbursement Timeline</h3>
                <p className="text-xs leading-relaxed">
                  Approved refunds are issued to the original method of payment within 5 to 10 business days, depending on the processing times of your financial institution or payment gateway (PayPal, Google Pay, Apple Pay, or Credit/Debit Card).
                </p>

                <div className="p-4 rounded-xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/50 mt-4">
                  <p className="text-xs text-blue-800 dark:text-blue-300">
                    For assistance, contact our 24/7 online support team at <a href="mailto:support@dbuystore.com" className="font-bold underline">support@dbuystore.com</a> or <a href="tel:+13026095594" className="font-bold underline">+1 302-609-5594</a>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 2. RETURNS & REFUNDS */}
          {policyType === 'returns' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 text-[11px] font-bold">
                  Logistics &amp; Compliance
                </span>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-2">Returns &amp; Refunds Terms</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">DBUY Store Merchant Operations</p>
              </div>

              <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <h3 className="font-bold text-slate-900 dark:text-white">1. 7-Day Replacement or Full Refund Guarantee</h3>
                <p className="text-xs leading-relaxed">
                  DBUY Store offers a 7-Day Replacement or Full Refund Guarantee from the date of delivery for any damaged, defective, or incorrect items, with free replacement shipping. Customers must submit a claim within 7 days of delivery via email to <a href="mailto:support@dbuystore.com" className="text-blue-600 underline">support@dbuystore.com</a> with their Order ID and photo/video evidence.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">2. Non-Defective Items &amp; Change-of-Mind</h3>
                <p className="text-xs leading-relaxed">
                  Due to international fulfillment logistics, non-defective items and change-of-mind returns are not accepted. Please review product specifications carefully before ordering.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">3. Exceptions &amp; Final Sale Categories</h3>
                <p className="text-xs leading-relaxed">
                  Unsealed personal care or hygiene items and clearance goods marked as final sale are non-returnable unless they arrive damaged, defective, or incorrect upon delivery.
                </p>
              </div>
            </div>
          )}

          {/* 3. PRIVACY POLICY */}
          {policyType === 'privacy' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <span className="px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 text-[11px] font-bold">
                  Data Protection &amp; GDPR Compliance
                </span>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-2">Privacy Policy</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">DBUY Store Data Governance Framework</p>
              </div>

              <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <p className="text-xs leading-relaxed">
                  DBUY Store (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) operates www.dbuystore.com. This Privacy Policy outlines our legal commitments regarding the collection, processing, storage, and disclosure of personal data gathered from users and customers.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">1. Information Collection and Lawful Basis</h3>
                <p className="text-xs leading-relaxed">
                  We collect personally identifiable information (including full name, shipping destination, electronic mail address, and contact telephone numbers) solely for the lawful performance of sales contracts, order fulfillment, and regulatory compliance.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">2. Payment Security and Third-Party Processors</h3>
                <p className="text-xs leading-relaxed">
                  Financial transactions are executed through encrypted, PCI-DSS compliant third-party gateways (such as PayPal, Google Pay, Apple Pay, and authorized banking processors). DBUY Store does not retain, process, or store raw credit card credentials on its local servers.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">3. Data Retention and Security</h3>
                <p className="text-xs leading-relaxed">
                  We enforce stringent technical and organizational security measures via Cloudflare infrastructure to prevent unauthorized access, alteration, or disclosure of user data. Personal records are retained only as long as necessary for tax, legal, and operational purposes.
                </p>
              </div>
            </div>
          )}

          {/* 4. VERIFIED DELIVERIES & SHIPPING POLICY */}
          {policyType === 'deliveries' && (
            <div className="space-y-6">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                  Shipping &amp; Fulfillment SLA
                </span>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-2">Shipping &amp; Verified Deliveries Framework</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">DBUY Store Global Logistics &amp; Customs Transparency</p>
              </div>

              <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
                <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 flex items-center gap-3">
                  <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0"></span>
                  <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Tracked Worldwide Delivery from verified global fulfillment centers.</span>
                </div>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">1. Order Processing and Dispatch</h3>
                <p className="text-xs leading-relaxed">
                  All orders are processed within 1–3 business days, inspected, packed securely, and handed over to international fulfillment partners. Customers receive a tracking number via email upon dispatch (typical transit: 7–15 business days).
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">2. International Fulfillment &amp; Customs Notice</h3>
                <p className="text-xs leading-relaxed">
                  International orders are shipped directly from our global fulfillment centers and may be subject to local import duties or VAT depending on your country&apos;s customs regulations.
                </p>

                <h3 className="font-bold text-slate-900 dark:text-white pt-2">3. 7-Day Replacement Guarantee</h3>
                <p className="text-xs leading-relaxed">
                  DBUY Store offers a 7-Day Replacement or Full Refund Guarantee from the date of delivery for any damaged, defective, or incorrect items, with free replacement shipping.
                </p>

                <p className="text-xs text-slate-500 mt-4">
                  For logistical inquiries or tracking support, contact <a href="mailto:support@dbuystore.com" className="text-blue-600 underline font-medium">support@dbuystore.com</a> or call/WhatsApp <a href="tel:+13026095594" className="text-blue-600 underline font-medium">+1 302-609-5594</a> (Monday – Sunday, 24/7).
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const GuaranteePage: React.FC = () => <PolicyPages policyType="guarantee" />;
export const ReturnsPage: React.FC = () => <PolicyPages policyType="returns" />;
export const PrivacyPage: React.FC = () => <PolicyPages policyType="privacy" />;
export const DeliveriesPolicyPage: React.FC = () => <PolicyPages policyType="deliveries" />;
export default PolicyPages;
