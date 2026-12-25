import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Building,
  Calendar,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  RefreshCw,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { COLLECTIONS, db } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { fetchCollection } from '../../services/firestoreService';
import { fetchSubscriptionPlans, formatDateTimeIst } from '../../services/platformService';
import { College, SubscriptionPlan, SubscriptionRecord } from '../../types/models';
import { DashboardLayout } from '../../components/Layout';
import { formatCollegeName } from '../../utils/collegeIdentity';

export function AdminDashboardPage() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';

  const [counts, setCounts] = useState({
    departments: 0,
    faculty: 0,
    students: 0,
    subjects: 0,
    classrooms: 0,
    laboratories: 0,
    assignments: 0,
    timetables: 0,
  });
  const [loading, setLoading] = useState(true);
  const [collegeMeta, setCollegeMeta] = useState<College | null>(null);
  const [latestSub, setLatestSub] = useState<SubscriptionRecord | null>(null);
  const [sharedPlans, setSharedPlans] = useState<SubscriptionPlan[]>([]);

  useEffect(() => {
    setLoading(true);
    Promise.allSettled([
      fetchCollection(COLLECTIONS.DEPARTMENTS, collegeId),
      fetchCollection(COLLECTIONS.FACULTY, collegeId),
      fetchCollection(COLLECTIONS.STUDENTS, collegeId),
      fetchCollection(COLLECTIONS.SUBJECTS, collegeId),
      fetchCollection(COLLECTIONS.CLASSROOMS, collegeId),
      fetchCollection(COLLECTIONS.LABORATORIES, collegeId),
      fetchCollection(COLLECTIONS.CLASS_ASSIGNMENTS, collegeId),
      fetchCollection(COLLECTIONS.TIMETABLES, collegeId),
      getDoc(doc(db, COLLECTIONS.COLLEGES, collegeId)),
      fetchCollection<SubscriptionRecord>(COLLECTIONS.SUBSCRIPTION_RECORDS, collegeId),
      fetchSubscriptionPlans(),
    ])
      .then((results) => {
        const pick = <T,>(i: number, fb: T): T =>
          results[i]?.status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<T>).value : fb;
        setCounts({
          departments: pick<any[]>(0, []).length,
          faculty: pick<any[]>(1, []).length,
          students: pick<any[]>(2, []).length,
          subjects: pick<any[]>(3, []).length,
          classrooms: pick<any[]>(4, []).length,
          laboratories: pick<any[]>(5, []).length,
          assignments: pick<any[]>(6, []).length,
          timetables: pick<any[]>(7, []).length,
        });

        const colSnap = results[8]?.status === 'fulfilled' ? (results[8] as PromiseFulfilledResult<any>).value : null;
        if (colSnap?.exists && colSnap.exists()) {
          setCollegeMeta({ id: colSnap.id, ...(colSnap.data() as any) });
        }

        const subs = pick<SubscriptionRecord[]>(9, []).sort(
          (a, b) => Number(b.activatedAt || 0) - Number(a.activatedAt || 0)
        );
        setLatestSub(subs[0] || null);

        const pls = pick<SubscriptionPlan[]>(10, []).filter((p) => p.active !== false);
        setSharedPlans(pls);
      })
      .finally(() => setLoading(false));
  }, [collegeId]);

  const metricCards = [
    { label: 'Departments', count: counts.departments, to: '/admin/structure', icon: <Building size={18} className="text-blue-600" /> },
    { label: 'Faculty Members', count: counts.faculty, to: '/admin/faculty', icon: <Users size={18} className="text-indigo-600" /> },
    { label: 'Students', count: counts.students, to: '/admin/students', icon: <GraduationCap size={18} className="text-emerald-600" /> },
    { label: 'Subjects', count: counts.subjects, to: '/admin/subjects', icon: <BookOpen size={18} className="text-amber-600" /> },
    { label: 'Classrooms', count: counts.classrooms, to: '/admin/rooms', icon: <Layers size={18} className="text-cyan-600" /> },
    { label: 'Laboratories', count: counts.laboratories, to: '/admin/rooms', icon: <Cpu size={18} className="text-purple-600" /> },
    { label: 'Class Mappings', count: counts.assignments, to: '/admin/class-assignments', icon: <ClipboardList size={18} className="text-rose-600" /> },
    { label: 'Timetables', count: counts.timetables, to: '/admin/timetables', icon: <Calendar size={18} className="text-teal-600" /> },
  ];

  const operationalModules = [
    { title: 'User Registration Requests', desc: 'Approve or reject new Teacher & Student accounts', to: '/admin/registrations', icon: <UserCheck size={20} /> },
    { title: 'Class Assignments & Batch Mapping', desc: 'Map Theory & Lab (B1/B2) assignments to faculty', to: '/admin/class-assignments', icon: <ClipboardList size={20} /> },
    { title: 'Published Timetables & Exports', desc: 'View, filter (ALL/B1/B2), download PDF & Excel', to: '/admin/timetables', icon: <Calendar size={20} /> },
    { title: 'Bulk Excel / CSV Import', desc: 'Import Faculty Master, Student Sections A/B, Rooms', to: '/admin/import', icon: <FileSpreadsheet size={20} /> },
    { title: 'Attendance Register & Audit', desc: 'Date-wise attendance register & anomaly audit', to: '/admin/attendance', icon: <ClipboardCheck size={20} /> },
    { title: 'Medical Attendance Claims', desc: 'Monitor student medical claims & assigned class teachers', to: '/admin/medical-claims', icon: <ClipboardCheck size={20} /> },
    { title: 'Teacher Substitution & Leaves', desc: 'AI-ranked substitute matching for faculty leaves', to: '/admin/substitution', icon: <RefreshCw size={20} /> },
    { title: 'Profile Change Approvals', desc: 'Review & apply faculty/student profile modifications', to: '/admin/profile-requests', icon: <UserCheck size={20} /> },
    { title: 'Exam & IA Scheduling', desc: 'Schedule IA-1/IA-2/IA-3 & SEE exams with conflict checks', to: '/admin/exams', icon: <CalendarClock size={20} /> },
    { title: 'Reports & Analytics', desc: 'Live utilization charts & Audit PDF export', to: '/admin/reports', icon: <BarChart3 size={20} /> },
    { title: 'Broadcast Notifications', desc: 'Dispatch institutional announcements to all users', to: '/admin/notifications', icon: <Bell size={20} /> },
  ];

  return (
    <DashboardLayout
      title={formatCollegeName(currentUser?.collegeName)}
      subtitle={`${currentUser?.name || 'Administrator'} • College Controller (${currentUser?.collegeCode || 'HKBKCE'})`}
    >
      <div className="space-y-6">
        {/* Hero AI Generator Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-campus-900 via-campus-800 to-campus-700 p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold">
              <Sparkles size={13} className="text-amber-300" />
              GENETIC SCHEDULING ENGINE + XAI AUDIT
            </div>
            <h2 className="text-2xl font-extrabold">AI Timetable Generator</h2>
            <p className="text-xs text-blue-100 max-w-2xl">
              Generate conflict-free weekly schedules with 2-hour continuous lab blocks, B1/B2 parallel lab batch rotation, full-day Friday periods, and 16 hard constraint verifications.
            </p>
          </div>
          <button
            onClick={() => navigate('/admin/generator')}
            className="px-5 py-3 rounded-xl bg-white text-campus-900 font-extrabold text-xs shadow-md hover:bg-blue-50 transition-all shrink-0 flex items-center gap-2"
          >
            <Sparkles size={16} />
            Launch AI Timetable Generator
          </button>
        </div>

        {/* Institutional Subscription & Owner Renewal Alerts */}
        {(() => {
          const planName =
            latestSub?.planName ||
            collegeMeta?.subscriptionPlanName ||
            (sharedPlans[0] ? `${sharedPlans[0].name} (${sharedPlans[0].billingCycle || 'ANNUAL'})` : 'Institutional Annual Subscription');
          const billingCycle = latestSub?.billingCycle || collegeMeta?.billingCycle || 'ANNUAL';
          const status = latestSub?.status || collegeMeta?.subscriptionStatus || 'COLLEGE_ACTIVE';
          const expiresAt = Number(latestSub?.expiresAt || collegeMeta?.subscriptionExpiresAt || 0);
          const daysLeft = expiresAt > 0 ? Math.ceil((expiresAt - Date.now()) / (24 * 60 * 60 * 1000)) : null;
          const noticeTitle = collegeMeta?.subscriptionNoticeTitle || '';
          const noticeMessage = collegeMeta?.subscriptionNoticeMessage || latestSub?.notes || '';
          const isEndingSoon =
            status === 'SUBSCRIPTION_EXPIRED' ||
            collegeMeta?.subscriptionNoticeType === 'SUBSCRIPTION_ENDING' ||
            (daysLeft !== null && daysLeft <= 30);

          return (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700">
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Institutional Subscription &amp; Plan Status
                    </h3>
                    <p className="text-xs text-slate-600">
                      <strong>{planName}</strong> • Cycle: <span className="font-bold">{billingCycle}</span>
                      {latestSub?.amountInr ? ` • ₹${latestSub.amountInr}` : ''}
                      {expiresAt > 0 ? ` • Ends On: ${formatDateTimeIst(expiresAt)}` : ''}
                      {daysLeft !== null ? ` (${daysLeft > 0 ? `${daysLeft} days left` : 'Expired'})` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                      status === 'SUBSCRIPTION_EXPIRED'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : isEndingSoon
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {status}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/notifications')}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-campus-700 hover:bg-slate-50"
                  >
                    Inbox Alerts
                  </button>
                </div>
              </div>

              {(noticeMessage || isEndingSoon) && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                    status === 'SUBSCRIPTION_EXPIRED' || collegeMeta?.subscriptionNoticeType === 'SUBSCRIPTION_ENDING'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-blue-50 border-blue-200 text-blue-950'
                  }`}
                >
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-700" />
                  <div className="space-y-0.5">
                    <p className="font-extrabold">
                      {noticeTitle || (isEndingSoon ? 'Subscription Ending Soon — Renewal Recommended' : 'Subscription Notice from Official Owner')}
                    </p>
                    <p className="leading-relaxed">
                      {noticeMessage ||
                        `Your college subscription ends on ${formatDateTimeIst(expiresAt)}. Please renew to maintain uninterrupted access.`}
                    </p>
                  </div>
                </div>
              )}

              {sharedPlans.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Shared Subscription Plans from Official Owner ({sharedPlans.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {sharedPlans.map((pl) => (
                      <div key={pl.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{pl.name}</span>
                          <span className="px-2 py-0.5 rounded bg-campus-100 text-campus-800 text-[10px] font-bold">
                            {pl.billingCycle || 'ANNUAL'}
                          </span>
                        </div>
                        <p className="text-sm font-extrabold text-emerald-700 mt-1">₹{pl.amountInr}</p>
                        {pl.description && <p className="text-[11px] text-slate-500 mt-0.5">{pl.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* 8 Live Metric Counters */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Live Institutional Overview ({loading ? 'Syncing...' : 'Firestore Connected'})
            </h3>
            <span className="text-xs text-slate-500">
              Total Venues: {counts.classrooms + counts.laboratories} • Mappings: {counts.assignments}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {metricCards.map((m) => (
              <button
                key={m.label}
                onClick={() => navigate(m.to)}
                className="bg-white p-4 rounded-xl border border-slate-200 hover:border-campus-600 hover:shadow-sm transition-all text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="p-2 rounded-lg bg-slate-50">{m.icon}</span>
                  <span className="text-2xl font-extrabold text-slate-900">
                    {loading ? '—' : m.count}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-600 mt-2.5">{m.label}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Academic Operations Grid */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Academic Operations & Management Modules
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {operationalModules.map((mod) => (
              <button
                key={mod.to}
                onClick={() => navigate(mod.to)}
                className="bg-white p-4 rounded-xl border border-slate-200 hover:border-campus-600 hover:shadow-sm transition-all text-left flex items-start gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-campus-50 text-campus-700 group-hover:bg-campus-700 group-hover:text-white transition-colors shrink-0">
                  {mod.icon}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{mod.title}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{mod.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
