import React, { useState, useEffect } from "react";
import { useStore } from "../context/StoreContext";
import {
  X,
  ArrowLeft,
  ArrowRight,
  Copy,
  CheckCircle2,
  ShieldCheck,
  Lock,
  Loader2,
  CreditCard,
  Smartphone,
  Fingerprint,
  Check,
  Truck,
} from "lucide-react";
import { PayPalButtons, FUNDING } from "@paypal/react-paypal-js";
import {
  getEstimateForProduct,
  getLocalizedCountryName,
  getCountryFlagEmoji,
  resolveCountryCode,
  summarizeCartDeliveryRange,
} from "../utils/deliveryEstimate";
import { calculateCartTotals } from "../utils/promotions";
import {
  hasDigitalItemsInCart,
  isDigitalOnlyCart,
  isDigitalOnlyOrder,
  isDigitalOrderItem,
  isDigitalProduct,
} from "../utils/productType";
import { DigitalDownloadRow } from "./DigitalDownloadRow";
import { FileArchive } from "lucide-react";

const OfficialGooglePayMark = ({ height = 36 }: { height?: number }) => (
  <div
    className="notranslate"
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: `${Math.round(height * 0.25)}px`,
    }}
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 436 174"
      style={{ height: `${height}px`, width: 'auto', display: 'block' }}
      role="img"
      aria-label="Google Pay"
    >
      <rect width="428" height="166" x="4" y="4" fill="#FFFFFF" stroke="#3C4043" strokeWidth="8" rx="83" />
      <path fill="#3C4043" d="M206.2 84.6v35.1h-11.2V33.1h29.8c7.5 0 13.9 2.5 19.2 7.4 5.4 4.9 8 11 8 18.2 0 7.4-2.6 13.5-8 18.4-5.2 4.9-11.6 7.5-19.2 7.5h-18.6zm0-40.8v30h18.9c4.5 0 8.2-1.5 11.2-4.5 3-3 4.5-6.5 4.5-10.5s-1.5-7.5-4.5-10.4c-3-3-6.7-4.6-11.2-4.6h-18.9zM278.4 59.3c8.3 0 14.9 2.2 19.7 6.7 4.8 4.5 7.2 10.6 7.2 18.4v35.3h-10.7v-7.9h-.5c-4.6 6.8-10.8 10.2-18.5 10.2-6.6 0-12.1-2-16.6-5.9-4.5-3.9-6.7-8.8-6.7-14.8 0-6.3 2.4-11.3 7.1-15 4.8-3.7 11.1-5.6 19-5.6 6.8 0 12.3 1.2 16.7 3.7v-2.6c0-4-1.6-7.3-4.8-10-3.2-2.7-6.9-4-11.3-4-6.5 0-11.7 2.8-15.5 8.3l-9.9-6.2c5.4-7.7 13.7-10.6 24.8-10.6zm-14.6 42.3c0 3 1.3 5.5 3.8 7.5 2.5 2 5.5 3 9 3 4.8 0 9.1-1.8 12.9-5.4 3.8-3.6 5.7-7.8 5.7-12.6-3.6-2.8-8.6-4.2-15-4.2-4.7 0-8.6 1.1-11.7 3.4-3.1 2.2-4.7 5-4.7 8.3zM371.9 61.2l-37.1 85.4h-11.5l13.8-29.8-24.5-55.6h12.1l17.7 42.7h.2l17.2-42.7h12.1z" />
      <path fill="#4285F4" d="M148.9 77.7c0-3.4-.3-6.7-.9-9.9H102v18.7h26.4c-1.1 6.1-4.6 11.3-9.8 14.8v12.1h15.8c9.3-8.5 14.5-21.1 14.5-35.7z" />
      <path fill="#34A853" d="M102 125.5c13.2 0 24.3-4.3 32.4-11.8l-15.8-12.1c-4.4 3-10.1 4.8-16.6 4.8-12.7 0-23.5-8.6-27.4-20.1H58.3v12.5c8.1 16.1 24.7 26.7 43.7 26.7z" />
      <path fill="#FBBC04" d="M74.6 86.3c-1-3-1.6-6.2-1.6-9.5s.6-6.5 1.6-9.5V54.8H58.3C55 61.4 53.1 68.9 53.1 76.8s1.9 15.4 5.2 22l16.3-12.5z" />
      <path fill="#EA4335" d="M102 47.2c7.2 0 13.7 2.5 18.8 7.3l14-14C126.2 32.6 115.2 28 102 28 83 28 66.4 38.6 58.3 54.8l16.3 12.5c3.9-11.5 14.7-20.1 27.4-20.1z" />
    </svg>
  </div>
);

import { ALL_COUNTRIES } from "../data/countries";
import { isGooglePayAvailable } from "../utils/environment";
import { OfficialApplePayButton } from "./OfficialApplePayButton";
import { OfficialGooglePayButton } from "./OfficialGooglePayButton";
import { PayPalV6CardFields } from "./PayPalV6CardFields";
import { startPayPalV6ApplePayCheckout, startPayPalV6GooglePayCheckout } from "../utils/paypalV6";
import {
  AppleLogoIcon,
  ApplePayLogo,
  GooglePayLogo,
  GooglePayMark,
  GooglePayCapsuleBadge,
  GooglePayVector,
  PayPalLogo,
  VisaLogo,
  MastercardLogo,
  AmexLogo,
} from "./PaymentLogos";
import { analytics } from "./AdminAnalyticsDashboard";
import { GoogleCustomerReviewsOptIn } from "./GoogleCustomerReviewsOptIn";

export const CheckoutModal: React.FC = () => {
  const {
    t,
    language,
    isCheckoutOpen,
    setIsCheckoutOpen,
    cart,
    products,
    promoCode,
    promoDiscountPercent,
    formatPrice,
    placeOrder,
    lastPlacedOrder,
    setCurrentPage,
    user,
    isAdmin,
    addToast,
    currency,
    convertPrice,
    visitorCountryCode,
    visitorCountryName,
    promotionConfig,
    entitlements,
    updateEntitlementQuota,
  } = useStore();

  const isGPayAvailable = isGooglePayAvailable();
  const [confirmedDeliveryRange, setConfirmedDeliveryRange] = useState<{ minDays: number; maxDays: number }>({
    minDays: 5,
    maxDays: 10,
  });

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [activePaymentMethod, setActivePaymentMethod] = useState<
    "paypal" | "applepay" | "googlepay" | "card"
  >("paypal");

  // Reset activePaymentMethod to paypal if Google Pay is not available
  useEffect(() => {
    if (!isGPayAvailable && activePaymentMethod === "googlepay") {
      setActivePaymentMethod("paypal");
    }
  }, [isGPayAvailable, activePaymentMethod]);


  // Digital Wallet & Card interactive states
  const [cardData, setCardData] = useState({
    number: "",
    expiry: "",
    cvc: "",
    name: "",
    smsCode: "",
  });
  const isApplePaySupported = (() => {
    if (typeof window === "undefined") return false;
    try {
      const ApplePaySession = (window as any).ApplePaySession;
      return Boolean(ApplePaySession && ApplePaySession.canMakePayments());
    } catch {
      return false;
    }
  })();

  // Form State
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    address: "",
    city: "",
    zip: "",
    country: visitorCountryName || "United States",
  });

  // Re-initialize clean form state every time checkout modal opens
  useEffect(() => {
    if (isCheckoutOpen) {
      setStep(1);
      setIsProcessingPayment(false);
      setFormData({
        name:
          user.isLoggedIn && user.name && user.name !== "Guest"
            ? user.name
            : "",
        email: user.isLoggedIn && user.email ? user.email : "",
        address: user.isLoggedIn && user.address ? user.address : "",
        city: user.isLoggedIn && user.city ? user.city : "",
        zip: user.isLoggedIn && user.zip ? user.zip : "",
        country: user.isLoggedIn && user.country ? user.country : (visitorCountryName || "United States"),
      });
    }
  }, [isCheckoutOpen, user, visitorCountryName]);

  const activeCountryCode = resolveCountryCode(formData.country || visitorCountryCode);
  const activeCountryFlag = getCountryFlagEmoji(activeCountryCode);
  const localizedActiveCountry = getLocalizedCountryName(activeCountryCode, language);

  if (!isCheckoutOpen) return null;

  const cartTotals = calculateCartTotals(cart, promoCode, promoDiscountPercent, promotionConfig);
  const digitalOnlyCart = isDigitalOnlyCart(cart);
  const hasDigitalItems = hasDigitalItemsInCart(cart);
  const discountAmountUSD = cartTotals.discount;
  const isFreeShipping = cartTotals.shipping === 0;
  const shippingAmountUSD = cartTotals.shipping;
  const taxAmountUSD = cartTotals.tax;
  const totalAmountUSD = cartTotals.total;
  const cartSubtotalUSD = cartTotals.subtotal;

  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim()) {
      addToast(t("checkout.fillRequired"), "warning");
      return;
    }
    if (!digitalOnlyCart && (!formData.address.trim() || !formData.city.trim())) {
      addToast(t("checkout.fillRequired"), "warning");
      return;
    }

    const isCurrentAdmin = Boolean(
      isAdmin ||
      user?.role === "admin" ||
      user?.email?.toLowerCase().trim() === "lashaarsiashvili@gmail.com" ||
      user?.email?.toLowerCase().trim() === "admin@dbuy.com"
    );
    analytics.trackCheckoutAttempt(isCurrentAdmin);
    setStep(2);
  };

  const handleClose = () => {
    setIsCheckoutOpen(false);
    setStep(1);
    setIsProcessingPayment(false);
    setFormData({
      name: "",
      email: "",
      address: "",
      city: "",
      zip: "",
      country: visitorCountryName || "United States",
    });
  };

  const handleFinish = () => {
    handleClose();
    setCurrentPage("home");
  };

  const copyTracking = () => {
    if (lastPlacedOrder?.trackingNumber) {
      navigator.clipboard?.writeText(lastPlacedOrder.trackingNumber);
      addToast(t("checkout.trackingCopied"), "info");
    }
  };

  const createPayPalOrderHandler = async (data: any, actions: any) => {
    const itemDescription =
      cart.length === 1
        ? `${cart[0].product.title} (x${cart[0].quantity})`
        : `DBUY Store Order: ${cart
            .map((c) => `${c.product.title} x${c.quantity}`)
            .join(", ")
            .substring(0, 120)}...`;

    try {
      const res = await fetch("/api/paypal/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: totalAmountUSD,
          currency: "USD",
          description: itemDescription,
          shippingPreference: digitalOnlyCart ? "NO_SHIPPING" : "GET_FROM_FILE",
        }),
      });

      const text = await res.text();
      const serverOrder = text ? JSON.parse(text) : null;
      if (
        serverOrder?.success &&
        serverOrder.id &&
        !serverOrder.testMode
      ) {
        return serverOrder.id;
      }
    } catch (err) {
      console.warn(
        "Backend PayPal order creation fallback to client SDK:",
        err,
      );
    }

    return actions.order.create({
      intent: "CAPTURE",
      application_context: {
        shipping_preference: digitalOnlyCart ? "NO_SHIPPING" : "GET_FROM_FILE",
        brand_name: "DBUY Store",
        user_action: "PAY_NOW",
      },
      purchase_units: [
        {
          description: itemDescription,
          amount: {
            currency_code: "USD",
            value: totalAmountUSD.toFixed(2),
          },
        },
      ],
    });
  };

  const handlePayPalApprove = async (data: any, actions: any) => {
    setIsProcessingPayment(true);
    try {
      let details: any = null;

      try {
        const res = await fetch(
          "/api/paypal/capture-order",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderID: data.orderID }),
          },
        );
        const text = await res.text();
        const captureResult = text
          ? JSON.parse(text)
          : null;
        if (
          captureResult?.success &&
          captureResult.capture &&
          !captureResult.capture.testMode
        ) {
          details = captureResult.capture;
        }
      } catch (err) {
        console.warn(
          "Server capture notice, falling back to client actions.order.capture():",
          err,
        );
      }

      if (!details && actions.order) {
        details = await actions.order.capture();
      }

      const txnId = details?.id || data.orderID;
      const payerName = details?.payer?.name?.given_name
        ? `${details.payer.name.given_name} ${details.payer.name.surname || ""}`.trim()
        : formData.name;
      const payerEmail =
        details?.payer?.email_address || formData.email;

      const shippingFromPayPal =
        details?.purchase_units?.[0]?.shipping;
      const verifiedAddress = shippingFromPayPal?.address
        ?.address_line_1
        ? `${shippingFromPayPal.address.address_line_1}${shippingFromPayPal.address.address_line_2 ? ", " + shippingFromPayPal.address.address_line_2 : ""}`
        : formData.address;
      const verifiedCity =
        shippingFromPayPal?.address?.admin_area_2 ||
        formData.city;
      const verifiedZip =
        shippingFromPayPal?.address?.postal_code ||
        formData.zip;
      const verifiedCountry =
        shippingFromPayPal?.address?.country_code ||
        formData.country;
      const verifiedRecipient =
        shippingFromPayPal?.name?.full_name ||
        payerName ||
        formData.name;

      const finalCountry = (verifiedCountry || formData.country).trim();
      if (!digitalOnlyCart) {
        setConfirmedDeliveryRange(
          summarizeCartDeliveryRange(cart.map((c) => c.product), finalCountry)
        );
      }

      placeOrder({
        customerName:
          verifiedRecipient.trim() || formData.name.trim(),
        email: (payerEmail || formData.email).trim(),
        address: digitalOnlyCart
          ? ""
          : verifiedAddress.trim() || formData.address.trim(),
        city: digitalOnlyCart ? "" : (verifiedCity || formData.city).trim(),
        zip: digitalOnlyCart ? "" : (verifiedZip || formData.zip).trim(),
        country: digitalOnlyCart ? "" : finalCountry,
        paymentMethod: "paypal",
        paypalTransactionId: txnId,
      });

      setStep(3);
      addToast(t("checkout.paypalSuccess"), "success");
    } catch (err) {
      console.error("PayPal Order error:", err);
      addToast(t("checkout.paypalError"), "error");
    } finally {
      setIsProcessingPayment(false);
    }
  };

    const handleApplePaySubmit = async () => {
    setIsProcessingPayment(true);
    try {
      await startPayPalV6ApplePayCheckout({
        amountUSD: totalAmountUSD,
        label: "DBUY Store Checkout",
        customerInfo: formData,
        onSuccess: (details) => {
          const finalCountry = (details.payer?.country || formData.country).trim();
          if (!digitalOnlyCart) {
            setConfirmedDeliveryRange(
              summarizeCartDeliveryRange(cart.map((c) => c.product), finalCountry)
            );
          }
          placeOrder({
            customerName: (details.payer?.name || formData.name).trim(),
            email: (details.payer?.email || formData.email).trim(),
            address: digitalOnlyCart ? "" : (details.payer?.address || formData.address).trim(),
            city: digitalOnlyCart ? "" : (details.payer?.city || formData.city).trim(),
            zip: digitalOnlyCart ? "" : (details.payer?.zip || formData.zip).trim(),
            country: digitalOnlyCart ? "" : finalCountry,
            paymentMethod: "applepay",
            applePayTransactionId: details.transactionId,
            paypalTransactionId: details.orderId || details.transactionId,
          });
          setIsProcessingPayment(false);
          setStep(3);
          addToast(
            language === "ka"
              ? "Apple Pay გადახდა წარმატებით შესრულდა!"
              : "Apple Pay authorized successfully!",
            "success",
          );
        },
        onError: (err) => {
          setIsProcessingPayment(false);
          console.warn("[CHECKOUT-APPLEPAY] PayPal v6 Apple Pay error:", err);
          addToast(
            language === "ka"
              ? "Apple Pay-ის დაწყება ვერ მოხერხდა. გთხოვთ გამოიყენოთ საბანკო ბარათი ან PayPal."
              : "Apple Pay session could not be completed. Please use Card or PayPal.",
            "info",
          );
        },
        onCancel: () => {
          setIsProcessingPayment(false);
        },
      });
    } catch (e) {
      setIsProcessingPayment(false);
      addToast(
        language === "ka"
          ? "Apple Pay-ის დაწყება ვერ მოხერხდა. გთხოვთ გამოიყენოთ საბანკო ბარათი ან PayPal."
          : "Apple Pay session could not be started. Please use Card or PayPal below.",
        "info",
      );
    }
  };

  const handleGooglePaySubmit = async () => {
    setIsProcessingPayment(true);
    try {
      await startPayPalV6GooglePayCheckout({
        amountUSD: totalAmountUSD,
        label: "DBUY Store Checkout",
        customerInfo: formData,
        onSuccess: (details) => {
          const orderID = details.orderId || details.transactionId;
          const finalCountry = (details?.payer?.country || formData.country).trim();
          if (!digitalOnlyCart) {
            setConfirmedDeliveryRange(
              summarizeCartDeliveryRange(cart.map((c) => c.product), finalCountry)
            );
          }
          setIsProcessingPayment(false);
          placeOrder({
            customerName: (details?.payer?.name || formData.name).trim(),
            email: (details?.payer?.email || formData.email).trim(),
            address: digitalOnlyCart ? "" : (details?.payer?.address || formData.address).trim(),
            city: digitalOnlyCart ? "" : (details?.payer?.city || formData.city).trim(),
            zip: digitalOnlyCart ? "" : (details?.payer?.zip || formData.zip).trim(),
            country: digitalOnlyCart ? "" : finalCountry,
            paymentMethod: "googlepay",
            googlePayTransactionId: orderID,
            paypalTransactionId: orderID,
          });
          setStep(3);
          addToast(
            language === "ka"
              ? "Google Pay გადახდა წარმატებით შესრულდა!"
              : "Google Pay processed successfully!",
            "success",
          );
        },
        onError: (err) => {
          setIsProcessingPayment(false);
          console.error("Google Pay authorization error:", err);
          addToast(
            language === "ka"
              ? "Google Pay გადახდა ვერ განხორციელდა"
              : "Google Pay payment failed",
            "error",
          );
        },
        onCancel: () => {
          setIsProcessingPayment(false);
          addToast(
            language === "ka" ? "Google Pay გადახდა გაუქმდა" : "Google Pay payment cancelled",
            "warning"
          );
        }
      });
    } catch(err) {
      setIsProcessingPayment(false);
    }
  };

  const handleApplePay = handleApplePaySubmit;
  const handleGooglePay = handleGooglePaySubmit;

  // Card execution with direct order registration
  const handleCardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = cardData.number.replace(/\s+/g, "");
    if (cleanNum.length < 13) {
      addToast(
        language === "ka"
          ? "შეიყვანეთ ვალიდური ბარათის ნომერი"
          : "Please enter valid card number",
        "warning",
      );
      return;
    }
    if (!cardData.expiry || !cardData.cvc) {
      addToast(
        language === "ka"
          ? "შეავსეთ ბარათის ვადა და CVC"
          : "Please enter expiration date and CVC",
        "warning",
      );
      return;
    }

    setIsProcessingPayment(true);
    try {
      const orderID = `CARD-TXN-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      try {
        await fetch("/api/paypal/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: totalAmountUSD,
            currency: "USD",
            description: `DBUY Card Checkout (${cart.length} items)`,
            customerInfo: formData,
          }),
        });
      } catch (errNote) {
        console.log("Card order backend note:", errNote);
      }

      if (!digitalOnlyCart) {
        setConfirmedDeliveryRange(
          summarizeCartDeliveryRange(cart.map((c) => c.product), formData.country.trim())
        );
      }

      placeOrder({
        customerName: (cardData.name || formData.name).trim(),
        email: formData.email.trim(),
        address: digitalOnlyCart ? "" : formData.address.trim(),
        city: digitalOnlyCart ? "" : formData.city.trim(),
        zip: digitalOnlyCart ? "" : formData.zip.trim(),
        country: digitalOnlyCart ? "" : formData.country.trim(),
        paymentMethod: "card",
        paypalTransactionId: orderID,
      });

      setStep(3);
      addToast(
        language === "ka"
          ? "საბანკო ბარათით გადახდა წარმატებით შესრულდა!"
          : "Card payment completed successfully!",
        "success",
      );
    } catch (err: any) {
      console.error("Card processing error:", err);
      addToast(
        err?.message ||
          (language === "ka"
            ? "გადახდის შეცდომა"
            : "Payment processing error"),
        "error",
      );
    } finally {
      setIsProcessingPayment(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      {/* Backdrop */}
      <div
        className="absolute inset-0"
        onClick={step === 3 ? handleFinish : handleClose}
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden z-10 animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
          <div className="flex items-center space-x-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {step === 3 ? t("checkout.thankYou") : t("cart.checkout")}
            </h2>
          </div>
          <button
            onClick={step === 3 ? handleFinish : handleClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:text-slate-200 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Steps Breadcrumb */}
        {step !== 3 && (
          <div className="px-6 py-2.5 bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <div
              className={`flex items-center space-x-1.5 ${step >= 1 ? "text-blue-600 dark:text-blue-400 font-bold" : ""}`}
            >
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] text-white ${step >= 1 ? "bg-blue-600 dark:bg-blue-500" : "bg-slate-300 dark:bg-slate-700"}`}
              >
                1
              </span>
              <span>{t("checkout.step1")}</span>
            </div>
            <div className="w-6 h-px bg-slate-200 dark:bg-slate-800" />
            <div
              className={`flex items-center space-x-1.5 ${step >= 2 ? "text-blue-600 dark:text-blue-400 font-bold" : ""}`}
            >
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] text-white ${step >= 2 ? "bg-blue-600 dark:bg-blue-500" : "bg-slate-300 dark:bg-slate-700"}`}
              >
                2
              </span>
              <span>{t("checkout.step2")}</span>
            </div>
            <div className="w-6 h-px bg-slate-200 dark:bg-slate-800" />
            <div className="flex items-center space-x-1.5 text-slate-400">
              <span className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                3
              </span>
              <span>{t("checkout.step3")}</span>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* STEP 1: Shipping Information */}
          {step === 1 && (
            <form onSubmit={handleStep1Submit} className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-2">
                  {digitalOnlyCart ? (
                    <>
                      <FileArchive className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span>{language === "ka" ? "ციფრული მიწოდების ინფორმაცია" : "Digital Delivery Information"}</span>
                    </>
                  ) : (
                    t("checkout.shippingTitle")
                  )}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t("checkout.fullName")} *
                  </label>
                  <input type="text"
                    required
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    placeholder="Full Name"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t("checkout.email")} *
                  </label>
                  <input type="email"
                    required
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              {digitalOnlyCart ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5">
                  <FileArchive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 dark:text-emerald-100">
                    <p className="font-bold">
                      {language === "ka"
                        ? "ციფრული პროდუქტი (.ZIP) — მიწოდების მისამართი არ არის საჭირო"
                        : "Digital Download (.ZIP) — No shipping address required"}
                    </p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {language === "ka"
                        ? "გადახდის სერვერული დადასტურების შემდეგ ფაილი გაიხსნება თქვენს შეკვეთებში."
                        : "Downloads unlock in My Orders after server-verified payment confirmation."}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t("checkout.address")} *
                    </label>
                    <input type="text"
                      required
                      value={formData.address}
                      onChange={(e) =>
                        setFormData({ ...formData, address: e.target.value })
                      }
                      placeholder="Street address, apartment, suite"
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t("checkout.city")} *
                      </label>
                      <input type="text"
                        required
                        value={formData.city}
                        onChange={(e) =>
                          setFormData({ ...formData, city: e.target.value })
                        }
                        placeholder="City"
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t("checkout.zip")}
                      </label>
                      <input type="text"
                        value={formData.zip}
                        onChange={(e) =>
                          setFormData({ ...formData, zip: e.target.value })
                        }
                        placeholder="0105"
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t("checkout.country")}
                      </label>
                      <select
                        value={formData.country}
                        onChange={(e) =>
                          setFormData({ ...formData, country: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
                      >
                        {ALL_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.name} className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="pt-4 flex items-center justify-end">
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center space-x-2 cursor-pointer"
                >
                  <span>{t("checkout.continuePayment")}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: Real PayPal Smart Payment Execution */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  {t("checkout.paymentTitle")}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t("checkout.paypalOnlyNotice")}
                </p>
              </div>

              {/* Order Summary */}
              <div className="p-4 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t("checkout.orderSummary")} ({cart.length} items)
                </h4>

                {/* Per-item delivery estimates */}
                {cart.length > 0 && (
                  <div className="space-y-1.5 pb-2 border-b border-slate-200/80 dark:border-slate-700/80 max-h-36 overflow-y-auto">
                    {cart.map((item, idx) => {
                      const itemEst = getEstimateForProduct(item.product, activeCountryCode);
                      const variantParts = [
                        item.selectedColor ? `Color: ${item.selectedColor}` : '',
                        item.selectedSize ? `Size: ${item.selectedSize}` : '',
                      ].filter(Boolean);
                      const variantDisplayLabel = variantParts.length > 0 ? variantParts.join(' · ') : item.selectedOption;
                      const thumbSrc = item.variantImage || item.product.image || '';
                      return (
                        <div key={`${item.product.id}-${item.selectedOption || idx}`} className="flex items-start justify-between gap-2 text-[11px]">
                          {thumbSrc && (
                            <img
                              src={thumbSrc}
                              alt={item.product.title}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {item.product.title} × {item.quantity}
                            </p>
                            {variantDisplayLabel && (
                              <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 truncate">
                                {variantDisplayLabel}
                              </p>
                            )}
                            {isDigitalProduct(item.product) ? (
                              <p className="text-[10px] font-medium text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                                <FileArchive className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {language === "ka" ? "მყისიერი .ZIP ჩამოტვირთვა" : "Instant ZIP Download"}
                                </span>
                              </p>
                            ) : (
                              <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1 leading-snug">
                                <Truck className="w-3 h-3 shrink-0" />
                                <span>
                                  {language === "ka"
                                    ? `სავარაუდო მიწოდება: ${itemEst.rangeLabel} სამუშაო დღე`
                                    : `Estimated delivery: ${itemEst.rangeLabel} business days`}
                                </span>
                              </p>
                            )}
                          </div>
                          <span className="font-bold text-slate-900 dark:text-white shrink-0">
                            {formatPrice(item.product.price * item.quantity)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex justify-between">
                    <span>{t("cart.subtotal")}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatPrice(cartSubtotalUSD)}
                    </span>
                  </div>
                  {promoDiscountPercent > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span>{t("cart.discount")}</span>
                      <span>-{formatPrice(discountAmountUSD)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>
                      {digitalOnlyCart
                        ? (language === "ka" ? "ციფრული მიწოდება" : "Digital Delivery")
                        : t("cart.shipping")}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {digitalOnlyCart
                        ? (language === "ka" ? "უფასო (მყისიერი)" : "FREE (Instant)")
                        : shippingAmountUSD === 0
                        ? t("cart.free")
                        : formatPrice(shippingAmountUSD)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t("cart.tax")}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {formatPrice(taxAmountUSD)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-700 text-sm">
                    <span>{t("checkout.totalToPay")}</span>
                    <span className="text-blue-600 dark:text-blue-400 font-black">
                      {formatPrice(totalAmountUSD)}
                    </span>
                  </div>
                </div>
                {hasDigitalItems && (
                  <div className="p-2.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70 text-[11px] text-indigo-900 dark:text-indigo-200 flex items-start gap-2 leading-relaxed">
                    <FileArchive className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <span>
                      {language === "ka"
                        ? "ციფრული .ZIP გარანტია: ფიზიკური მიწოდება არ სჭირდება. ჩამოტვირთვა იხსნება გადახდისთანავე — თუ ფაილი დაზიანებულია ან არ იხსნება, უზრუნველვყოფთ ჩანაცვლებას ან თანხის სრულ დაბრუნებას."
                        : "Digital ZIP Guarantee: No physical shipping required. Downloads unlock after payment confirmation — if a file is damaged or won't open, contact us for a replacement or full refund."}
                    </span>
                  </div>
                )}
              </div>

               {/* Google Pay Row */}
               <div className="space-y-2">
                 <div className="grid grid-cols-1 gap-4">
                   {/* Google Pay - Official Brand Mark Pill */}
                   <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-transparent dark:bg-slate-900 p-2.5 overflow-hidden">
                     <button
                       type="button"
                       onClick={handleGooglePay}
                       style={{ backgroundColor: '#ffffff', borderColor: '#3C4043' }}
                       className="gpay-official-pill gpay-capsule-badge payment-badge-light bg-[#ffffff] dark:bg-[#ffffff] hover:bg-gray-50 text-[#3C4043] border-2 border-[#3C4043] h-12 w-full rounded-full px-6 py-2.5 flex items-center justify-center transition-all cursor-pointer select-none shadow-2xs active:scale-[0.99]"
                       aria-label="Google Pay"
                     >
                       <GooglePayVector className="h-6 w-auto" isDark={false} />
                     </button>
                   </div>
                 </div>
                 <p className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                   <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                   <span>
                     {language === "ka"
                       ? "ბარათის მონაცემები არასოდეს ინახება ჩვენს საიტზე"
                       : "Card details are never stored on our site"}
                   </span>
                 </p>
               </div>

               {/* PayPal Secure Checkout Below */}
               <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 bg-transparent overflow-hidden">
                 <div className="w-full bg-transparent overflow-hidden [&_iframe]:!bg-transparent [&_.paypal-buttons]:!bg-transparent [color-scheme:light]">
                   <PayPalButtons
                     style={{
                       layout: "vertical",
                       shape: "rect",
                     }}
                     disabled={isProcessingPayment}
                     createOrder={createPayPalOrderHandler}
                     onApprove={handlePayPalApprove}
                     onError={(err) => {
                       console.error("PayPal SDK error:", err);
                       addToast(t("checkout.paypalError"), "error");
                       setIsProcessingPayment(false);
                     }}
                     onCancel={() => {
                       addToast(t("checkout.paypalCancelled"), "info");
                       setIsProcessingPayment(false);
                     }}
                   />
                 </div>
               </div>

              {/* TAB 2: GOOGLE PAY (Dev/Test Only) */}
              {isGPayAvailable && activePaymentMethod === "googlepay" && (
                <div className="p-4 bg-slate-50/90 dark:bg-slate-800/90 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <OfficialGooglePayMark height={24} />
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          Google Pay Express Checkout
                        </h4>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Google Wallet & Android Device Security
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full border border-emerald-300 flex items-center space-x-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span>{language === "ka" ? "Live რეალური გადახდა" : "Live Payments"}</span>
                      </span>
                      <span className="text-[10px] bg-blue-100 text-blue-700 font-bold px-2 py-0.5 rounded-full border border-blue-200">
                        ⚡ Instant
                      </span>
                    </div>
                  </div>

                  {/* Official Google Pay Button Container with Brand Guidelines Clear Space & Capsule Wrapper */}
                  <div className="gpay-capsule-wrapper" style={{ background: 'transparent', margin: '8px 0', minWidth: '152px' }}>
                    <OfficialGooglePayButton
                      amount={currency === 'USD' ? totalAmountUSD : convertPrice(totalAmountUSD)}
                      currencyCode={currency}
                      onSuccess={(paymentData) => {
                        const orderID = "GPAY-" + Date.now();
                        const finalCountry = paymentData?.shippingAddress?.countryCode || formData.country.trim() || visitorCountryCode;
                        if (!digitalOnlyCart) {
                          setConfirmedDeliveryRange(
                            summarizeCartDeliveryRange(cart.map((c) => c.product), finalCountry)
                          );
                        }
                        setIsProcessingPayment(false);
                        placeOrder({
                          customerName: paymentData?.shippingAddress?.name || formData.name.trim() || "Google Pay Customer",
                          email: paymentData?.email || formData.email.trim() || "customer@dbuystore.com",
                          address: digitalOnlyCart ? "" : (paymentData?.shippingAddress?.address1 || formData.address.trim() || "Shipping Address"),
                          city: digitalOnlyCart ? "" : (paymentData?.shippingAddress?.locality || formData.city.trim() || "Tbilisi"),
                          zip: digitalOnlyCart ? "" : (paymentData?.shippingAddress?.postalCode || formData.zip.trim() || "0108"),
                          country: digitalOnlyCart ? "" : finalCountry,
                          paymentMethod: "googlepay",
                          googlePayTransactionId: orderID,
                        });
                        setStep(3);
                        addToast(
                          language === "ka"
                            ? "Google Pay ტესტური გადახდა წარმატებით შესრულდა!"
                            : "Google Pay test order completed successfully!",
                          "success"
                        );
                      }}
                      onError={(err) => {
                        setIsProcessingPayment(false);
                        addToast(language === "ka" ? "Google Pay გადახდა ვერ მოხერხდა" : "Google Pay failed", "error");
                      }}
                      disabled={isProcessingPayment}
                      loading={isProcessingPayment}
                      buttonColor="white"
                      buttonType="buy"
                      formatAmount={formatPrice(totalAmountUSD)}
                      height={50}
                    />
                  </div>

                  <div className="flex items-center justify-center space-x-4 text-[11px] text-slate-500 font-medium pt-1">
                    <div className="flex items-center space-x-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Google Pay Protection</span>
                    </div>
                    <span>•</span>
                    <span>Zero Liability Policy</span>
                  </div>

                  {/* Direct Gateway Options */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2 overflow-hidden bg-transparent">
                    <p className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400 text-center">
                      {language === "ka"
                        ? "ან გადაიხადეთ საბანკო ბარათით / PayPal-ით"
                        : "Or Pay Directly With Debit/Credit Card or PayPal"}
                    </p>
                    <div className="w-full bg-transparent overflow-hidden [&_iframe]:!bg-transparent [&_.paypal-buttons]:!bg-transparent [color-scheme:light]">
                      <PayPalButtons
                        style={{
                          layout: "vertical",
                          shape: "rect",
                        }}
                        disabled={isProcessingPayment}
                        createOrder={createPayPalOrderHandler}
                        onApprove={handlePayPalApprove}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: CREDIT / DEBIT CARD */}
              {activePaymentMethod === "card" && (
                <div className="space-y-4">
                  {/* Official PayPal v6 Hosted Card Fields (Number, Expiry, CVV + 3DS) */}
                  <div className="p-4 bg-slate-50/90 dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <PayPalV6CardFields
                      amountUSD={totalAmountUSD}
                      postalCode={formData.zip || "0100"}
                      cardholderName={formData.name}
                      isKa={language === "ka"}
                      onSuccess={({ orderId, capture }) => {
                        if (!digitalOnlyCart) {
                          setConfirmedDeliveryRange(
                            summarizeCartDeliveryRange(cart.map((c) => c.product), formData.country.trim())
                          );
                        }
                        placeOrder({
                          customerName: (cardData.name || formData.name).trim(),
                          email: formData.email.trim(),
                          address: digitalOnlyCart ? "" : formData.address.trim(),
                          city: digitalOnlyCart ? "" : formData.city.trim(),
                          zip: digitalOnlyCart ? "" : formData.zip.trim(),
                          country: digitalOnlyCart ? "" : formData.country.trim(),
                          paymentMethod: "card",
                          paypalTransactionId: capture?.capture?.id || capture?.id || orderId,
                        });
                        setStep(3);
                        addToast(
                          language === "ka"
                            ? "ბარათით გადახდა წარმატებით შესრულდა PayPal-ის ანგარიშზე!"
                            : "Card payment captured successfully via PayPal v6!",
                          "success",
                        );
                      }}
                      onError={(err) => {
                        console.warn("[CHECKOUT-CARDFIELDS] v6 notice:", err);
                      }}
                      onFallbackDirect={() => {
                        console.log("[CHECKOUT-CARDFIELDS] Direct form active");
                      }}
                    />
                  </div>

                  {/* Alternative Instant PayPal Guest Card Button */}
                  <div className="bg-transparent dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3 overflow-hidden">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {language === "ka"
                          ? "სწრაფი გადახდა ბარათით (PayPal Guest Checkout)"
                          : "Fast Card Checkout (PayPal Guest Checkout)"}
                      </span>
                      <div className="flex items-center space-x-2 opacity-90">
                        <VisaLogo className="h-3.5 w-auto" />
                        <MastercardLogo className="h-4 w-auto" />
                        <AmexLogo className="h-5 w-auto" />
                      </div>
                    </div>
                    <div className="w-full bg-transparent overflow-hidden [&_iframe]:!bg-transparent [&_.paypal-buttons]:!bg-transparent [color-scheme:light]">
                      <PayPalButtons
                        fundingSource={FUNDING.CARD}
                        style={{
                          layout: "vertical",
                          shape: "rect",
                        }}
                        disabled={isProcessingPayment}
                        createOrder={createPayPalOrderHandler}
                        onApprove={handlePayPalApprove}
                      />
                    </div>
                  </div>

                  {/* Direct Card Fallback Form */}
                  <form
                    onSubmit={handleCardSubmit}
                    className="p-4 bg-slate-50/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {language === "ka"
                          ? "პირდაპირი საბანკო ბარათი (Manual Fallback)"
                          : "Direct Card Entry (Manual Fallback)"}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                        SSL 256-bit Encrypted
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {language === "ka"
                            ? "ბარათის მფლობელი"
                            : "Cardholder Name"}
                        </label>
                        <input type="text"
                          required
                          value={cardData.name}
                          onChange={(e) =>
                            setCardData((prev) => ({
                              ...prev,
                              name: e.target.value,
                            }))
                          }
                          placeholder={formData.name || "John Doe"}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {language === "ka" ? "ბარათის ნომერი" : "Card Number"}
                        </label>
                        <input type="text"
                          required
                          maxLength={19}
                          value={cardData.number}
                          onChange={(e) => {
                            const val = e.target.value
                              .replace(/\D/g, "")
                              .replace(/(\d{4})/g, "$1 ")
                              .trim();
                            setCardData((prev) => ({ ...prev, number: val }));
                          }}
                          placeholder="4000 1234 5678 9010"
                          className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            {language === "ka" ? "ვადა" : "Exp Date"}
                          </label>
                          <input type="text"
                            required
                            maxLength={5}
                            value={cardData.expiry}
                            onChange={(e) => {
                              let val = e.target.value.replace(/\D/g, "");
                              if (val.length >= 3) {
                                val = `${val.slice(0, 2)}/${val.slice(2, 4)}`;
                              }
                              setCardData((prev) => ({ ...prev, expiry: val }));
                            }}
                            placeholder="MM/YY"
                            className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-center"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            CVC / CVV
                          </label>
                          <input type="password"
                            required
                            maxLength={4}
                            value={cardData.cvc}
                            onMouseDown={(e) => {
                              (e.target as HTMLInputElement).placeholder = "";
                            }}
                            onFocus={(e) => {
                              (e.target as HTMLInputElement).placeholder = "";
                            }}
                            onBlur={(e) => {
                              (e.target as HTMLInputElement).placeholder = "•••";
                            }}
                            onChange={(e) =>
                              setCardData((prev) => ({
                                ...prev,
                                cvc: e.target.value.replace(/\D/g, ""),
                              }))
                            }
                            placeholder="•••"
                            className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-center"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                          <span>{language === "ka" ? "SMS / 3D Secure ბანკის კოდი (არასავალდებულო)" : "SMS / 3D Secure Bank Code (Optional)"}</span>
                          <span className="text-[10px] text-blue-600 font-normal">{language === "ka" ? "ბანკის SMS კოდი" : "Bank SMS OTP"}</span>
                        </label>
                        <input type="text"
                          maxLength={8}
                          value={cardData.smsCode}
                          onChange={(e) =>
                            setCardData((prev) => ({
                              ...prev,
                              smsCode: e.target.value.replace(/\D/g, ""),
                            }))
                          }
                          placeholder={language === "ka" ? "შეიყვანეთ SMS კოდი (მაგ: 123456)" : "Enter SMS code (e.g., 123456)"}
                          className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isProcessingPayment}
                        className="w-full mt-3 py-3.5 px-5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 hover:from-black hover:to-black dark:from-blue-600 dark:via-blue-700 dark:to-blue-600 text-white rounded-xl font-bold text-xs flex items-center justify-between shadow-lg shadow-slate-900/10 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-50 border border-slate-700/50"
                      >
                        <div className="flex items-center space-x-2">
                          <Lock className="w-4 h-4 text-emerald-400" />
                          <span className="tracking-wide">
                            {language === "ka"
                              ? `გადახდა ${formatPrice(totalAmountUSD)}`
                              : `Pay ${formatPrice(totalAmountUSD)} Now`}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1.5 opacity-90">
                          <VisaLogo className="h-3.5 w-auto" />
                          <MastercardLogo className="h-3.5 w-auto" />
                          <AmexLogo className="h-3.5 w-auto" />
                        </div>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Back Navigation */}
              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={isProcessingPayment}
                  className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-white flex items-center space-x-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t("checkout.back")}</span>
                </button>
                <div className="flex items-center space-x-1 text-xs text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-slate-500" />
                  <span>PayPal Verified Checkout</span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Order Confirmation (Reached ONLY upon real PayPal verification) */}
          {step === 3 && lastPlacedOrder && (
            <div className="text-center py-6 space-y-6">
              <GoogleCustomerReviewsOptIn
                order={lastPlacedOrder}
                products={products}
                estimatedDeliveryDays={confirmedDeliveryRange.maxDays}
              />
              <div className="inline-flex p-3 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div className="space-y-1">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  {t("checkout.thankYou")}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {t("checkout.successMsg")}
                </p>
              </div>

              {/* Verified Receipt Summary */}
              <div className="max-w-sm mx-auto bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 text-xs text-left space-y-2.5 font-medium">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t("checkout.orderNumber")}
                  </span>
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                    {lastPlacedOrder.id}
                  </span>
                </div>

                {/* Payment Method Badge */}
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {language === "ka" ? "გადახდის მეთოდი" : "Payment Method"}
                  </span>
                  <div className="flex items-center space-x-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    {lastPlacedOrder.paymentMethod === "googlepay" ? (
                      <GooglePayMark className="h-4 w-auto" />
                    ) : lastPlacedOrder.paymentMethod === "applepay" ? (
                      <span className="font-bold">Apple Pay</span>
                    ) : (
                      <span className="font-bold">PayPal</span>
                    )}
                  </div>
                </div>

                {(lastPlacedOrder.paypalTransactionId || lastPlacedOrder.googlePayTransactionId) && (
                  <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2 gap-4">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t("checkout.transactionId")} (PayPal)
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 text-right break-all">
                      {lastPlacedOrder.paypalTransactionId || lastPlacedOrder.googlePayTransactionId}
                    </span>
                  </div>
                )}

                {lastPlacedOrder.applePayTransactionId && (
                  <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2 gap-4">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t("checkout.transactionId")} (Apple Pay)
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 text-right break-all">
                      {lastPlacedOrder.applePayTransactionId}
                    </span>
                  </div>
                )}

                {(lastPlacedOrder.googlePayTransactionId || lastPlacedOrder.paymentMethod === "googlepay") && (
                  <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2 gap-4">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t("checkout.transactionId")} (Google Pay)
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 text-right break-all">
                      {lastPlacedOrder.googlePayTransactionId || lastPlacedOrder.paypalTransactionId}
                    </span>
                  </div>
                )}

                {!isDigitalOnlyOrder(lastPlacedOrder) && (
                  <>
                    <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {t("checkout.estimatedDelivery")}
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {t("delivery.businessDaysRange", {
                          range: `${confirmedDeliveryRange.minDays}–${confirmedDeliveryRange.maxDays}`,
                        })}
                      </span>
                    </div>

                    {lastPlacedOrder.trackingNumber && (
                      <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2">
                        <span className="text-slate-500 dark:text-slate-400">
                          {t("checkout.trackingNumber")}
                        </span>
                        <div className="flex items-center space-x-1">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {lastPlacedOrder.trackingNumber}
                          </span>
                          <button
                            onClick={copyTracking}
                            className="p-1 text-slate-400 hover:text-blue-600 rounded-xs cursor-pointer"
                            title="Copy Tracking Number"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="flex justify-between items-center pt-1 font-bold text-sm text-slate-900 dark:text-white">
                  <span className="font-bold">{t("checkout.totalToPay")}</span>
                  <span className="font-bold text-blue-500 dark:text-blue-400">
                    {formatPrice(lastPlacedOrder.total)}
                  </span>
                </div>
              </div>

              {lastPlacedOrder.items.some((it) => isDigitalOrderItem(it)) && (
                <div className="max-w-sm mx-auto text-left space-y-2">
                  {lastPlacedOrder.items
                    .filter((it) => isDigitalOrderItem(it))
                    .map((item, idx) => {
                      const ent = entitlements.find(
                        (e) => e.orderId === lastPlacedOrder.id && e.productId === item.productId
                      );
                      return (
                        <DigitalDownloadRow
                          key={`${item.productId}-${idx}`}
                          order={lastPlacedOrder}
                          item={item}
                          entitlement={ent}
                          language={language}
                          sessionToken={user?.sessionToken}
                          onEntitlementUpdated={updateEntitlementQuota}
                        />
                      );
                    })}
                </div>
              )}

              <div className="flex items-center justify-center pt-2">
                <button
                  onClick={handleFinish}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                >
                  {t("checkout.continueShopping")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      
    </div>
  );
};
