import React from 'react';
import { LegalPageLayout, LegalSection } from './LegalPageLayout';

export const RefundPolicyPage: React.FC = () => {
  return (
    <LegalPageLayout
      activeDoc="refund-policy"
      badgeText="Official Store Return & Refund Terms"
      title="Refund & Return Policy"
      lastUpdated="December 3, 2026"
      intro="At DBUY Store (www.dbuystore.com), we stand behind the quality of our products and want every customer to shop with clear, transparent expectations. Please review our 7-Day Replacement or Full Refund Guarantee below."
    >
      <LegalSection number="1" title="7-Day Replacement or Full Refund Guarantee (Damaged, Defective, or Incorrect Items)">
        <div className="p-4 rounded-xl bg-cyan-50/70 dark:bg-cyan-950/25 border border-cyan-200/80 dark:border-cyan-500/30 mb-3">
          <p className="font-semibold text-slate-900 dark:text-white leading-relaxed">
            DBUY Store offers a 7-Day Replacement or Full Refund Guarantee from the date of delivery for any damaged, defective, or incorrect items, with free replacement shipping.
          </p>
        </div>
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            If your item arrives physically damaged in transit, has a manufacturing defect upon arrival, or does not match the item you ordered, you are eligible for either a <strong className="text-slate-900 dark:text-white">free replacement shipment</strong> (at zero shipping cost to you) or a <strong className="text-slate-900 dark:text-white">100% full refund</strong> to your original payment method.
          </li>
          <li>
            To initiate a claim, please contact us within <strong className="text-slate-900 dark:text-white">7 calendar days of the delivery date</strong> at{' '}
            <a
              href="mailto:support@dbuystore.com"
              className="text-cyan-600 dark:text-cyan-400 font-semibold hover:underline"
            >
              support@dbuystore.com
            </a>{' '}
            or via Phone / WhatsApp at{' '}
            <a
              href="tel:+13026095594"
              className="text-cyan-600 dark:text-cyan-400 font-semibold hover:underline"
            >
              +1 302-609-5594
            </a>
            .
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="2" title="Non-Defective Items & Change-of-Mind Policy" highlight="orange">
        <div className="p-4 rounded-xl bg-orange-50/70 dark:bg-orange-950/25 border border-orange-200/80 dark:border-orange-500/30 mb-3">
          <ul className="list-disc pl-5 space-y-2 marker:text-orange-500">
            <li>
              Due to direct international fulfillment logistics across our global warehouse network, non-defective items and change-of-mind returns (such as ordering by mistake or personal preference changes after delivery) are not accepted.
            </li>
            <li>
              We encourage buyers to review all product specifications, dimensions, and compatibility details on the product page—or contact our 24/7 customer support team with any pre-purchase questions—before completing an order.
            </li>
          </ul>
        </div>
      </LegalSection>

      <LegalSection number="3" title="Non-Returnable Categories" highlight="orange">
        <ul className="list-disc pl-5 space-y-2 marker:text-orange-500">
          <li>
            Unless they arrive damaged, defective, or incorrect upon delivery, the following items are final sale:
            <ul className="list-disc pl-5 mt-2 space-y-1.5 marker:text-cyan-500">
              <li>Personal care, hygiene, or in-ear wearable items once unsealed or opened.</li>
              <li>Clearance or promotional items explicitly marked as Final Sale.</li>
            </ul>
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="4" title="Claim Verification & Exclusions">
        <ul className="list-disc pl-5 space-y-2.5 marker:text-cyan-500">
          <li>
            <strong className="text-slate-900 dark:text-white font-bold">Proof of Issue:</strong>{' '}
            To help our logistics team process your free replacement or full refund quickly, please include your Order ID along with clear photo or video evidence showing the shipping label and the damage, defect, or incorrect item received.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white font-bold">Post-Delivery Misuse Exclusion:</strong>{' '}
            Our guarantee covers defects and transit damage present upon delivery and does not cover damage caused by accidental drops, liquid exposure, unauthorized modification, or misuse after receipt.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="5" title="Return Shipping & Free Replacement Dispatch">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            For verified damaged, defective, or incorrect items, DBUY Store covers 100% of replacement shipping costs—or, if a return is required by our fulfillment center, provides clear return instructions prior to shipment.
          </li>
          <li>
            Because we operate across multiple international fulfillment hubs, please do not mail items back to the address printed on the outer courier label without contacting our support team first.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="6" title="Refund Processing Timeline">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            Once your claim is verified by our support specialists, we will immediately dispatch your free replacement with a new tracking number or process your full refund.
          </li>
          <li>
            Approved refunds are credited back to your original payment method (PayPal, Google Pay, Apple Pay, or credit/debit card) within <strong className="text-slate-900 dark:text-white">5–10 business days</strong> depending on your financial institution.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="7" title="Contact Customer Support">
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

export default RefundPolicyPage;
