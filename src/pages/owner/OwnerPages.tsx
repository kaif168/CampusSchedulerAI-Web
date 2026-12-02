import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Building2,
  CheckCircle2,
  KeyRound,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  deleteDocument,
  fetchAllCollection,
  saveDocument,
  updateDocument,
} from '../../services/firestoreService';
import { College, PlatformUpdate, Timetable, User } from '../../types/models';
import { DashboardLayout } from '../../components/Layout';

export function OwnerDashboardPage() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({ colleges: 0, users: 0, timetables: 0, owners: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchAllCollection<College>(COLLECTIONS.COLLEGES),
      fetchAllCollection<User>(COLLECTIONS.USERS),
      fetchAllCollection<Timetable>(COLLECTIONS.TIMETABLES),
      fetchAllCollection<any>(COLLECTIONS.OFFICIAL_OWNERS),
    ])
      .then(([cols, users, tts, owners]) => {
        setStats({
          colleges: cols.length,
          users: users.length,
          timetables: tts.length,
          owners: owners.length,
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const cards = [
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
      icon: <KeyRound className="text-indigo-700" size={24} />,
      stat: `${stats.owners} Authorized Owners`,
    },
    {
      title: 'Platform Updates & Logs',
      desc: 'Publish official release notes and announcements across tenants.',
      to: '/owner/updates',
      icon: <Radio className="text-emerald-700" size={24} />,
      stat: 'Changelog Feed',
    },
    {
      title: 'Cross-Tenant Analytics',
      desc: 'Monitor total users, role distribution, and AI scheduling volume.',
      to: '/owner/analytics',
      icon: <BarChart3 className="text-amber-700" size={24} />,
      stat: `${stats.users} Users • ${stats.timetables} Timetables`,
    },
    {
      title: 'System Governance & Health',
      desc: 'Verify Firebase Auth, Cloud Firestore reachability, and security posture.',
      to: '/owner/governance',
      icon: <ShieldCheck className="text-teal-700" size={24} />,
      stat: 'Security & Diagnostics',
    },
  ];

  return (
    <DashboardLayout
      title="Official Owner Platform Control"
      subtitle={`Signed in as ${currentUser?.name || 'Official Owner'} (${currentUser?.email})`}
    >
      <div className="space-y-6">
        <div className="rounded-2xl bg-gradient-to-r from-campus-900 via-campus-800 to-campus-700 p-6 text-white shadow-lg">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-blue-100">
                GLOBAL SYSTEM OWNER
              </span>
              <h2 className="text-2xl font-extrabold mt-2">Platform Command Center</h2>
              <p className="text-xs text-blue-100 mt-1 max-w-2xl">
                Real-time multi-tenant oversight across all registered colleges, administrators, faculty, students, and generated timetables.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {[
                { label: 'Colleges', val: stats.colleges },
                { label: 'Total Users', val: stats.users },
                { label: 'Timetables', val: stats.timetables },
                { label: 'Owners', val: stats.owners },
              ].map((s) => (
                <div key={s.label} className="bg-white/10 backdrop-blur rounded-xl px-4 py-2.5 border border-white/15">
                  <div className="text-xl font-extrabold">{loading ? '...' : s.val}</div>
                  <div className="text-[11px] text-blue-200">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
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
        createdAt: Date.now(),
      });
      setForm({ name: '', code: '', address: '', contactEmail: '', contactPhone: '' });
      load();
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (c: College) => {
    await updateDocument(COLLECTIONS.COLLEGES, c.id, { active: !c.active });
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
          <input
            type="text"
            placeholder="College Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder="College Code (e.g. HKBKCE) *"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder="Campus Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            placeholder="Contact Email"
            value={form.contactEmail}
            onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="tel"
            placeholder="Contact Phone"
            value={form.contactPhone}
            onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold"
          >
            {saving ? 'Saving College...' : 'Save College Tenant'}
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by college name, code, address..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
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
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{c.name}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-campus-800">
                        {c.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          c.active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {c.active ? 'ACTIVE' : 'INACTIVE'}
                      </span>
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
    if (cleanEmail === 'mohammadkaif7795@gmail.com') {
      setMsg('Primary Official Owner is already authorized.');
      return;
    }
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
          <input
            type="text"
            placeholder="Owner Full Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="email"
            placeholder="Owner Firebase Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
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

export function PlatformUpdatesPage() {
  const [updates, setUpdates] = useState<PlatformUpdate[]>([]);
  const [form, setForm] = useState({ title: '', version: '2.0.0', releaseNotes: '' });

  const load = () => {
    fetchAllCollection<PlatformUpdate>(COLLECTIONS.PLATFORM_UPDATES).then((list) =>
      setUpdates(list.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)))
    );
  };
  useEffect(() => {
    load();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `UPD_${Date.now()}`;
    await saveDocument(COLLECTIONS.PLATFORM_UPDATES, id, {
      id,
      title: form.title.trim(),
      version: form.version.trim(),
      releaseNotes: form.releaseNotes.trim(),
      timestamp: Date.now(),
    });
    setForm({ title: '', version: '2.0.0', releaseNotes: '' });
    load();
  };

  return (
    <DashboardLayout title="Platform Updates & Changelog" subtitle="Broadcast official platform release updates">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handlePublish} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Publish Update</h3>
          <input
            type="text"
            placeholder="Update Title *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder="Version (e.g. 2.1.0)"
            value={form.version}
            onChange={(e) => setForm({ ...form, version: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <textarea
            rows={4}
            placeholder="Release notes..."
            value={form.releaseNotes}
            onChange={(e) => setForm({ ...form, releaseNotes: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Publish Platform Update
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Published Update History ({updates.length})</h3>
          {updates.length === 0 ? (
            <p className="text-xs text-slate-500">No platform updates published yet.</p>
          ) : (
            <div className="space-y-3">
              {updates.map((u) => (
                <div key={u.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">{u.title}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-campus-800">
                      v{u.version}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-wrap">{u.releaseNotes}</p>
                </div>
              ))}
            </div>
          )}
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

  useEffect(() => {
    Promise.all([
      fetchAllCollection<College>(COLLECTIONS.COLLEGES),
      fetchAllCollection<User>(COLLECTIONS.USERS),
      fetchAllCollection<Timetable>(COLLECTIONS.TIMETABLES),
    ]).then(([colleges, users, timetables]) => setData({ colleges, users, timetables }));
  }, []);

  const roleCounts = data.users.reduce<Record<string, number>>((acc, u) => {
    const r = (u.role || 'UNKNOWN').toUpperCase();
    acc[r] = (acc[r] || 0) + 1;
    return acc;
  }, {});

  return (
    <DashboardLayout title="Cross-Tenant Analytics" subtitle="Live Firestore metrics across all institutions">
      <div className="space-y-6">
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
                    <span>
                      {cnt} ({pct}%)
                    </span>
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

  useEffect(() => {
    const colChecks = [
      COLLECTIONS.COLLEGES,
      COLLECTIONS.USERS,
      COLLECTIONS.PLATFORM_UPDATES,
      COLLECTIONS.TIMETABLES,
      COLLECTIONS.FACULTY,
      COLLECTIONS.STUDENTS,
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
  }, [firebaseUser, currentUser]);

  return (
    <DashboardLayout title="System Governance & Diagnostics" subtitle="Live platform services health verification">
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
    </DashboardLayout>
  );
}
