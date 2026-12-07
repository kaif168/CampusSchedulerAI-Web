import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  QrCode,
  ShieldAlert,
  Smartphone,
  Upload,
} from 'lucide-react';
import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import { doc, getFirestore, setDoc } from 'firebase/firestore';
import { COLLECTIONS, getSecondaryAuth } from '../../config/firebase';
import { fetchAllCollection } from '../../services/firestoreService';
import {
  fetchPaymentSettings,
  fetchSubscriptionPlans,
  OFFICIAL_CONTACT_PHONE,
  OFFICIAL_UPI_ID,
} from '../../services/platformService';
import { compressImageFileToDataUrl } from '../../utils/imageUtils';
import {
  College,
  CollegePayment,
  CollegeRegistration,
  PaymentSettings,
  SubscriptionPlan,
} from '../../types/models';

export function CollegeRegisterWorkflow({ embedded = false }: { embedded?: boolean }) {
  const [step, setStep] = useState<'DETAILS' | 'PAYMENT' | 'SUBMITTED'>('DETAILS');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [existingColleges, setExistingColleges] = useState<College[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  const [form, setForm] = useState({
    collegeName: '',
    collegeCode: '',
    collegeEmail: '',
    collegePhone: '',
    collegeAddress: '',
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    adminPassword: '',
    adminConfirmPassword: '',
    selectedPlanId: '',
  });

  const [paymentMethod, setPaymentMethod] = useState<'QR_SCANNER' | 'UPI_APP' | 'CARD_GATEWAY'>('QR_SCANNER');
  const [upiApp, setUpiApp] = useState<'PhonePe' | 'Google Pay' | 'Paytm' | 'Other UPI App' | ''>('');
  const [transactionRef, setTransactionRef] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [upiLinkOpened, setUpiLinkOpened] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<CollegeRegistration | null>(null);

  useEffect(() => {
    Promise.all([
      fetchSubscriptionPlans(),
      fetchPaymentSettings(),
      fetchAllCollection<College>(COLLECTIONS.COLLEGES),
    ])
      .then(([pl, cfg, cols]) => {
        const activePlans = pl.filter((p) => p.active);
        setPlans(activePlans);
        setSettings(cfg);
        setExistingColleges(cols);
        if (activePlans.length > 0) {
          setForm((prev) => ({ ...prev, selectedPlanId: activePlans[0].id }));
        }
      })
      .finally(() => setLoadingInit(false));
  }, []);

  const selectedPlan = plans.find((p) => p.id === form.selectedPlanId);
  const configuredAmount = selectedPlan?.amountInr || settings?.defaultAmountInr || null;
  const officialUpi = settings?.upiId || OFFICIAL_UPI_ID;
  const officialQr = settings?.qrImageDataUrl || settings?.qrImageUrl || '';

  const handleProceedToPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const code = form.collegeCode.trim().toUpperCase();
    const nameLower = form.collegeName.trim().toLowerCase();
    const adminEmailLower = form.adminEmail.trim().toLowerCase();

    if (!form.collegeName.trim() || !code || !form.adminName.trim() || !adminEmailLower) {
      setError('Please complete all required College and Authorized Admin fields.');
      return;
    }
    if (form.adminPassword.length < 6) {
      setError('Administrator password must be at least 6 characters.');
      return;
    }
    if (form.adminPassword !== form.adminConfirmPassword) {
      setError('Administrator password and confirm password do not match.');
      return;
    }

    const dupCol = existingColleges.find(
      (c) =>
        (c.name || '').trim().toLowerCase() === nameLower ||
        (c.code || '').trim().toUpperCase() === code
    );
    if (dupCol) {
      setError(`College "${dupCol.name}" (${dupCol.code}) is already registered. Avoid creating duplicates.`);
      return;
    }

    const dupAdminCollege = existingColleges.find(
      (c: any) =>
        (c.adminEmail || '').trim().toLowerCase() === adminEmailLower ||
        (c.contactEmail || '').trim().toLowerCase() === adminEmailLower
    );
    if (dupAdminCollege) {
      setError('This Admin Email already exists in CampusSchedulerAI. Please sign in or use a different institutional email.');
      return;
    }

    setStep('PAYMENT');
  };

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(officialUpi);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2500);
    } catch {
      // Clipboard blocked in some non-focused frames
    }
  };

  const handleOpenUpiApp = (appName: 'PhonePe' | 'Google Pay' | 'Paytm' | 'Other UPI App') => {
    setUpiApp(appName);
    setUpiLinkOpened(true);
    if (!configuredAmount) return;

    const ref = `CSAI${Date.now()}`;
    const commonParams = `pa=${encodeURIComponent(officialUpi)}&pn=${encodeURIComponent(
      settings?.upiPayeeName || 'CampusSchedulerAI'
    )}&am=${encodeURIComponent(String(configuredAmount))}&cu=INR&tr=${encodeURIComponent(ref)}&tn=${encodeURIComponent(
      `CampusSchedulerAI ${form.collegeCode.trim().toUpperCase()}`
    )}`;

    let deepLink = `upi://pay?${commonParams}`;
    if (appName === 'PhonePe') {
      deepLink = `phonepe://pay?${commonParams}`;
    } else if (appName === 'Google Pay') {
      deepLink = `tez://upi/pay?${commonParams}`;
    } else if (appName === 'Paytm') {
      deepLink = `paytmmp://pay?${commonParams}`;
    }

    window.location.href = deepLink;
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 720, 0.85);
      setScreenshotDataUrl(dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Unable to process payment screenshot.');
    }
  };

  const submitRegistrationRecord = async (opts: {
    method: 'QR_SCANNER' | 'UPI_APP' | 'CARD_GATEWAY';
    refCode: string;
    paymentStatus: CollegePayment['paymentStatus'];
    subStatus: CollegePayment['subscriptionStatus'];
    gatewayPaymentId?: string;
    gatewayOrderId?: string;
  }) => {
    const now = Date.now();
    const collegeId = `COLLEGE_${now}`;
    const regId = `REG_${now}`;
    const payId = `PAY_${now}`;
    const adminEmailLower = form.adminEmail.trim().toLowerCase();

    // Provision pending College Admin Firebase Auth account via secondaryAuth and keep it signed in for the registration writes
    const secAuth = getSecondaryAuth('CollegeRegistrationAuth');
    const regDb = getFirestore(secAuth.app);
    let adminUid = `UID_ADMIN_${now}`;
    try {
      const cred = await createUserWithEmailAndPassword(secAuth, adminEmailLower, form.adminPassword);
      adminUid = cred.user.uid;
      await sendEmailVerification(cred.user).catch(() => {});
    } catch (err: any) {
      await signOut(secAuth).catch(() => {});
      if (err?.code === 'auth/email-already-in-use') {
        throw new Error('Admin email is already registered in Firebase Authentication. Sign in instead.');
      }
      throw err;
    }

    // College stays pending (active = false) until Official Owner verifies & approves
    const isVerified = false;
    const pendingSubStatus: CollegePayment['subscriptionStatus'] = 'SUBMITTED_FOR_VERIFICATION';
    const pendingPayStatus: CollegePayment['paymentStatus'] =
      opts.method === 'CARD_GATEWAY' ? 'SUBMITTED_FOR_VERIFICATION' : opts.paymentStatus;

    try {
      await setDoc(doc(regDb, COLLECTIONS.COLLEGES, collegeId), {
        id: collegeId,
        name: form.collegeName.trim(),
        code: form.collegeCode.trim().toUpperCase(),
        address: form.collegeAddress.trim(),
        contactEmail: form.collegeEmail.trim().toLowerCase(),
        contactPhone: form.collegePhone.trim(),
        active: isVerified,
        subscriptionStatus: pendingSubStatus,
        subscriptionPlanId: selectedPlan?.id || '',
        subscriptionPlanName: selectedPlan?.name || 'Institutional Subscription',
        adminUid,
        adminName: form.adminName.trim(),
        adminEmail: adminEmailLower,
        createdAt: now,
      });

      await setDoc(doc(regDb, COLLECTIONS.USERS, adminUid), {
        uid: adminUid,
        name: form.adminName.trim(),
        email: adminEmailLower,
        role: 'COLLEGE_ADMIN',
        collegeId,
        collegeName: form.collegeName.trim(),
        departmentId: 'DEP_CSE',
        departmentName: 'Administration',
        phone: form.adminPhone.trim(),
        active: isVerified,
        accountStatus: 'PENDING',
        approvalStatus: 'pending',
        subscriptionStatus: pendingSubStatus,
        createdAt: now,
      });

      const regDoc: CollegeRegistration = {
        id: regId,
        collegeId,
        collegeName: form.collegeName.trim(),
        collegeCode: form.collegeCode.trim().toUpperCase(),
        collegeEmail: form.collegeEmail.trim().toLowerCase(),
        collegePhone: form.collegePhone.trim(),
        collegeAddress: form.collegeAddress.trim(),
        adminUid,
        adminName: form.adminName.trim(),
        adminEmail: adminEmailLower,
        adminPhone: form.adminPhone.trim(),
        planId: selectedPlan?.id,
        planName: selectedPlan?.name || 'Institutional Access',
        amountInr: Number(configuredAmount),
        paymentId: payId,
        paymentMethod: opts.method,
        upiApp: upiApp || undefined,
        transactionRef: opts.refCode,
        paymentStatus: pendingPayStatus,
        subscriptionStatus: pendingSubStatus,
        createdAt: now,
      };

      const payDoc: CollegePayment = {
        id: payId,
        registrationId: regId,
        collegeId,
        collegeName: form.collegeName.trim(),
        adminName: form.adminName.trim(),
        adminEmail: adminEmailLower,
        planId: selectedPlan?.id,
        planName: selectedPlan?.name || 'Institutional Access',
        amountInr: Number(configuredAmount),
        paymentMethod: opts.method,
        upiId: opts.method !== 'CARD_GATEWAY' ? officialUpi : undefined,
        upiApp: upiApp || undefined,
        transactionRef: opts.refCode,
        screenshotDataUrl: screenshotDataUrl || undefined,
        gatewayPaymentId: opts.gatewayPaymentId,
        gatewayOrderId: opts.gatewayOrderId,
        gatewaySignatureVerified: opts.paymentStatus === 'PAYMENT_VERIFIED',
        paymentStatus: pendingPayStatus,
        subscriptionStatus: pendingSubStatus,
        createdAt: now,
      };

      await Promise.all([
        setDoc(doc(regDb, COLLECTIONS.COLLEGE_REGISTRATIONS, regId), regDoc),
        setDoc(doc(regDb, COLLECTIONS.COLLEGE_PAYMENTS, payId), payDoc),
        setDoc(doc(regDb, COLLECTIONS.NOTIFICATIONS, `NOTIF_REG_${now}`), {
          id: `NOTIF_REG_${now}`,
          collegeId: 'GLOBAL',
          title: 'New College Subscription Payment Submitted',
          message: `${form.collegeName.trim()} (${form.collegeCode.trim().toUpperCase()}) submitted ₹${configuredAmount} via ${opts.method} (Ref: ${opts.refCode}). Pending Owner verification.`,
          type: 'IMPORTANT',
          category: 'IMPORTANT',
          recipientRole: 'OFFICIAL_OWNER',
          targetRoles: ['OFFICIAL_OWNER'],
          senderRole: 'SYSTEM',
          timestamp: String(now),
          createdAt: now,
        }),
      ]);

      setSubmittedRecord(regDoc);
      setStep('SUBMITTED');
    } finally {
      await signOut(secAuth).catch(() => {});
    }
  };

  const handleManualPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!configuredAmount) {
      setError('Subscription pricing has not been configured by the Platform Owner yet.');
      return;
    }
    if (paymentMethod === 'QR_SCANNER' && !officialQr) {
      setError('Official payment QR code has not been uploaded by the Platform Owner yet.');
      return;
    }
    if (!transactionRef.trim() || transactionRef.trim().length < 6) {
      setError('Please enter a valid Transaction Reference / UTR number (minimum 6 characters).');
      return;
    }

    setSubmitting(true);
    try {
      await submitRegistrationRecord({
        method: paymentMethod,
        refCode: transactionRef.trim(),
        paymentStatus: 'SUBMITTED_FOR_VERIFICATION',
        subStatus: 'SUBMITTED_FOR_VERIFICATION',
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to submit college registration and payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCardGatewayCheckout = async () => {
    setError('');
    if (!configuredAmount) {
      setError('Subscription pricing is not configured yet.');
      return;
    }
    if (!settings?.cardPaymentsEnabled || !settings?.razorpayKeyId || !settings?.razorpayVerifyEndpoint) {
      setError('Card payments require Razorpay Merchant Key ID and server-side signature verification configured by the Platform Owner.');
      return;
    }

    setSubmitting(true);
    try {
      // Load Razorpay Checkout script dynamically
      if (!(window as any).Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://checkout.razorpay.com/v1/checkout.js';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('Failed to load Razorpay Checkout script.'));
          document.body.appendChild(s);
        });
      }

      const rzp = new (window as any).Razorpay({
        key: settings.razorpayKeyId,
        amount: Math.round(Number(configuredAmount) * 100),
        currency: 'INR',
        name: 'CampusSchedulerAI',
        description: `College Subscription — ${form.collegeName}`,
        prefill: {
          name: form.adminName,
          email: form.adminEmail,
          contact: form.adminPhone,
        },
        handler: async (resp: any) => {
          try {
            const verifyRes = await fetch(settings.razorpayVerifyEndpoint!, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(resp),
            });
            const verifyJson = await verifyRes.json();
            if (!verifyRes.ok || !verifyJson.verified) {
              throw new Error(verifyJson.error || 'Server-side card signature verification failed.');
            }
            await submitRegistrationRecord({
              method: 'CARD_GATEWAY',
              refCode: resp.razorpay_payment_id,
              paymentStatus: 'PAYMENT_VERIFIED',
              subStatus: 'COLLEGE_ACTIVE',
              gatewayPaymentId: resp.razorpay_payment_id,
              gatewayOrderId: resp.razorpay_order_id,
            });
          } catch (err: any) {
            setError(err?.message || 'Card verification failed.');
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
      });
      rzp.open();
    } catch (err: any) {
      setError(err?.message || 'Unable to launch card checkout.');
      setSubmitting(false);
    }
  };

  const cardBody = (
    <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8 space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-campus-50 text-campus-800 border border-campus-200">
              <Building2 size={12} /> Institutional Onboarding &amp; Subscription
            </span>
            <h1 className="text-2xl font-extrabold text-slate-900 mt-2">
              Register College / Get Institutional Access
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Platform subscription is for the college institution (not individual teachers or students). Full dashboard access activates after payment verification.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <ShieldAlert size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loadingInit ? (
            <p className="text-xs text-slate-500 py-8 text-center">Loading subscription plans &amp; payment configuration...</p>
          ) : step === 'DETAILS' ? (
            <form onSubmit={handleProceedToPayment} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-campus-800 mb-2">
                    1. Institution Details
                  </h2>
                </div>
                <input type="text" placeholder="College Name *" value={form.collegeName} onChange={(e) => setForm({ ...form, collegeName: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="text" placeholder="College Code (e.g. HKBKCE) *" value={form.collegeCode} onChange={(e) => setForm({ ...form, collegeCode: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="email" placeholder="Official College Email *" value={form.collegeEmail} onChange={(e) => setForm({ ...form, collegeEmail: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="tel" placeholder="College Contact Number *" value={form.collegePhone} onChange={(e) => setForm({ ...form, collegePhone: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="text" placeholder="Full Campus Address *" value={form.collegeAddress} onChange={(e) => setForm({ ...form, collegeAddress: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl sm:col-span-2" required />

                <div className="sm:col-span-2 pt-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-campus-800 mb-2">
                    2. Authorized College Administrator
                  </h2>
                </div>
                <input type="text" placeholder="Authorized Admin Full Name *" value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="email" placeholder="Admin Login Email *" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="tel" placeholder="Admin Contact Number *" value={form.adminPhone} onChange={(e) => setForm({ ...form, adminPhone: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="password" placeholder="Create Admin Password (min 6 chars) *" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl" required />
                <input type="password" placeholder="Confirm Admin Password *" value={form.adminConfirmPassword} onChange={(e) => setForm({ ...form, adminConfirmPassword: e.target.value })} className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl sm:col-span-2" required />
              </div>

              <div className="p-4 rounded-xl bg-campus-50 border border-campus-200 space-y-2">
                <h3 className="text-xs font-bold text-slate-900">3. Subscription Plan</h3>
                {plans.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {plans.map((pl) => (
                      <label
                        key={pl.id}
                        className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 ${
                          form.selectedPlanId === pl.id
                            ? 'bg-white border-campus-700 ring-2 ring-campus-200'
                            : 'bg-white/70 border-slate-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="plan"
                          checked={form.selectedPlanId === pl.id}
                          onChange={() => setForm({ ...form, selectedPlanId: pl.id })}
                          className="mt-1"
                        />
                        <div className="text-xs">
                          <p className="font-bold text-slate-900">{pl.name} — ₹{pl.amountInr}</p>
                          <p className="text-[11px] text-slate-500">{pl.billingCycle} • {pl.description || 'Full institutional access'}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : configuredAmount ? (
                  <p className="text-xs font-semibold text-campus-900">
                    Institutional Access Subscription Fee: <strong>₹{configuredAmount}</strong>
                  </p>
                ) : (
                  <div className="text-xs text-amber-800 bg-amber-50 p-3 rounded-lg border border-amber-200">
                    Subscription pricing has not been configured by the Platform Owner yet. Please contact the Official Owner at{' '}
                    <a href={`tel:${OFFICIAL_CONTACT_PHONE}`} className="font-bold underline">{OFFICIAL_CONTACT_PHONE}</a> to configure pricing before payment.
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-sm font-bold shadow-sm"
              >
                Continue to Subscription Payment
              </button>
            </form>
          ) : step === 'PAYMENT' ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-slate-900">{form.collegeName} ({form.collegeCode.toUpperCase()})</p>
                  <p className="text-slate-500">Admin: {form.adminName} ({form.adminEmail})</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">Payable Amount</p>
                  <p className="text-xl font-extrabold text-campus-800">
                    {configuredAmount ? `₹${configuredAmount}` : 'Not Configured'}
                  </p>
                </div>
              </div>

              {!configuredAmount ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                  <p className="font-bold">Subscription Price Not Configured</p>
                  <p>
                    The Platform Owner has not configured a subscription amount yet. Payment cannot proceed until pricing is set in Owner Payment Settings. Support: <a href={`tel:${OFFICIAL_CONTACT_PHONE}`} className="font-bold underline">{OFFICIAL_CONTACT_PHONE}</a>.
                  </p>
                  <button onClick={() => setStep('DETAILS')} className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-bold">
                    Back
                  </button>
                </div>
              ) : (
                <>
                  {/* Method Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'QR_SCANNER', label: 'QR Code / Scanner', icon: <QrCode size={18} /> },
                      { id: 'UPI_APP', label: 'UPI ID Payment', icon: <Smartphone size={18} /> },
                      { id: 'CARD_GATEWAY', label: 'Debit / Credit Card', icon: <CreditCard size={18} /> },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id as any)}
                        className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2.5 transition-all ${
                          paymentMethod === m.id
                            ? 'bg-campus-700 text-white border-campus-700 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {m.icon}
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>

                  {paymentMethod === 'QR_SCANNER' && (
                    <form onSubmit={handleManualPaymentSubmit} className="p-5 rounded-2xl border border-slate-200 space-y-4">
                      <div className="flex flex-col md:flex-row gap-6 items-center">
                        <div className="w-56 h-56 rounded-2xl border border-slate-200 bg-white p-3 flex items-center justify-center shrink-0 shadow-sm">
                          {officialQr ? (
                            <img src={officialQr} alt="Official CampusSchedulerAI Payment QR" className="w-full h-full object-contain" />
                          ) : (
                            <p className="text-xs text-amber-800 text-center">
                              Official QR Code has not been uploaded by the Platform Owner yet.
                            </p>
                          )}
                        </div>
                        <div className="space-y-2 text-xs text-slate-700">
                          <h3 className="text-sm font-extrabold text-slate-900">Scan &amp; Pay ₹{configuredAmount}</h3>
                          <ol className="list-decimal pl-4 space-y-1">
                            <li>Open PhonePe, Google Pay, Paytm, or any UPI app on your phone.</li>
                            <li>Scan the official CampusSchedulerAI QR code shown on the left.</li>
                            <li>Pay exactly <strong>₹{configuredAmount}</strong> and note the 12-digit UTR / Transaction ID.</li>
                            <li>Enter your UTR / Reference below and optionally upload the screenshot for Owner verification.</li>
                          </ol>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        <input
                          type="text"
                          placeholder="Transaction Reference / UTR Number *"
                          value={transactionRef}
                          onChange={(e) => setTransactionRef(e.target.value)}
                          className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl font-mono"
                          required
                        />
                        <label className="px-3.5 py-2.5 text-xs border border-dashed border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:bg-slate-50">
                          <span className="truncate text-slate-600">
                            {screenshotDataUrl ? 'Payment Screenshot Attached ✓' : 'Optional: Upload Payment Screenshot'}
                          </span>
                          <Upload size={15} className="text-campus-700 shrink-0" />
                          <input type="file" accept="image/*" onChange={handleScreenshotUpload} className="hidden" />
                        </label>
                      </div>

                      <div className="flex justify-between gap-3">
                        <button type="button" onClick={() => setStep('DETAILS')} className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold">
                          Back
                        </button>
                        <button type="submit" disabled={submitting} className="flex-1 py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold">
                          {submitting ? 'Submitting...' : 'Submit Payment for Owner Verification'}
                        </button>
                      </div>
                    </form>
                  )}

                  {paymentMethod === 'UPI_APP' && (
                    <form onSubmit={handleManualPaymentSubmit} className="p-5 rounded-2xl border border-slate-200 space-y-4">
                      <div className="p-4 rounded-xl bg-campus-50 border border-campus-200 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-bold text-slate-500">Official CampusSchedulerAI UPI ID</p>
                          <p className="text-lg font-mono font-extrabold text-campus-900">{officialUpi}</p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyUpi}
                          className="px-3.5 py-2 rounded-xl bg-white border border-campus-300 text-xs font-bold text-campus-800 inline-flex items-center gap-1.5"
                        >
                          {copiedUpi ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                          {copiedUpi ? 'Copied UPI ID!' : 'Copy UPI ID'}
                        </button>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-900">Which UPI application would you like to use?</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {(['PhonePe', 'Google Pay', 'Paytm', 'Other UPI App'] as const).map((appOpt) => (
                            <button
                              key={appOpt}
                              type="button"
                              onClick={() => handleOpenUpiApp(appOpt)}
                              className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                                upiApp === appOpt
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <span>{appOpt}</span>
                              <ExternalLink size={12} />
                            </button>
                          ))}
                        </div>
                        {upiLinkOpened && (
                          <p className="text-[11px] text-campus-800 bg-blue-50 p-2.5 rounded-lg border border-blue-200">
                            UPI payment intent launched for <strong>{upiApp}</strong> ({officialUpi}, ₹{configuredAmount}). On desktop browsers that do not support UPI deep links, copy <code>{officialUpi}</code> or scan the QR code on mobile, then submit your UTR below.
                          </p>
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        Important: Returning from PhonePe, Google Pay, or Paytm does not automatically activate your college. Enter the completed UTR / Transaction Reference below for Official Owner verification.
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Transaction Reference / UTR Number *"
                          value={transactionRef}
                          onChange={(e) => setTransactionRef(e.target.value)}
                          className="px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl font-mono"
                          required
                        />
                        <label className="px-3.5 py-2.5 text-xs border border-dashed border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:bg-slate-50">
                          <span className="truncate text-slate-600">
                            {screenshotDataUrl ? 'Payment Screenshot Attached ✓' : 'Optional: Upload Payment Screenshot'}
                          </span>
                          <Upload size={15} className="text-campus-700 shrink-0" />
                          <input type="file" accept="image/*" onChange={handleScreenshotUpload} className="hidden" />
                        </label>
                      </div>

                      <div className="flex justify-between gap-3">
                        <button type="button" onClick={() => setStep('DETAILS')} className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold">
                          Back
                        </button>
                        <button type="submit" disabled={submitting} className="flex-1 py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold">
                          {submitting ? 'Submitting...' : 'Submit UPI Payment for Verification'}
                        </button>
                      </div>
                    </form>
                  )}

                  {paymentMethod === 'CARD_GATEWAY' && (
                    <div className="p-5 rounded-2xl border border-slate-200 space-y-4">
                      {!settings?.cardPaymentsEnabled || !settings?.razorpayKeyId || !settings?.razorpayVerifyEndpoint ? (
                        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                          <p className="font-bold">Debit / Credit Card Gateway Not Yet Configured</p>
                          <p>
                            Online card payments require Razorpay Merchant Key ID (<code>razorpayKeyId</code>) and a server-side Cloud Function signature verification endpoint (using <code>RAZORPAY_KEY_SECRET</code>) configured by the Platform Owner. CampusSchedulerAI never collects raw card numbers, CVV, or PIN directly.
                          </p>
                          <p className="font-semibold">
                            Please select <strong>QR Code / Scanner</strong> or <strong>UPI ID Payment (<code>{officialUpi}</code>)</strong> to complete your subscription payment.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3 text-xs">
                          <p className="text-slate-700">
                            You will be redirected to secure hosted Razorpay Checkout for <strong>₹{configuredAmount}</strong>. Payment signature is verified server-side before activation.
                          </p>
                          <button
                            type="button"
                            onClick={handleCardGatewayCheckout}
                            disabled={submitting}
                            className="w-full py-3 rounded-xl bg-campus-700 hover:bg-campus-800 text-white font-bold"
                          >
                            {submitting ? 'Opening Secure Gateway...' : `Pay ₹${configuredAmount} via Razorpay`}
                          </button>
                        </div>
                      )}
                      <button type="button" onClick={() => setStep('DETAILS')} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">
                        Back
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="text-emerald-600" size={28} />
                <div>
                  <h2 className="text-lg font-extrabold text-emerald-900">
                    Registration &amp; Payment Submitted for Verification
                  </h2>
                  <p className="text-xs text-emerald-800">
                    Status: <strong>{submittedRecord?.paymentStatus}</strong>
                  </p>
                </div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-emerald-200 text-xs space-y-1.5 text-slate-700">
                <p><strong>College:</strong> {submittedRecord?.collegeName} ({submittedRecord?.collegeCode})</p>
                <p><strong>Admin Email:</strong> {submittedRecord?.adminEmail}</p>
                <p><strong>Payment Method:</strong> {submittedRecord?.paymentMethod}</p>
                <p><strong>Amount:</strong> ₹{submittedRecord?.amountInr}</p>
                <p><strong>Transaction Ref / UTR:</strong> <code>{submittedRecord?.transactionRef}</code></p>
                <p><strong>Registration ID:</strong> <code>{submittedRecord?.id}</code></p>
              </div>
              <p className="text-xs text-slate-700">
                Once the Official Owner verifies your payment, your college and Admin account will be activated automatically. For urgent verification, call{' '}
                <a href={`tel:${OFFICIAL_CONTACT_PHONE}`} className="font-bold text-campus-700 underline">{OFFICIAL_CONTACT_PHONE}</a>.
              </p>
              <Link to="/login" className="inline-block px-5 py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
                Return to Portal Sign In
              </Link>
            </div>
          )}
        </div>
  );

  if (embedded) {
    return cardBody;
  }

  return (
    <div className="min-h-screen bg-campus-50 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-bold text-campus-700 hover:underline">
            <ArrowLeft size={15} /> Back to Portal Sign In
          </Link>
          <div className="flex items-center gap-2">
            <img src="/assets/campusscheduler_logo.png" alt="CampusSchedulerAI" className="w-8 h-8 object-contain" />
            <span className="text-sm font-extrabold text-slate-900">CampusSchedulerAI</span>
          </div>
        </div>
        {cardBody}
      </div>
    </div>
  );
}

export function CollegeRegisterPage() {
  return <CollegeRegisterWorkflow embedded={false} />;
}
