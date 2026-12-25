import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  Eye,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Settings,
  Share2,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { fetchAllCollection, saveDocument } from '../../services/firestoreService';
import {
  assignOrShareSubscriptionToCollege,
  computeExpiryMsForBillingCycle,
  DEFAULT_QR_ASSET_PATH,
  fetchPaymentSettings,
  fetchSubscriptionPlans,
  formatDateTimeIst,
  OFFICIAL_UPI_ID,
  rejectCollegePayment,
  savePaymentSettings,
  saveSubscriptionPlan,
  sendCollegeSubscriptionNotice,
  shareSubscriptionPlanWithAdmins,
  verifyAndActivateCollegePayment,
} from '../../services/platformService';
import { compressImageFileToDataUrl } from '../../utils/imageUtils';
import {
  College,
  CollegePayment,
  CollegeRegistration,
  PaymentSettings,
  SubscriptionPlan,
  SubscriptionRecord,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';

function paymentBadge(status?: string) {
  const s = (status || '').toUpperCase();
  if (s === 'PAYMENT_VERIFIED' || s === 'COLLEGE_ACTIVE') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s === 'SUBMITTED_FOR_VERIFICATION') {
    return 'bg-blue-50 text-campus-800 border-blue-200';
  }
  if (s === 'PAYMENT_PENDING' || s === 'PENDING') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-red-50 text-red-700 border-red-200';
}

export function OwnerPaymentDashboardPage() {
  const { currentUser } = useAuth();
  const [tab, setTab] = useState<'VERIFICATION' | 'SUBSCRIPTIONS' | 'SETTINGS'>('VERIFICATION');
  const [payments, setPayments] = useState<CollegePayment[]>([]);
  const [registrations, setRegistrations] = useState<CollegeRegistration[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [colleges, setColleges] = useState<College[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [settings, setSettings] = useState<PaymentSettings>({
    id: 'paymentSettings',
    upiId: OFFICIAL_UPI_ID,
    upiPayeeName: 'CampusSchedulerAI',
    qrImageUrl: DEFAULT_QR_ASSET_PATH,
    defaultAmountInr: null,
    razorpayKeyId: '',
    razorpayVerifyEndpoint: '',
    cardPaymentsEnabled: false,
  });

  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [banner, setBanner] = useState('');
  const [inspecting, setInspecting] = useState<CollegePayment | null>(null);
  const [rejecting, setRejecting] = useState<CollegePayment | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [planForm, setPlanForm] = useState({
    name: '',
    billingCycle: 'ANNUAL',
    amountInr: '',
    description: '',
  });

  // Assign / Share Annual Subscription to a College Admin
  const [assignForm, setAssignForm] = useState({
    collegeId: '',
    planId: '',
    planName: 'Institutional Annual Subscription',
    billingCycle: 'ANNUAL',
    amountInr: '9999',
    validityDays: '365',
    noticeMessage: '',
  });

  // Modals for Sharing Plan OR Sending "Subscription is Ending" Notice
  const [sharingPlan, setSharingPlan] = useState<SubscriptionPlan | null>(null);
  const [shareCollegeId, setShareCollegeId] = useState('ALL_COLLEGES');
  const [shareMsg, setShareMsg] = useState('');
  const [noticeModal, setNoticeModal] = useState<{
    college: College;
    subscription?: SubscriptionRecord;
  } | null>(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeMarkExpired, setNoticeMarkExpired] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        fetchAllCollection<CollegePayment>(COLLECTIONS.COLLEGE_PAYMENTS),
        fetchAllCollection<CollegeRegistration>(COLLECTIONS.COLLEGE_REGISTRATIONS),
        fetchAllCollection<SubscriptionRecord>(COLLECTIONS.SUBSCRIPTION_RECORDS),
        fetchSubscriptionPlans(),
        fetchPaymentSettings(),
        fetchAllCollection<College>(COLLECTIONS.COLLEGES),
      ]);
      const pick = <T,>(idx: number, fallback: T): T =>
        results[idx]?.status === 'fulfilled' ? (results[idx] as PromiseFulfilledResult<T>).value : fallback;

      const pays = pick<CollegePayment[]>(0, []);
      const regs = pick<CollegeRegistration[]>(1, []);
      const subs = pick<SubscriptionRecord[]>(2, []);
      const pl = pick<SubscriptionPlan[]>(3, []);
      const cfg = pick<PaymentSettings>(4, settings);
      const cols = pick<College[]>(5, []).filter((c: any) => c?.deleted !== true);

      setPayments([...pays].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)));
      setRegistrations([...regs].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)));
      setSubscriptions([...subs].sort((a, b) => Number(b.activatedAt || 0) - Number(a.activatedAt || 0)));
      setPlans(pl);
      setSettings(cfg);
      setColleges(cols);
      if (cols.length > 0 && !assignForm.collegeId) {
        setAssignForm((prev) => ({ ...prev, collegeId: cols[0].id }));
      }
    } catch (err: any) {
      setBanner(`Failed to load payments dashboard: ${err?.message || 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleVerifyAndActivate = async (p: CollegePayment) => {
    if (!currentUser) return;
    setBusy(true);
    try {
      await verifyAndActivateCollegePayment(p, currentUser);
      setBanner(`Verified payment and activated ${p.collegeName} (${p.adminEmail}).`);
      setInspecting(null);
      loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejecting || !currentUser) return;
    setBusy(true);
    try {
      await rejectCollegePayment(rejecting, rejectReason, currentUser);
      setBanner(`Rejected payment for ${rejecting.collegeName}.`);
      setRejecting(null);
      setRejectReason('');
      loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await compressImageFileToDataUrl(file, 600, 0.9);
    setSettings((s) => ({ ...s, qrImageDataUrl: dataUrl, qrImageUrl: dataUrl }));
    setBanner('Uploaded new payment QR image preview. Click "Save Payment Settings" to publish it.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setBusy(true);
    try {
      await savePaymentSettings(settings, currentUser);
      setBanner('Payment settings, QR scanner & UPI configuration saved to Firebase.');
      loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleAddPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const amt = Number(planForm.amountInr);
    if (!planForm.name.trim() || !amt || amt <= 0) {
      setBanner('Please provide a valid plan name and positive INR amount.');
      return;
    }
    const id = `PLAN_${Date.now()}`;
    await saveSubscriptionPlan(
      {
        id,
        name: planForm.name.trim(),
        billingCycle: planForm.billingCycle.trim() || 'ANNUAL',
        amountInr: amt,
        description: planForm.description.trim(),
        active: true,
        createdAt: Date.now(),
      },
      currentUser
    );
    setPlanForm({ name: '', billingCycle: 'ANNUAL', amountInr: '', description: '' });
    setBanner(`Added subscription plan ${planForm.name.trim()} (${planForm.billingCycle}, ₹${amt}).`);
    loadAll();
  };

  const handleAssignSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !assignForm.collegeId) {
      setBanner('Please select a target college.');
      return;
    }
    const targetCollege = colleges.find((c) => c.id === assignForm.collegeId);
    if (!targetCollege) return;
    setBusy(true);
    try {
      const days = Math.max(1, Number(assignForm.validityDays) || 365);
      const expiresAt = Date.now() + days * 24 * 60 * 60 * 1000;
      await assignOrShareSubscriptionToCollege({
        college: targetCollege,
        planId: assignForm.planId,
        planName: assignForm.planName.trim() || 'Institutional Annual Subscription',
        billingCycle: assignForm.billingCycle || 'ANNUAL',
        amountInr: Number(assignForm.amountInr || 0),
        expiresAt,
        noticeMessage: assignForm.noticeMessage.trim() || undefined,
        ownerUser: currentUser,
      });
      setBanner(
        `Shared ${assignForm.planName} (${assignForm.billingCycle}) with ${targetCollege.name} and notified College Admin.`
      );
      setAssignForm((prev) => ({ ...prev, noticeMessage: '' }));
      loadAll();
    } catch (err: any) {
      setBanner(`Failed to share subscription: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const openEndingNoticeModal = (col: College, sub?: SubscriptionRecord) => {
    const expiryMs =
      sub?.expiresAt ||
      col.subscriptionExpiresAt ||
      computeExpiryMsForBillingCycle(sub?.activatedAt || col.activatedAt || Date.now(), sub?.billingCycle || col.billingCycle);
    setNoticeModal({ college: col, subscription: sub });
    setNoticeTitle(`Subscription Ending Soon: ${col.name}`);
    setNoticeBody(
      `Your ${sub?.planName || col.subscriptionPlanName || 'Annual Institutional Subscription'} for ${
        col.name
      } is ending on ${formatDateTimeIst(expiryMs)}. Please complete annual renewal via UPI (${
        settings.upiId || OFFICIAL_UPI_ID
      }) or contact Official Owner (${OFFICIAL_UPI_ID}) to prevent access interruption.`
    );
    setNoticeMarkExpired(false);
  };

  const handleSendEndingNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !noticeModal) return;
    setBusy(true);
    try {
      await sendCollegeSubscriptionNotice({
        college: noticeModal.college,
        subscription: noticeModal.subscription,
        title: noticeTitle,
        message: noticeBody,
        markExpired: noticeMarkExpired,
        ownerUser: currentUser,
      });
      setBanner(`Subscription notice sent to ${noticeModal.college.name} College Admin (Inbox + Admin Dashboard updated).`);
      setNoticeModal(null);
      loadAll();
    } catch (err: any) {
      setBanner(`Failed to dispatch notice: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSharePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !sharingPlan) return;
    setBusy(true);
    try {
      const count = await shareSubscriptionPlanWithAdmins({
        plan: sharingPlan,
        targetCollegeId: shareCollegeId,
        customMessage: shareMsg,
        ownerUser: currentUser,
      });
      setBanner(`Shared plan "${sharingPlan.name}" (${sharingPlan.billingCycle}) with ${count} college admin(s).`);
      setSharingPlan(null);
      setShareMsg('');
      loadAll();
    } catch (err: any) {
      setBanner(`Failed to share plan: ${err?.message || 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const filteredPayments = payments.filter((p) => {
    if (statusFilter === 'ALL') return true;
    return p.paymentStatus === statusFilter || p.subscriptionStatus === statusFilter;
  });

  const pendingVerificationCount = payments.filter(
    (p) => p.paymentStatus === 'SUBMITTED_FOR_VERIFICATION' || p.paymentStatus === 'PAYMENT_PENDING'
  ).length;
  const verifiedCount = payments.filter((p) => p.paymentStatus === 'PAYMENT_VERIFIED').length;

  return (
    <DashboardLayout
      title="College Payments & Subscription Management"
      subtitle="Verify QR/UPI/Card payments, activate colleges & configure official payment gateway and QR scanner"
    >
      <div className="space-y-5">
        {banner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex justify-between items-center">
            <span>{banner}</span>
            <button onClick={() => setBanner('')} className="text-emerald-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Metrics & Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500">Submitted / Pending</p>
            <p className="text-2xl font-extrabold text-amber-700 mt-1">{pendingVerificationCount}</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500">Verified Payments</p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">{verifiedCount}</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500">College Registrations</p>
            <p className="text-2xl font-extrabold text-campus-800 mt-1">{registrations.length}</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500">Active Subscriptions</p>
            <p className="text-2xl font-extrabold text-indigo-700 mt-1">
              {subscriptions.filter((s) => s.status === 'COLLEGE_ACTIVE').length}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTab('VERIFICATION')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              tab === 'VERIFICATION' ? 'bg-campus-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <CreditCard size={15} /> Payment Verification Queue ({payments.length})
          </button>
          <button
            onClick={() => setTab('SUBSCRIPTIONS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              tab === 'SUBSCRIPTIONS' ? 'bg-campus-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <RefreshCw size={15} /> Subscription History ({subscriptions.length})
          </button>
          <button
            onClick={() => setTab('SETTINGS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              tab === 'SETTINGS' ? 'bg-campus-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Settings size={15} /> Payment QR, UPI &amp; Plans Setup
          </button>
        </div>

        {tab === 'VERIFICATION' && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">Submitted College Payments</h3>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="SUBMITTED_FOR_VERIFICATION">Submitted for Verification</option>
                <option value="PAYMENT_PENDING">Payment Pending</option>
                <option value="PAYMENT_VERIFIED">Payment Verified</option>
                <option value="REJECTED">Rejected</option>
                <option value="PAYMENT_FAILED">Payment Failed</option>
              </select>
            </div>

            {loading ? (
              <p className="text-xs text-slate-500 py-8 text-center">Loading payment records...</p>
            ) : filteredPayments.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No college payment submissions found yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-600">
                    <tr>
                      <th className="p-3">College &amp; Admin</th>
                      <th className="p-3">Method &amp; UTR / Ref</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Payment / Sub Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{p.collegeName}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.adminName} ({p.adminEmail})
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">
                            {p.paymentMethod} {p.upiApp ? `(${p.upiApp})` : ''}
                          </div>
                          <div className="font-mono text-[11px] text-campus-800">
                            Ref: {p.transactionRef || p.gatewayPaymentId || 'Not submitted'}
                          </div>
                        </td>
                        <td className="p-3 font-extrabold text-slate-900">₹{p.amountInr}</td>
                        <td className="p-3 text-[11px] text-slate-500 whitespace-nowrap">
                          {formatDateTimeIst(p.createdAt)}
                        </td>
                        <td className="p-3 space-y-1">
                          <div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${paymentBadge(p.paymentStatus)}`}>
                              {p.paymentStatus}
                            </span>
                          </div>
                          <div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${paymentBadge(p.subscriptionStatus)}`}>
                              {p.subscriptionStatus}
                            </span>
                          </div>
                        </td>
                        <td className="p-3 text-right space-x-1 whitespace-nowrap">
                          <button
                            onClick={() => setInspecting(p)}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 inline-flex"
                            title="View Details & Proof"
                          >
                            <Eye size={14} />
                          </button>
                          {p.paymentStatus !== 'PAYMENT_VERIFIED' && (
                            <>
                              <button
                                onClick={() => handleVerifyAndActivate(p)}
                                disabled={busy}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 size={12} /> Verify &amp; Activate
                              </button>
                              <button
                                onClick={() => setRejecting(p)}
                                disabled={busy}
                                className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <XCircle size={12} /> Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'SUBSCRIPTIONS' && (
          <div className="space-y-5">
            {/* Assign / Share Annual Subscription to a College */}
            <form
              onSubmit={handleAssignSubscription}
              className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Share2 size={16} className="text-campus-700" /> Assign / Share Annual Subscription to College
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Share an Annual / Renewal subscription directly with a college so its College Admin immediately sees the plan, validity, and any ending message.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAssignForm((prev) => ({
                      ...prev,
                      planName: 'Institutional Annual Subscription',
                      billingCycle: 'ANNUAL',
                      validityDays: '365',
                      noticeMessage:
                        'Your Annual Institutional Subscription is active. Renewal reminder will trigger prior to expiry.',
                    }))
                  }
                  className="px-3 py-1.5 rounded-lg bg-campus-50 text-campus-800 border border-campus-200 text-[11px] font-bold hover:bg-campus-100"
                >
                  Use Annual Subscription Preset
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Target College *</label>
                  <select
                    value={assignForm.collegeId}
                    onChange={(e) => setAssignForm({ ...assignForm, collegeId: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    {colleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Billing Cycle *</label>
                  <select
                    value={assignForm.billingCycle}
                    onChange={(e) => {
                      const cyc = e.target.value;
                      const defDays =
                        cyc === 'MONTHLY' ? '30' : cyc === 'QUARTERLY' ? '90' : cyc === 'HALF_YEARLY' || cyc === 'SEMESTER' ? '180' : '365';
                      setAssignForm({ ...assignForm, billingCycle: cyc, validityDays: defDays });
                    }}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ANNUAL">Annual Subscription (1 Year)</option>
                    <option value="HALF_YEARLY">Half-Yearly (6 Months)</option>
                    <option value="QUARTERLY">Quarterly (3 Months)</option>
                    <option value="SEMESTER">Per Semester (6 Months)</option>
                    <option value="MONTHLY">Monthly (30 Days)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Plan Title *</label>
                  <input
                    type="text"
                    value={assignForm.planName}
                    onChange={(e) => setAssignForm({ ...assignForm, planName: e.target.value })}
                    placeholder="Institutional Annual Subscription"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Amount (INR) *</label>
                  <input
                    type="number"
                    min={0}
                    value={assignForm.amountInr}
                    onChange={(e) => setAssignForm({ ...assignForm, amountInr: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Validity (Days)</label>
                  <input
                    type="number"
                    min={1}
                    value={assignForm.validityDays}
                    onChange={(e) => setAssignForm({ ...assignForm, validityDays: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <input
                  type="text"
                  value={assignForm.noticeMessage}
                  onChange={(e) => setAssignForm({ ...assignForm, noticeMessage: e.target.value })}
                  placeholder="Optional message for College Admin (e.g., Your Annual Subscription ends on ... please renew)"
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Send size={14} /> {busy ? 'Sharing...' : 'Share & Notify College Admin'}
                </button>
              </div>
            </form>

            {/* College Subscriptions Directory + Expiry Alert Action */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">College Subscription History &amp; Expiry Alerts</h3>
              {subscriptions.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No subscription records yet. Use the form above to share an Annual Subscription with any college.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {subscriptions.map((sub) => {
                    const colObj = colleges.find((c) => c.id === sub.collegeId) || ({
                      id: sub.collegeId,
                      name: sub.collegeName,
                      code: 'CAMPUS',
                      address: '',
                      contactEmail: '',
                      contactPhone: '',
                      active: true,
                    } as College);
                    const expiry =
                      sub.expiresAt || computeExpiryMsForBillingCycle(sub.activatedAt, sub.billingCycle || 'ANNUAL');
                    return (
                      <div key={sub.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900">
                            {sub.collegeName} • <span className="text-campus-800">{sub.planName}</span> (
                            {sub.billingCycle || 'ANNUAL'})
                          </p>
                          <p className="text-slate-500">
                            ₹{sub.amountInr} • Activated {formatDateTimeIst(sub.activatedAt)} •{' '}
                            <strong className="text-slate-700">Ends On: {formatDateTimeIst(expiry)}</strong>
                          </p>
                          {sub.notes && <p className="text-[11px] text-amber-800 font-medium">Notice: {sub.notes}</p>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${paymentBadge(sub.status)}`}>
                            {sub.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEndingNoticeModal(colObj, sub)}
                            className="px-2.5 py-1 rounded-lg border border-indigo-200 text-indigo-800 bg-indigo-50 hover:bg-indigo-100 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Bell size={12} /> Send Subscription Ending Alert
                          </button>
                          {sub.status === 'COLLEGE_ACTIVE' && (
                            <button
                              onClick={async () => {
                                await saveDocument(COLLECTIONS.SUBSCRIPTION_RECORDS, sub.id, {
                                  status: 'SUBSCRIPTION_EXPIRED',
                                });
                                await saveDocument(COLLECTIONS.COLLEGES, sub.collegeId, {
                                  active: false,
                                  subscriptionStatus: 'SUBSCRIPTION_EXPIRED',
                                });
                                loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg border border-amber-300 text-amber-800 bg-amber-50 text-[11px] font-bold"
                            >
                              Mark Expired
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quick Alert button for Registered Colleges without a SubscriptionRecord row yet */}
              {colleges.length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-[11px] font-bold text-slate-600 mb-2">
                    Quick Action: Send Subscription / Expiry Message Directly to Any College Admin
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {colleges.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => openEndingNoticeModal(c)}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-[11px] font-semibold text-slate-700"
                      >
                        Notify {c.name} ({c.code})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'SETTINGS' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveSettings} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <QrCode size={16} className="text-campus-700" /> Official QR Scanner, UPI &amp; Card Settings
              </h3>

              <div className="flex flex-col sm:flex-row gap-4 items-center bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="w-36 h-36 bg-white rounded-xl border border-slate-200 p-2 flex items-center justify-center shrink-0">
                  {settings.qrImageDataUrl || settings.qrImageUrl ? (
                    <img
                      src={settings.qrImageDataUrl || settings.qrImageUrl}
                      alt="Official Payment QR"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400 text-center">No QR Uploaded</span>
                  )}
                </div>
                <div className="space-y-2 text-xs">
                  <p className="font-bold text-slate-800">Official Payment QR Code</p>
                  <p className="text-[11px] text-slate-500">
                    Upload or replace the PhonePe / UPI QR scanner shown on the College Subscription Payment page.
                  </p>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-campus-700 hover:bg-campus-800 text-white font-bold cursor-pointer">
                    <Upload size={14} /> Upload / Replace QR Image
                    <input type="file" accept="image/*" onChange={handleQrUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Official UPI ID</label>
                  <input
                    type="text"
                    value={settings.upiId}
                    onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Default Subscription Price (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="Configure INR amount"
                    value={settings.defaultAmountInr ?? ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        defaultAmountInr: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Card Payment Gateway (Razorpay)</span>
                  <label className="flex items-center gap-1.5 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={!!settings.cardPaymentsEnabled}
                      onChange={(e) => setSettings({ ...settings, cardPaymentsEnabled: e.target.checked })}
                    />
                    Enable Card Checkout
                  </label>
                </div>
                <input
                  type="text"
                  placeholder="Razorpay Public Key ID (e.g. rzp_live_...)"
                  value={settings.razorpayKeyId || ''}
                  onChange={(e) => setSettings({ ...settings, razorpayKeyId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="url"
                  placeholder="Server-Side Signature Verify Cloud Function URL (HTTPS)"
                  value={settings.razorpayVerifyEndpoint || ''}
                  onChange={(e) => setSettings({ ...settings, razorpayVerifyEndpoint: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <p className="text-[10px] text-slate-500">
                  Security: Never place Razorpay Secret Keys in frontend settings. Store <code>RAZORPAY_KEY_SECRET</code> only in Firebase Functions secrets/environment.
                </p>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold"
              >
                {busy ? 'Saving...' : 'Save Payment Settings'}
              </button>
            </form>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4 h-fit">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Plus size={16} className="text-campus-700" /> Configure Subscription Plans
              </h3>
              <form onSubmit={handleAddPlan} className="space-y-2.5">
                <input
                  type="text"
                  placeholder="Plan Name (e.g. Institutional Annual Access) *"
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={planForm.billingCycle}
                    onChange={(e) => setPlanForm({ ...planForm, billingCycle: e.target.value })}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ANNUAL">Annual Subscription (1 Year)</option>
                    <option value="HALF_YEARLY">Half-Yearly (6 Months)</option>
                    <option value="QUARTERLY">Quarterly (3 Months)</option>
                    <option value="SEMESTER">Per Semester</option>
                    <option value="MONTHLY">Monthly (1 Month)</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    placeholder="Amount in INR *"
                    value={planForm.amountInr}
                    onChange={(e) => setPlanForm({ ...planForm, amountInr: e.target.value })}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <input
                  type="text"
                  placeholder="Plan Description / Included Limits"
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button type="submit" className="w-full py-2 rounded-xl bg-campus-800 text-white text-xs font-bold">
                  Add Subscription Plan
                </button>
              </form>

              <div className="divide-y divide-slate-100">
                {plans.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-xl border border-amber-200">
                    No subscription plans configured yet. Configure a plan or default INR price before colleges can pay.
                  </p>
                ) : (
                  plans.map((pl) => (
                    <div key={pl.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">
                          {pl.name} — ₹{pl.amountInr} / {pl.billingCycle}
                        </p>
                        {pl.description && <p className="text-[11px] text-slate-500">{pl.description}</p>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSharingPlan(pl);
                            setShareCollegeId('ALL_COLLEGES');
                            setShareMsg(
                              `Official Owner shared the ${pl.name} (${pl.billingCycle || 'ANNUAL'} • ₹${
                                pl.amountInr
                              }). Renew or view details in your College Admin Dashboard.`
                            );
                          }}
                          className="px-2.5 py-1 rounded bg-campus-50 text-campus-800 border border-campus-200 text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <Share2 size={11} /> Share to Admin
                        </button>
                        <button
                          onClick={async () => {
                            await saveDocument(COLLECTIONS.SUBSCRIPTION_PLANS, pl.id, { active: !pl.active });
                            loadAll();
                          }}
                          className={`px-2.5 py-1 rounded text-[10px] font-bold ${
                            pl.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {pl.active ? 'ACTIVE' : 'DISABLED'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Inspect Payment Proof Modal */}
      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${paymentBadge(inspecting.paymentStatus)}`}>
                  {inspecting.paymentStatus}
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-1.5">{inspecting.collegeName}</h3>
                <p className="text-xs text-slate-500">{inspecting.adminName} • {inspecting.adminEmail}</p>
              </div>
              <button onClick={() => setInspecting(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1.5">
              <p><strong>Payment ID:</strong> <code>{inspecting.id}</code></p>
              <p><strong>Method:</strong> {inspecting.paymentMethod} {inspecting.upiApp ? `(${inspecting.upiApp})` : ''}</p>
              <p><strong>Amount:</strong> ₹{inspecting.amountInr}</p>
              <p><strong>Transaction Ref / UTR:</strong> <code>{inspecting.transactionRef || inspecting.gatewayPaymentId || 'N/A'}</code></p>
              <p><strong>Submitted At:</strong> {formatDateTimeIst(inspecting.createdAt)}</p>
              {inspecting.rejectionReason && <p className="text-red-700"><strong>Rejection Reason:</strong> {inspecting.rejectionReason}</p>}
            </div>

            {inspecting.screenshotDataUrl ? (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-700">Uploaded Payment Proof Screenshot</p>
                <img
                  src={inspecting.screenshotDataUrl}
                  alt="Payment Screenshot"
                  className="w-full max-h-72 object-contain rounded-xl border border-slate-200 bg-slate-100"
                />
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 italic">No screenshot uploaded with this submission.</p>
            )}

            {inspecting.paymentStatus !== 'PAYMENT_VERIFIED' && (
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    setRejecting(inspecting);
                    setInspecting(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-bold"
                >
                  Reject Payment
                </button>
                <button
                  onClick={() => handleVerifyAndActivate(inspecting)}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  {busy ? 'Activating...' : 'Verify Payment & Activate College'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleReject} className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-red-200 p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="text-red-600 shrink-0" size={20} />
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Reject Payment Submission</h3>
                <p className="text-xs text-slate-500">{rejecting.collegeName} • Ref: {rejecting.transactionRef || rejecting.id}</p>
              </div>
            </div>
            <textarea
              rows={3}
              placeholder="Enter reason for rejection (e.g. UTR mismatch or transaction not received) *"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejecting(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold">
                {busy ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Subscription Plan Modal */}
      {sharingPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleSharePlanSubmit} className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Share Subscription Plan to College Admin(s)</h3>
                <p className="text-xs text-slate-500">
                  {sharingPlan.name} ({sharingPlan.billingCycle} • ₹{sharingPlan.amountInr})
                </p>
              </div>
              <button type="button" onClick={() => setSharingPlan(null)} className="p-1 text-slate-400">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Recipient College Admin(s)</label>
              <select
                value={shareCollegeId}
                onChange={(e) => setShareCollegeId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL_COLLEGES">All Active Registered Colleges</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Message for College Admin</label>
              <textarea
                rows={3}
                value={shareMsg}
                onChange={(e) => setShareMsg(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSharingPlan(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
                {busy ? 'Sharing...' : 'Share & Notify College Admin'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Send "Subscription is Ending" / Renewal Notice Modal */}
      {noticeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleSendEndingNotice} className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-amber-200 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Send Subscription / Ending Notice</h3>
                <p className="text-xs text-slate-500">Target: {noticeModal.college.name} (College Admin)</p>
              </div>
              <button type="button" onClick={() => setNoticeModal(null)} className="p-1 text-slate-400">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Alert Title *</label>
              <input
                type="text"
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Subscription Ending Message *</label>
              <textarea
                rows={4}
                value={noticeBody}
                onChange={(e) => setNoticeBody(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={noticeMarkExpired}
                onChange={(e) => setNoticeMarkExpired(e.target.checked)}
              />
              Also mark college subscription status as Expired right now
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNoticeModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold">
                {busy ? 'Sending...' : 'Send to College Admin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
