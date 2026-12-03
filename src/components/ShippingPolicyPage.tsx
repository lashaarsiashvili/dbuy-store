import React from 'react';
import { LegalPageLayout, LegalSection } from './LegalPageLayout';

export const ShippingPolicyPage: React.FC = () => {
  return (
    <LegalPageLayout
      activeDoc="shipping-policy"
      badgeText="Global Fulfillment & Customs Transparency"
      title="Shipping Policy"
      lastUpdated="December 3, 2026"
      intro="At DBUY Store (www.dbuystore.com), we partner with verified global suppliers and international logistics carriers to deliver orders worldwide with end-to-end parcel tracking."
    >
      <LegalSection number="1" title="International Fulfillment & Customs Notice" highlight="orange">
        <div className="p-4 rounded-xl bg-orange-50/70 dark:bg-orange-950/25 border border-orange-200/80 dark:border-orange-500/30 mb-3">
          <p className="font-semibold text-slate-900 dark:text-white leading-relaxed">
            International orders are shipped directly from our global fulfillment centers and may be subject to local import duties or VAT depending on your country&apos;s customs regulations.
          </p>
        </div>
        <ul className="list-disc pl-5 space-y-2 marker:text-orange-500">
          <li>
            Any applicable customs duties, import taxes, or local VAT assessed by your destination country are determined by local customs authorities and are the responsibility of the recipient.
          </li>
          <li>
            To ensure smooth customs clearance, all shipments are accompanied by standard commercial invoices declaring the ordered merchandise.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="2" title="Order Processing & Dispatch Timeframes">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            Orders are verified, inspected, and prepared for dispatch within <strong className="text-slate-900 dark:text-white">1–3 business days</strong> after payment confirmation.
          </li>
          <li>
            Once your package is handed over to our logistics carrier, an automated shipping confirmation email containing your tracking number is sent to your registered email address.
          </li>
          <li>
            If an order includes multiple items fulfilled from different partner warehouses, items may be dispatched in separate tracked packages at no extra shipping cost to you.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="3" title="Estimated Worldwide Transit Times & Rates">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            <strong className="text-slate-900 dark:text-white">Worldwide Express &amp; Tracked Delivery:</strong> Typical transit time is <strong className="text-slate-900 dark:text-white">7–15 business days</strong> depending on the destination country and regional courier routing.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">Free Shipping Threshold:</strong> Orders over <strong className="text-slate-900 dark:text-white">$50 USD</strong> qualify for complimentary worldwide tracked shipping.
          </li>
          <li>
            Delivery estimates are calculated in business days and exclude weekends, public holidays, or unexpected customs inspection delays.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="4" title="Damaged, Defective, or Incorrect Shipments">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            Every order is backed by our <strong className="text-slate-900 dark:text-white">7-Day Replacement or Full Refund Guarantee</strong> from the confirmed date of delivery for any item that arrives damaged, defective, or incorrect, including free replacement shipping.
          </li>
          <li>
            If your package arrives damaged or contains an incorrect item, please contact our support team within 7 days of delivery with clear photo or video proof.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="5" title="Online Customer Support">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            <strong className="text-slate-900 dark:text-white">Store Type:</strong> Online-Only Storefront (Operating Globally)
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">Email:</strong>{' '}
            <a
              href="mailto:support@dbuystore.com"
              className="text-cyan-600 dark:text-cyan-400 font-semibold hover:underline"
            >
              support@dbuystore.com
            </a>
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">Phone / WhatsApp:</strong>{' '}
            <a
              href="tel:+13026095594"
              className="text-cyan-600 dark:text-cyan-400 font-semibold hover:underline"
            >
              +1 302-609-5594
            </a>
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">Customer Support:</strong> Monday – Sunday, 24/7
          </li>
        </ul>
      </LegalSection>
    </LegalPageLayout>
  );
};

export default ShippingPolicyPage;
