import React from 'react';
import { LegalPageLayout, LegalSection } from './LegalPageLayout';
import { useStore } from '../context/StoreContext';

export const TermsPage: React.FC = () => {
  const { setCurrentPage } = useStore();

  return (
    <LegalPageLayout
      activeDoc="terms"
      badgeText="DBuy Store Legal Agreement"
      title="Terms and Conditions"
      lastUpdated="November 17, 2026"
      intro="Welcome to DBuy Store (www.dbuystore.com). By accessing or purchasing from our website, you agree to be bound by the following Terms and Conditions. Please read them carefully before using our services."
    >
      <LegalSection number="1" title="General Conditions & Dropshipping Business Model">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            DBuy Store operates on a dropshipping fulfillment model. We partner with verified third-party suppliers and manufacturers globally to source and ship products directly to you.
          </li>
          <li>
            By using this site, you confirm that you are at least the age of majority in your jurisdiction or have obtained parental/guardian consent.
          </li>
          <li>
            We reserve the right to refuse service, cancel orders, or limit quantities purchased per person, household, or order at our sole discretion.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="2" title="Products & Descriptions">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            We specialize in consumer electronics, gadgets, and tech accessories (&ldquo;Tech for a Better You&rdquo;).
          </li>
          <li>
            Because items are shipped directly from our partner suppliers, packaging may occasionally vary or include supplier branding/documentation.
          </li>
          <li>
            While we strive to display product colors, specifications, and images as accurately as possible, minor variations may occur depending on your screen settings or manufacturer updates.
          </li>
          <li>
            All product descriptions, availability, and pricing are subject to change at any time without prior notice.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="3" title="Pricing, Payments & Customs" highlight="orange">
        <ul className="list-disc pl-5 space-y-2 marker:text-orange-500">
          <li>
            All prices are listed in USD ($) unless otherwise specified on the checkout page.
          </li>
          <li>
            We accept secure online payments via PayPal, Google Pay, Apple Pay, and supported credit/debit cards.
          </li>
          <li>
            Your order will only be processed and forwarded to our fulfillment partner once full payment has been successfully authorized and received.
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white font-bold">Customs &amp; Import Taxes:</strong>{' '}
            International orders are shipped directly from our global fulfillment centers and may be subject to local import duties or VAT depending on your country&apos;s customs regulations. Any such charges are the responsibility of the buyer.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="4" title="Shipping & Delivery">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            Orders are typically processed and dispatched by our verified global suppliers within 1–3 business days.
          </li>
          <li>
            Estimated delivery times vary depending on the destination country and fulfillment center location (generally 7–15 business days for tracked international shipping).
          </li>
          <li>
            International orders are shipped directly from our global fulfillment centers and may be subject to local import duties or VAT depending on your country&apos;s customs regulations.
          </li>
          <li>
            If you order multiple items, they may arrive in separate packages and on different dates, depending on which fulfillment center dispatches each item.
          </li>
          <li>
            Once your order ships, you will receive a tracking number via email. For complete logistics details, please review our{' '}
            <a
              href="/shipping-policy"
              onClick={(e) => {
                e.preventDefault();
                setCurrentPage('shipping-policy');
              }}
              className="text-cyan-600 dark:text-cyan-400 font-semibold underline underline-offset-2 hover:text-orange-500 transition-colors"
            >
              Shipping Policy
            </a>
            .
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="5" title="7-Day Replacement Guarantee & Refunds" highlight="orange">
        <ul className="list-disc pl-5 space-y-2 marker:text-orange-500">
          <li>
            DBUY Store offers a <strong className="text-slate-900 dark:text-white">7-Day Replacement or Full Refund Guarantee</strong> from the date of delivery for any damaged, defective, or incorrect items, with free replacement shipping.
          </li>
          <li>
            Due to international fulfillment logistics, non-defective items and change-of-mind returns are not accepted. All replacements, returns, and refunds are governed by our{' '}
            <a
              href="/refund-policy"
              onClick={(e) => {
                e.preventDefault();
                setCurrentPage('refund-policy');
              }}
              className="text-cyan-600 dark:text-cyan-400 font-semibold underline underline-offset-2 hover:text-orange-500 transition-colors"
            >
              Refund &amp; Return Policy
            </a>
            .
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="6" title="Intellectual Property">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            All content on www.dbuystore.com, including the DBuy logo, graphics, text, and website design, is the property of DBuy Store and is protected by applicable copyright and trademark laws. Unauthorized use or reproduction is strictly prohibited.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="7" title="Limitation of Liability">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            DBuy Store acts as an online retail intermediary connecting customers with verified global suppliers. To the maximum extent permitted by law, DBuy Store shall not be liable for any indirect, incidental, or consequential damages arising from the use or inability to use the products purchased through our website.
          </li>
          <li>
            Our total liability for any claim related to a purchase shall not exceed the amount paid by you for the specific product.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="8" title="Governing Law">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            These Terms and Conditions are governed by and construed in accordance with applicable e-commerce and consumer laws, without regard to conflict of law principles.
          </li>
        </ul>
      </LegalSection>

      <LegalSection number="9" title="Contact Information">
        <ul className="list-disc pl-5 space-y-2 marker:text-cyan-500">
          <li>
            <strong className="text-slate-900 dark:text-white">Store Type:</strong> Online-Only Storefront (Operating Globally)
          </li>
          <li>
            <strong className="text-slate-900 dark:text-white">Website:</strong>{' '}
            <a
              href="https://www.dbuystore.com"
              className="text-cyan-600 dark:text-cyan-400 font-semibold hover:underline"
            >
              www.dbuystore.com
            </a>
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

export default TermsPage;
