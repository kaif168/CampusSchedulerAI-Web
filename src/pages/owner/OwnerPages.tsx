import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Building2,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  KeyRound,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  fetchAllCollection,
  saveDocument,
  updateDocument,
} from '../../services/firestoreService';
import {
  formatDateTimeIst,
  fetchProfileChangeRequestsForOwner,
  logOwnerAudit,
  publishOwnerAnnouncement,
  PublishAnnouncementInput,
  reviewProfileChangeRequest,
} from '../../services/platformService';
import {
  Announcement,
  College,
  CollegePayment,
  CollegeRegistration,
  Faculty,
  OwnerAuditLog,
  PlatformUpdate,
  ProfileChangeRequest,
  Student,
  Timetable,
  User,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';

export function OwnerDashboardPage() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    colleges: 0,
    admins: 0,
    teachers: 0,
    students: 0,
    activeUsers: 0,
    deactivatedUsers: 0,
    pendingRegistrations: 0,
    activeSubscriptions: 0,
    pendingPayments: 0,
    timetables: 0,
    owners: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadOverview = async () => {
    setLoading(true);
    setLoadError('');
    const safeStr = (v: unknown) => (v == null ? '' : String(v).trim());

    try {
      const results = await Promise.allSettled([
        fetchAllCollection<College>(COLLECTIONS.COLLEGES),
        fetchAllCollection<User>(COLLECTIONS.USERS),
        fetchAllCollection<Faculty>(COLLECTIONS.FACULTY),
        fetchAllCollection<Student>(COLLECTIONS.STUDENTS),
        fetchAllCollection<Timetable>(COLLECTIONS.TIMETABLES),
        fetchAllCollection<any>(COLLECTIONS.OFFICIAL_OWNERS),
        fetchAllCollection<CollegeRegistration>(COLLECTIONS.COLLEGE_REGISTRATIONS),
        fetchAllCollection<CollegePayment>(COLLECTIONS.COLLEGE_PAYMENTS),
      ]);

      const labels = [
        COLLECTIONS.COLLEGES,
        COLLECTIONS.USERS,
        COLLECTIONS.FACULTY,
        COLLECTIONS.STUDENTS,
        COLLECTIONS.TIMETABLES,
        COLLECTIONS.OFFICIAL_OWNERS,
        COLLECTIONS.COLLEGE_REGISTRATIONS,
        COLLECTIONS.COLLEGE_PAYMENTS,
      ];
      const failed: string[] = [];
      results.forEach((r, idx) => {
        if (r.status === 'rejected') {
          failed.push(`${labels[idx]} (${r.reason?.message || 'load error'})`);
        }
      });
      if (failed.length > 0) {
        setLoadError(`Partial telemetry error on: ${failed.join(', ')}`);
      }

      const pick = <T,>(idx: number): T[] =>
        results[idx]?.status === 'fulfilled' ? ((results[idx] as PromiseFulfilledResult<T[]>).value || []) : [];

      const cols = pick<College>(0).filter((c: any) => c?.deleted !== true);
      const users = pick<User>(1);
      const faculty = pick<Faculty>(2);
      const students = pick<Student>(3);
      const tts = pick<Timetable>(4);
      const owners = pick<any>(5);
      const regs = pick<CollegeRegistration>(6);
      const payments = pick<CollegePayment>(7);

      const adminsList = users.filter((u) => {
        const r = safeStr(u?.role).toUpperCase();
        return r === 'COLLEGE_ADMIN' || r === 'ADMIN' || r === 'HOD';
      });

      // Deduplicate teachers & students across master collections + users collection
      const teacherKeys = new Set<string>();
      faculty.forEach((f, idx) => {
        const k = safeStr(f?.email).toLowerCase() || safeStr(f?.id) || safeStr(f?.uid) || `F_${idx}`;
        teacherKeys.add(k);
      });
      users
        .filter((u) => ['TEACHER', 'FACULTY'].includes(safeStr(u?.role).toUpperCase()))
        .forEach((u, idx) => {
          const k = safeStr(u?.email).toLowerCase() || safeStr(u?.uid) || safeStr((u as any)?.id) || `UT_${idx}`;
          teacherKeys.add(k);
        });

      const studentKeys = new Set<string>();
      students.forEach((s, idx) => {
        const k =
          safeStr(s?.email).toLowerCase() ||
          safeStr(s?.usn).toLowerCase() ||
          safeStr(s?.id) ||
          safeStr(s?.uid) ||
          `S_${idx}`;
        studentKeys.add(k);
      });
      users
        .filter((u) => safeStr(u?.role).toUpperCase() === 'STUDENT')
        .forEach((u, idx) => {
          const k = safeStr(u?.email).toLowerCase() || safeStr(u?.uid) || safeStr((u as any)?.id) || `US_${idx}`;
          studentKeys.add(k);
        });

      // Active vs Deactivated across users + master faculty/students (deduplicated per email/identity)
      const activeKeys = new Set<string>();
      const deactivatedKeys = new Set<string>();
      const trackRecord = (rec: any, key: string) => {
        if (!key) return;
        const st = safeStr(rec?.accountStatus || rec?.status).toUpperCase();
        if (rec?.active === false || st === 'DEACTIVATED' || st === 'ARCHIVED' || rec?.deleted === true) {
          deactivatedKeys.add(key);
          activeKeys.delete(key);
        } else if (!deactivatedKeys.has(key)) {
          activeKeys.add(key);
        }
      };
      faculty.forEach((f, idx) =>
        trackRecord(f, safeStr(f?.email).toLowerCase() || safeStr(f?.uid) || safeStr(f?.id) || `F_${idx}`)
      );
      students.forEach((s, idx) =>
        trackRecord(s, safeStr(s?.email).toLowerCase() || safeStr(s?.usn).toLowerCase() || safeStr(s?.id) || `S_${idx}`)
      );
      users.forEach((u, idx) =>
        trackRecord(u, safeStr(u?.email).toLowerCase() || safeStr(u?.uid) || safeStr((u as any)?.id) || `U_${idx}`)
      );

      const pendingRegs = regs.filter((r) => {
        const ps = safeStr(r?.paymentStatus).toUpperCase();
        return ps === 'PAYMENT_PENDING' || ps === 'SUBMITTED_FOR_VERIFICATION';
      }).length;
      const pendingPays = payments.filter((p) => {
        const ps = safeStr(p?.paymentStatus).toUpperCase();
        return ps === 'PAYMENT_PENDING' || ps === 'SUBMITTED_FOR_VERIFICATION';
      }).length;
      const activeSubs = cols.filter((c) => {
        const sub = safeStr(c?.subscriptionStatus).toUpperCase();
        return (
          c?.active !== false &&
          sub !== 'SUBSCRIPTION_EXPIRED' &&
          sub !== 'REJECTED' &&
          sub !== 'PAYMENT_PENDING' &&
          sub !== 'SUBMITTED_FOR_VERIFICATION' &&
          sub !== 'SUSPENDED'
        );
      }).length;

      setStats({
        colleges: cols.length,
        admins: adminsList.length,
        teachers: teacherKeys.size,
        students: studentKeys.size,
        activeUsers: activeKeys.size,
        deactivatedUsers: deactivatedKeys.size,
        pendingRegistrations: pendingRegs,
        activeSubscriptions: activeSubs,
        pendingPayments: pendingPays,
        timetables: tts.length,
        owners: owners.length,
      });
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to compute platform overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const overviewStats = [
    { label: 'Total Registered Colleges', val: stats.colleges, color: 'text-campus-800', to: '/owner/colleges' },
    { label: 'Total Admins', val: stats.admins, color: 'text-indigo-700', to: '/owner/admins' },
    { label: 'Total Teachers', val: stats.teachers, color: 'text-blue-700', to: '/owner/teachers' },
    { label: 'Total Students', val: stats.students, color: 'text-emerald-700', to: '/owner/students' },
    { label: 'Active Users', val: stats.activeUsers, color: 'text-teal-700', to: '/owner/admins' },
    { label: 'Deactivated Users', val: stats.deactivatedUsers, color: 'text-amber-700', to: '/owner/admins' },
    { label: 'Pending Registrations', val: stats.pendingRegistrations, color: 'text-orange-700', to: '/owner/payments' },
    { label: 'Active College Subscriptions', val: stats.activeSubscriptions, color: 'text-emerald-800', to: '/owner/payments' },
    { label: 'Pending Payments', val: stats.pendingPayments, color: 'text-rose-700', to: '/owner/payments' },
  ];

  const cards = [
    {
      title: 'Broadcast & Global Announcements',
      desc: 'Publish targeted or all-college announcements with unread tracking across Web & Android.',
      to: '/owner/updates',
      icon: <Radio className="text-emerald-700" size={24} />,
      stat: 'All Colleges & Roles',
    },
    {
      title: 'Payments & College Subscriptions',
      desc: 'Verify QR/UPI/Card payments, upload QR scanner, manage plans & activate colleges.',
      to: '/owner/payments',
      icon: <CreditCard className="text-indigo-700" size={24} />,
      stat: `${stats.pendingPayments} Pending`,
    },
    {
      title: 'College Admin Management',
      desc: 'Inspect, edit, deactivate, reactivate, or safely archive College Admin accounts.',
      to: '/owner/admins',
      icon: <ShieldCheck className="text-campus-700" size={24} />,
      stat: `${stats.admins} Admins`,
    },
    {
      title: 'Teacher / Faculty Management',
      desc: 'Manage registered faculty separately across all tenants with status controls.',
      to: '/owner/teachers',
      icon: <Users className="text-blue-700" size={24} />,
      stat: `${stats.teachers} Teachers`,
    },
    {
      title: 'Student Account Management',
      desc: 'Browse & govern registered students by college, USN, semester & account status.',
      to: '/owner/students',
      icon: <GraduationCap className="text-teal-700" size={24} />,
      stat: `${stats.students} Students`,
    },
    {
      title: 'Tenant / College Management',
      desc: 'Add, activate, deactivate, and audit multi-tenant institutions.',
      to: '/owner/colleges',
      icon: <Building2 className="text-campus-700" size={24} />,
      stat: `${stats.colleges} Colleges`,
    },
    {
      title: 'Official Owner Access Control',
      desc: 'Authorize or revoke co-owners with governance privileges.',
      to: '/owner/access',
      icon: <KeyRound className="text-amber-700" size={24} />,
      stat: `${stats.owners} Owners`,
    },
    {
      title: 'Cross-Tenant Analytics',
      desc: 'Monitor total users, role distribution, and AI scheduling volume.',
      to: '/owner/analytics',
      icon: <BarChart3 className="text-purple-700" size={24} />,
      stat: `${stats.timetables} Timetables`,
    },
    {
      title: 'System Governance & Audit Logs',
      desc: 'Inspect Firebase connectivity and full Owner action audit logs.',
      to: '/owner/governance',
      icon: <Activity className="text-rose-700" size={24} />,
      stat: 'Security & Audit',
    },
  ];

  return (
    <DashboardLayout
      title="Official Owner Platform Control"
      subtitle={`Signed in as ${currentUser?.name || 'Official Owner'} (${currentUser?.email})`}
    >
      <div className="space-y-6">
        <div className="rounded-2xl bg-gradient-to-r from-campus-900 via-campus-800 to-campus-700 p-6 text-white shadow-lg flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-blue-100">
              GLOBAL SYSTEM OWNER
            </span>
            <h2 className="text-2xl font-extrabold mt-2">Platform Command Center &amp; Registration Overview</h2>
            <p className="text-xs text-blue-100 mt-1 max-w-3xl">
              Live Firebase telemetry across all registered colleges, administrators, faculty, students, subscriptions, and payment verifications.
            </p>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 disabled:opacity-60"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            {loading ? 'Refreshing...' : 'Refresh Overview'}
          </button>
        </div>

        {loadError && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-700" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Registration Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {overviewStats.map((st) => (
            <button
              key={st.label}
              onClick={() => navigate(st.to)}
              className="text-left bg-white p-4 rounded-2xl border border-slate-200 hover:border-campus-400 hover:shadow-sm transition-all"
            >
              <p className="text-[11px] font-semibold text-slate-500">{st.label}</p>
              <p className={`text-2xl font-extrabold mt-1 ${st.color}`}>{loading ? '...' : st.val}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((c) => (
            <button
              key={c.to}
              onClick={() => navigate(c.to)}
              className="text-left bg-white p-5 rounded-2xl border border-slate-200 hover:border-campus-600 hover:shadow-md transition-all group"
            >
              <div className="flex items-start justify-between">
                <div className="p-2.5 rounded-xl bg-campus-50 group-hover:bg-campus-100 transition-colors">
                  {c.icon}
                </div>
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                  {c.stat}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-4">{c.title}</h3>
              <p className="text-xs text-slate-500 mt-1">{c.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function CollegeManagementPage() {
  const { currentUser } = useAuth();
  const [colleges, setColleges] = useState<College[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', code: '', address: '', contactEmail: '', contactPhone: '' });
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    fetchAllCollection<College>(COLLECTIONS.COLLEGES)
      .then(setColleges)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) return;
    setSaving(true);
    try {
      const id = `COLLEGE_${Date.now()}`;
      await saveDocument(COLLECTIONS.COLLEGES, id, {
        id,
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        address: form.address.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        active: true,
        subscriptionStatus: 'COLLEGE_ACTIVE',
        createdAt: Date.now(),
      });
      if (currentUser) {
        await logOwnerAudit({
          action: 'CREATE_COLLEGE',
          actorUid: currentUser.uid,
          actorEmail: currentUser.email,
          targetType: COLLECTIONS.COLLEGES,
          targetId: id,
          targetLabel: form.name.trim(),
          details: `Created active college tenant ${form.name.trim()} (${form.code.trim().toUpperCase()})`,
        });
      }
      setForm({ name: '', code: '', address: '', contactEmail: '', contactPhone: '' });
      load();
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (c: College) => {
    const nextActive = !c.active;
    await updateDocument(COLLECTIONS.COLLEGES, c.id, {
      active: nextActive,
      subscriptionStatus: nextActive ? 'COLLEGE_ACTIVE' : 'SUBSCRIPTION_EXPIRED',
    });
    if (currentUser) {
      await logOwnerAudit({
        action: nextActive ? 'ACTIVATE_COLLEGE' : 'DEACTIVATE_COLLEGE',
        actorUid: currentUser.uid,
        actorEmail: currentUser.email,
        targetType: COLLECTIONS.COLLEGES,
        targetId: c.id,
        targetLabel: c.name,
        details: `Set college active=${nextActive}`,
      });
    }
    load();
  };

  const filtered = colleges.filter((c) => {
    if (statusFilter === 'ACTIVE' && !c.active) return false;
    if (statusFilter === 'INACTIVE' && c.active) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.code || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <DashboardLayout title="Tenant / College Management" subtitle="Add and govern multi-tenant college records">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAdd} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Plus size={16} className="text-campus-700" /> Register New College
          </h3>
          <input type="text" placeholder="College Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="text" placeholder="College Code (e.g. HKBKCE) *" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="text" placeholder="Campus Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          <input type="email" placeholder="Contact Email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          <input type="tel" placeholder="Contact Phone" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          <button type="submit" disabled={saving} className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold">
            {saving ? 'Saving College...' : 'Save College Tenant'}
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input type="text" placeholder="Search by college name, code, address..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg" />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Colleges</option>
              <option value="INACTIVE">Inactive Colleges</option>
            </select>
          </div>

          {loading ? (
            <p className="text-xs text-slate-500 py-8 text-center">Loading institutions from Firestore...</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No colleges match the filter.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">{c.name}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-campus-800">{c.code}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${c.active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                        {c.active ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                      {c.subscriptionStatus && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                          {c.subscriptionStatus}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{c.address || 'No address'} • ID: {c.id}</p>
                    {(c.contactEmail || c.contactPhone) && (
                      <p className="text-[11px] text-slate-400">
                        {c.contactEmail} {c.contactPhone ? `• ${c.contactPhone}` : ''}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => toggleStatus(c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                      c.active
                        ? 'border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                        : 'border-emerald-200 text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                    }`}
                  >
                    {c.active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function OwnerAccessManagementPage() {
  const { currentUser } = useAuth();
  const [owners, setOwners] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    fetchAllCollection<any>(COLLECTIONS.OFFICIAL_OWNERS).then(setOwners);
  };
  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!name.trim() || !cleanEmail.includes('@')) return;
    if (owners.some((o) => (o.email || '').toLowerCase() === cleanEmail)) {
      setMsg('This email is already in the Owner Access list.');
      return;
    }
    const id = `OWNER_${Date.now()}`;
    await saveDocument(COLLECTIONS.OFFICIAL_OWNERS, id, {
      id,
      name: name.trim(),
      email: cleanEmail,
      role: 'OFFICIAL_OWNER',
      active: true,
      ownerType: 'TEAM_OWNER',
      createdByUid: currentUser?.uid,
      createdByEmail: currentUser?.email,
      createdAt: Date.now(),
    });
    setName('');
    setEmail('');
    setMsg('Official Owner access granted.');
    load();
  };

  return (
    <DashboardLayout title="Official Owner Access Control" subtitle="Manage authorized governance accounts in officialOwners">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAdd} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Authorize New Official Owner</h3>
          {msg && <p className="text-xs p-2.5 rounded-lg bg-blue-50 text-campus-800">{msg}</p>}
          <input type="text" placeholder="Owner Full Name" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="email" placeholder="Owner Firebase Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-800 text-white text-xs font-bold">
            Add Official Owner
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">{owners.length} Authorized Owner Record(s)</h3>
          <div className="divide-y divide-slate-100">
            {owners.map((o) => (
              <div key={o.id} className="py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-900">{o.name || 'Official Owner'}</p>
                  <p className="text-xs text-slate-500">
                    {o.email} • {o.ownerType || 'TEAM_OWNER'} •{' '}
                    <span className={o.active ? 'text-emerald-600 font-bold' : 'text-red-600 font-bold'}>
                      {o.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await updateDocument(COLLECTIONS.OFFICIAL_OWNERS, o.id, { active: !o.active });
                    load();
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 hover:bg-slate-50"
                >
                  {o.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

const AUDIENCE_PRESET_ROLES: Record<PublishAnnouncementInput['audiencePreset'], string[]> = {
  ALL_USERS: ['COLLEGE_ADMIN', 'TEACHER', 'STUDENT'],
  ALL_ADMINS: ['COLLEGE_ADMIN'],
  ALL_TEACHERS: ['TEACHER'],
  ALL_STUDENTS: ['STUDENT'],
  ADMINS_AND_TEACHERS: ['COLLEGE_ADMIN', 'TEACHER'],
  TEACHERS_AND_STUDENTS: ['TEACHER', 'STUDENT'],
  CUSTOM: [],
};

export function PlatformUpdatesPage() {
  const { currentUser } = useAuth();
  const [colleges, setColleges] = useState<College[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [updates, setUpdates] = useState<PlatformUpdate[]>([]);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<'GENERAL' | 'IMPORTANT' | 'URGENT' | 'FEATURE' | 'MAINTENANCE'>('IMPORTANT');
  const [audienceScope, setAudienceScope] = useState<'ALL_COLLEGES' | 'SPECIFIC_COLLEGE'>('ALL_COLLEGES');
  const [targetCollegeId, setTargetCollegeId] = useState('');
  const [audiencePreset, setAudiencePreset] = useState<PublishAnnouncementInput['audiencePreset']>('ALL_USERS');
  const [customEmailsRaw, setCustomEmailsRaw] = useState('');
  const [version, setVersion] = useState('2.1.0');
  const [alsoChangelog, setAlsoChangelog] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');

  const load = () => {
    Promise.all([
      fetchAllCollection<College>(COLLECTIONS.COLLEGES),
      fetchAllCollection<Announcement>(COLLECTIONS.ANNOUNCEMENTS),
      fetchAllCollection<PlatformUpdate>(COLLECTIONS.PLATFORM_UPDATES),
    ]).then(([cols, anns, upds]) => {
      setColleges(cols);
      if (cols.length > 0 && !targetCollegeId) setTargetCollegeId(cols[0].id);
      setAnnouncements(anns.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)));
      setUpdates(upds.sort((a, b) => Number(b.createdAt || b.timestamp || 0) - Number(a.createdAt || a.timestamp || 0)));
    });
  };
  useEffect(() => {
    load();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !title.trim() || !message.trim()) return;
    setPublishing(true);
    setStatusBanner('');
    try {
      const selectedCol = colleges.find((c) => c.id === targetCollegeId);
      const customEmails =
        audiencePreset === 'CUSTOM'
          ? customEmailsRaw.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
          : [];
      const res = await publishOwnerAnnouncement({
        title,
        message,
        category,
        audienceScope,
        targetCollegeId: audienceScope === 'SPECIFIC_COLLEGE' ? targetCollegeId : undefined,
        targetCollegeName: audienceScope === 'SPECIFIC_COLLEGE' ? selectedCol?.name : 'All Active Colleges',
        audiencePreset,
        targetRoles: AUDIENCE_PRESET_ROLES[audiencePreset],
        customEmails,
        version,
        alsoPublishChangelog: alsoChangelog,
        ownerUser: currentUser,
      });
      setTitle('');
      setMessage('');
      setCustomEmailsRaw('');
      setStatusBanner(
        `Announcement ${res.announcementId} published and delivered to ${res.deliveredCollegeCount} college(s) (Admins, Teachers & Students synced on Web & Android).`
      );
      load();
    } finally {
      setPublishing(false);
    }
  };

  return (
    <DashboardLayout
      title="Owner Announcements & Broadcast Center"
      subtitle="Publish multi-college announcements, urgent notices & release updates to Admins, Teachers & Students"
    >
      <div className="space-y-6">
        {statusBanner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
            {statusBanner}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handlePublish} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Send size={15} className="text-campus-700" /> Publish Owner Announcement
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCategory('URGENT');
                  setAudiencePreset('ALL_ADMINS');
                  setTitle('Annual Subscription Ending Soon — Renewal Notice');
                  setMessage(
                    'Your institutional Annual Subscription is ending soon. Please review and renew via CampusSchedulerAI (UPI: 6363351710@ybl) to avoid service interruption.'
                  );
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold hover:bg-amber-100"
              >
                Subscription Ending Preset
              </button>
            </div>
            <input
              type="text"
              placeholder="Announcement Title *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">Category / Priority</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="GENERAL">General Notice</option>
                  <option value="IMPORTANT">Important</option>
                  <option value="URGENT">Urgent / Subscription Ending</option>
                  <option value="FEATURE">New Feature</option>
                  <option value="MAINTENANCE">Maintenance</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">College Scope</label>
                <select
                  value={audienceScope}
                  onChange={(e) => setAudienceScope(e.target.value as any)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL_COLLEGES">All Active Colleges</option>
                  <option value="SPECIFIC_COLLEGE">Specific College</option>
                </select>
              </div>
            </div>

            {audienceScope === 'SPECIFIC_COLLEGE' && (
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">Select Target College</label>
                <select
                  value={targetCollegeId}
                  onChange={(e) => setTargetCollegeId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Target Audience</label>
              <select
                value={audiencePreset}
                onChange={(e) => setAudiencePreset(e.target.value as any)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL_USERS">All Users (Admins + Teachers + Students)</option>
                <option value="ALL_ADMINS">All College Admins Only</option>
                <option value="ALL_TEACHERS">All Teachers / Faculty Only</option>
                <option value="ALL_STUDENTS">All Students Only</option>
                <option value="ADMINS_AND_TEACHERS">Admins + Teachers</option>
                <option value="TEACHERS_AND_STUDENTS">Teachers + Students</option>
                <option value="CUSTOM">Custom Audience (Email List)</option>
              </select>
            </div>

            {audiencePreset === 'CUSTOM' && (
              <textarea
                rows={2}
                placeholder="Comma-separated recipient emails (e.g. admin@nhce.edu, pushpamohan.cs@hkbk.edu.in)"
                value={customEmailsRaw}
                onChange={(e) => setCustomEmailsRaw(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
            )}

            <textarea
              rows={5}
              placeholder="Complete announcement description..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={alsoChangelog}
                  onChange={(e) => setAlsoChangelog(e.target.checked)}
                />
                Sync to Platform Updates
              </label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v2.1"
                className="w-20 px-2 py-1 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={publishing}
              className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold disabled:opacity-60"
            >
              {publishing ? 'Delivering Broadcast...' : 'Publish Announcement to Recipients'}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Delivered Owner Announcements ({announcements.length})
              </h3>
              {announcements.length === 0 ? (
                <p className="text-xs text-slate-500">No announcements published from Owner Console yet.</p>
              ) : (
                <div className="space-y-3">
                  {announcements.map((a) => (
                    <div key={a.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">{a.title}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                            {a.category}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-campus-800">
                            {a.targetCollegeName || a.audienceScope} • {a.audiencePreset}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-wrap">{a.message}</p>
                      <p className="text-[10px] text-slate-400 mt-2">
                        {formatDateTimeIst(a.createdAt)} • Roles: {(a.targetRoles || []).join(', ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Cross-Platform Update Changelog ({updates.length})
              </h3>
              <div className="space-y-2.5">
                {updates.map((u) => (
                  <div key={u.id} className="p-3.5 rounded-xl border border-slate-200 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{u.title}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-campus-800">
                        v{u.version} • {u.audience || 'All'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">{u.releaseNotes}</p>
                    <p className="text-[10px] text-slate-400 mt-1.5">
                      {formatDateTimeIst(u.createdAt || u.timestamp)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function OwnerAnalyticsPage() {
  const [data, setData] = useState<{ colleges: College[]; users: User[]; timetables: Timetable[] }>({
    colleges: [],
    users: [],
    timetables: [],
  });
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadAnalytics = () => {
    setLoading(true);
    setErrorMsg('');
    Promise.all([
      fetchAllCollection<College>(COLLECTIONS.COLLEGES),
      fetchAllCollection<User>(COLLECTIONS.USERS),
      fetchAllCollection<Timetable>(COLLECTIONS.TIMETABLES),
    ])
      .then(([colleges, users, timetables]) => {
        setData({ colleges, users, timetables });
        setLastUpdated(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
      })
      .catch((err: any) => setErrorMsg(err?.message || 'Unable to load cross-tenant analytics.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const roleCounts = data.users.reduce<Record<string, number>>((acc, u) => {
    const r = (u.role || 'UNKNOWN').toUpperCase();
    acc[r] = (acc[r] || 0) + 1;
    return acc;
  }, {});

  return (
    <DashboardLayout title="Cross-Tenant Analytics" subtitle="On-demand Firestore metrics across all institutions">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-4 rounded-2xl border border-slate-200 text-xs">
          <span className="text-slate-600 font-semibold">
            {loading ? 'Refreshing platform counts...' : `Last refreshed: ${lastUpdated || 'Just now'} IST`}
          </span>
          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-campus-700 text-white font-bold"
          >
            Refresh Counts
          </button>
        </div>
        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">{errorMsg}</div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs text-slate-500 font-semibold">Registered Colleges</p>
            <p className="text-3xl font-extrabold text-campus-800 mt-1">{data.colleges.length}</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs text-slate-500 font-semibold">Authenticated Platform Users</p>
            <p className="text-3xl font-extrabold text-indigo-700 mt-1">{data.users.length}</p>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <p className="text-xs text-slate-500 font-semibold">AI Timetables Published</p>
            <p className="text-3xl font-extrabold text-emerald-700 mt-1">{data.timetables.length}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Users size={16} className="text-campus-700" /> Role Distribution Across Tenants
          </h3>
          <div className="space-y-3">
            {Object.entries(roleCounts).map(([role, cnt]) => {
              const pct = data.users.length ? Math.round((cnt * 100) / data.users.length) : 0;
              return (
                <div key={role}>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span>{role}</span>
                    <span>{cnt} ({pct}%)</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-campus-700 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function SystemGovernancePage() {
  const { firebaseUser, currentUser } = useAuth();
  const [checks, setChecks] = useState<{ label: string; ok: boolean; detail: string }[]>([]);
  const [auditLogs, setAuditLogs] = useState<OwnerAuditLog[]>([]);

  useEffect(() => {
    const colChecks = [
      COLLECTIONS.COLLEGES,
      COLLECTIONS.USERS,
      COLLECTIONS.ANNOUNCEMENTS,
      COLLECTIONS.NOTIFICATIONS,
      COLLECTIONS.PLATFORM_UPDATES,
      COLLECTIONS.COLLEGE_REGISTRATIONS,
      COLLECTIONS.COLLEGE_PAYMENTS,
      COLLECTIONS.SUBSCRIPTION_PLANS,
      COLLECTIONS.OWNER_AUDIT_LOGS,
    ];
    Promise.all(
      colChecks.map(async (c) => {
        try {
          const items = await fetchAllCollection<any>(c);
          return { label: `Firestore /${c}`, ok: true, detail: `Reachable (${items.length} records)` };
        } catch (err: any) {
          return { label: `Firestore /${c}`, ok: false, detail: err?.message || 'Read Error' };
        }
      })
    ).then((res) => {
      setChecks([
        {
          label: 'Firebase Authentication Session',
          ok: !!firebaseUser,
          detail: firebaseUser ? `Connected (UID: ${firebaseUser.uid})` : 'No active user',
        },
        {
          label: 'Official Owner Authorization',
          ok: currentUser?.role === 'OFFICIAL_OWNER',
          detail: currentUser?.role === 'OFFICIAL_OWNER' ? 'Verified OFFICIAL_OWNER' : 'Pending',
        },
        ...res,
      ]);
    });

    fetchAllCollection<OwnerAuditLog>(COLLECTIONS.OWNER_AUDIT_LOGS).then((logs) =>
      setAuditLogs(logs.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)))
    );
  }, [firebaseUser, currentUser]);

  return (
    <DashboardLayout title="System Governance & Audit Logs" subtitle="Live platform diagnostics & immutable Owner action logs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-2">
            <Activity size={17} className="text-campus-700" /> Live Service Diagnostics
          </h3>
          {checks.map((ch) => (
            <div key={ch.label} className="p-3 rounded-xl border border-slate-100 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {ch.ok ? <CheckCircle2 size={18} className="text-emerald-600" /> : <XCircle size={18} className="text-red-600" />}
                <span className="text-xs font-bold text-slate-800">{ch.label}</span>
              </div>
              <span className={`text-xs font-semibold ${ch.ok ? 'text-emerald-700' : 'text-red-700'}`}>{ch.detail}</span>
            </div>
          ))}
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Owner Action Audit Log ({auditLogs.length})</h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No owner audit events logged yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {auditLogs.slice(0, 50).map((log) => (
                <div key={log.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-campus-800">{log.action}</span>
                    <span className="text-[10px] text-slate-400">{formatDateTimeIst(log.createdAt)}</span>
                  </div>
                  <p className="font-semibold text-slate-800 mt-1">{log.targetLabel || log.targetId}</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">{log.details}</p>
                  <p className="text-[10px] text-slate-400 mt-1">Actor: {log.actorEmail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function OwnerProfileChangeRequestsPage() {
  const { currentUser } = useAuth();
  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);
  const [selected, setSelected] = useState<ProfileChangeRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const list = await fetchProfileChangeRequestsForOwner();
    setRequests(list);
  };
  useEffect(() => {
    load();
  }, []);

  const handleDecision = async (req: ProfileChangeRequest, decision: 'APPROVED' | 'REJECTED') => {
    if (!currentUser) return;
    await reviewProfileChangeRequest({
      request: req,
      decision,
      reviewer: currentUser,
      rejectionReason: decision === 'REJECTED' ? rejectReason : undefined,
    });
    setMsg(
      decision === 'APPROVED'
        ? `Approved and updated ${req.userName}'s College Admin profile.`
        : `Rejected ${req.userName}'s profile change request.`
    );
    setSelected(null);
    setRejectReason('');
    await load();
  };

  return (
    <DashboardLayout
      title="College Admin Profile Change Requests"
      subtitle="Review and apply College Administrator profile modifications (Student & Teacher requests remain scoped to their College Admins)"
    >
      <div className="space-y-4">
        {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">{msg}</div>}
        {requests.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            No College Admin profile change requests found.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              {requests.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setSelected(r)}
                  className={`bg-white p-4 rounded-xl border cursor-pointer space-y-1.5 text-xs ${
                    selected?.id === r.id ? 'border-campus-700 ring-2 ring-campus-100' : 'border-slate-200 hover:border-campus-400'
                  }`}
                >
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-900">{r.userName}</span>
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-bold">COLLEGE_ADMIN</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      r.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : r.status === 'REJECTED' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                    }`}>
                      {r.status}
                    </span>
                  </div>
                  <p className="text-slate-600">{r.userEmail} • College: {r.collegeName || r.collegeId}</p>
                  <p className="text-slate-800">
                    <strong>{r.fieldName}:</strong> "{r.previousValue}" → <strong>"{r.requestedValue}"</strong>
                  </p>
                  <p className="text-[10px] text-slate-400">Submitted: {formatDateTimeIst(r.createdAt)}</p>
                </div>
              ))}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 h-fit space-y-3 text-xs">
              {!selected ? (
                <p className="text-slate-500 text-center py-6">Select an Admin request to inspect details and approve or reject.</p>
              ) : (
                <>
                  <h4 className="text-sm font-extrabold text-slate-900">Admin Request Details</h4>
                  <div className="space-y-1 text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <p><strong>Admin:</strong> {selected.userName}</p>
                    <p><strong>Email:</strong> {selected.userEmail}</p>
                    <p><strong>College:</strong> {selected.collegeName || selected.collegeId}</p>
                    <p><strong>Field:</strong> {selected.fieldName}</p>
                    <p><strong>Existing Value:</strong> {selected.previousValue}</p>
                    <p><strong>Requested Value:</strong> {selected.requestedValue}</p>
                    <p><strong>Explanation:</strong> {selected.reason || 'None provided'}</p>
                    <p><strong>Date:</strong> {formatDateTimeIst(selected.createdAt)}</p>
                  </div>
                  {selected.status === 'PENDING' && (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        placeholder="Rejection reason (if rejecting)"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleDecision(selected, 'APPROVED')}
                          className="flex-1 py-2 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          Approve &amp; Apply
                        </button>
                        <button
                          onClick={() => handleDecision(selected, 'REJECTED')}
                          className="flex-1 py-2 rounded-lg bg-red-600 text-white font-bold"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
