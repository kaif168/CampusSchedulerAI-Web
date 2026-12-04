import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  Eye,
  GraduationCap,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { fetchAllCollection } from '../../services/firestoreService';
import {
  formatDateTimeIst,
  parseTimestampMs,
  safeArchiveAccount,
  setAccountActiveStatus,
  updateManagedUserProfile,
} from '../../services/platformService';
import { College, Faculty, Student, User } from '../../types/models';
import { DashboardLayout } from '../../components/Layout';

export interface ManagedAccountRow {
  key: string;
  collectionName: string;
  rawRecord: any;
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  collegeId: string;
  collegeName: string;
  department: string;
  identifierLabel: string;
  identifierValue: string;
  semester?: string;
  designation?: string;
  createdAtMs: number;
  subscriptionStatus: string;
  accountStatus: 'ACTIVE' | 'DEACTIVATED' | 'PENDING' | 'ARCHIVED';
}

function deriveStatus(record: any): 'ACTIVE' | 'DEACTIVATED' | 'PENDING' | 'ARCHIVED' {
  if (record?.deleted || (record?.accountStatus || '').toUpperCase() === 'ARCHIVED') {
    return 'ARCHIVED';
  }
  const st = (record?.accountStatus || record?.status || '').toUpperCase();
  if (st === 'DEACTIVATED' || record?.active === false) {
    if (st === 'PENDING' || (record?.subscriptionStatus || '').includes('PENDING')) return 'PENDING';
    return 'DEACTIVATED';
  }
  return 'ACTIVE';
}

function buildCollegeMap(colleges: College[]): Map<string, College> {
  const m = new Map<string, College>();
  colleges.forEach((c) => m.set(c.id, c));
  return m;
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'ACTIVE') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        ACTIVE
      </span>
    );
  }
  if (status === 'DEACTIVATED') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        DEACTIVATED
      </span>
    );
  }
  if (status === 'PENDING') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-campus-800 border border-blue-200">
        PENDING VERIFICATION
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-200">
      ARCHIVED
    </span>
  );
}

function ManagedDirectoryView({
  mode,
  title,
  subtitle,
}: {
  mode: 'ADMIN' | 'TEACHER' | 'STUDENT';
  title: string;
  subtitle: string;
}) {
  const { currentUser } = useAuth();
  const [rows, setRows] = useState<ManagedAccountRow[]>([]);
  const [colleges, setColleges] = useState<College[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [collegeFilter, setCollegeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [banner, setBanner] = useState('');

  const [viewing, setViewing] = useState<ManagedAccountRow | null>(null);
  const [editing, setEditing] = useState<ManagedAccountRow | null>(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', department: '', semester: '', designation: '' });
  const [deleting, setDeleting] = useState<ManagedAccountRow | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cols, users] = await Promise.all([
        fetchAllCollection<College>(COLLECTIONS.COLLEGES),
        fetchAllCollection<User>(COLLECTIONS.USERS),
      ]);
      setColleges(cols);
      const colMap = buildCollegeMap(cols);

      if (mode === 'ADMIN') {
        const admins = users.filter((u) => {
          const r = (u.role || '').toUpperCase();
          return r === 'COLLEGE_ADMIN' || r === 'ADMIN' || r === 'HOD';
        });
        setRows(
          admins.map((u) => {
            const c = colMap.get(u.collegeId);
            return {
              key: u.uid || u.email,
              collectionName: COLLECTIONS.USERS,
              rawRecord: u,
              uid: u.uid || '',
              name: u.name || 'College Admin',
              email: u.email || '—',
              phone: u.phone || '—',
              role: u.role || 'COLLEGE_ADMIN',
              collegeId: u.collegeId || '—',
              collegeName: c?.name || u.collegeName || u.collegeId || 'Unassigned',
              department: u.departmentName || u.departmentId || 'Administration',
              identifierLabel: 'College ID',
              identifierValue: u.collegeId || '—',
              createdAtMs: parseTimestampMs(u.createdAt),
              subscriptionStatus:
                u.subscriptionStatus ||
                c?.subscriptionStatus ||
                (c?.active === false ? 'PAYMENT_PENDING' : 'COLLEGE_ACTIVE'),
              accountStatus: deriveStatus(u),
            };
          })
        );
      } else if (mode === 'TEACHER') {
        const facList = await fetchAllCollection<Faculty>(COLLECTIONS.FACULTY);
        const byEmail = new Map<string, ManagedAccountRow>();

        facList.forEach((f) => {
          const c = colMap.get(f.collegeId);
          const emailKey = (f.email || '').trim().toLowerCase() || f.id;
          byEmail.set(emailKey, {
            key: f.id,
            collectionName: COLLECTIONS.FACULTY,
            rawRecord: f,
            uid: f.uid || f.id,
            name: f.name || 'Faculty',
            email: f.email || 'Not set',
            phone: f.phone || '—',
            role: 'TEACHER',
            collegeId: f.collegeId || '',
            collegeName: c?.name || f.collegeId || 'Unassigned',
            department: f.departmentId || 'CSE',
            identifierLabel: 'Teacher ID',
            identifierValue: f.id,
            designation: f.designation || 'Faculty',
            createdAtMs: parseTimestampMs((f as any).createdAt || (f as any).provisionedAt),
            subscriptionStatus: c?.subscriptionStatus || (c?.active === false ? 'PENDING' : 'COLLEGE_ACTIVE'),
            accountStatus: deriveStatus(f),
          });
        });

        users
          .filter((u) => (u.role || '').toUpperCase() === 'TEACHER')
          .forEach((u) => {
            const c = colMap.get(u.collegeId);
            const emailKey = (u.email || '').trim().toLowerCase() || u.uid;
            const existing = byEmail.get(emailKey);
            if (existing) {
              // Merge user status/createdAt onto faculty row cleanly
              existing.createdAtMs = existing.createdAtMs || parseTimestampMs(u.createdAt);
              if (u.active === false || u.deleted) existing.accountStatus = deriveStatus(u);
            } else {
              byEmail.set(emailKey, {
                key: u.uid,
                collectionName: COLLECTIONS.USERS,
                rawRecord: u,
                uid: u.uid,
                name: u.name || 'Teacher',
                email: u.email || '—',
                phone: u.phone || '—',
                role: 'TEACHER',
                collegeId: u.collegeId || '',
                collegeName: c?.name || u.collegeName || u.collegeId || 'Unassigned',
                department: u.departmentName || u.departmentId || 'CSE',
                identifierLabel: 'User UID',
                identifierValue: u.uid,
                designation: u.designation || 'Faculty',
                createdAtMs: parseTimestampMs(u.createdAt),
                subscriptionStatus: c?.subscriptionStatus || (c?.active === false ? 'PENDING' : 'COLLEGE_ACTIVE'),
                accountStatus: deriveStatus(u),
              });
            }
          });

        setRows(Array.from(byEmail.values()).sort((a, b) => a.name.localeCompare(b.name)));
      } else {
        const stuList = await fetchAllCollection<Student>(COLLECTIONS.STUDENTS);
        const byEmail = new Map<string, ManagedAccountRow>();

        stuList.forEach((s) => {
          const c = colMap.get(s.collegeId);
          const emailKey = (s.email || '').trim().toLowerCase() || s.usn || s.id;
          byEmail.set(emailKey, {
            key: s.id || s.usn,
            collectionName: COLLECTIONS.STUDENTS,
            rawRecord: s,
            uid: s.uid || s.id,
            name: s.name || 'Student',
            email: s.email || '—',
            phone: s.phone || '—',
            role: 'STUDENT',
            collegeId: s.collegeId || '',
            collegeName: c?.name || s.collegeId || 'Unassigned',
            department: s.departmentId || 'CSE',
            identifierLabel: 'USN / ID',
            identifierValue: s.usn || s.id,
            semester: `Sem ${s.semester || 7}${s.section ? ` • Sec ${s.section}` : ''}`,
            createdAtMs: parseTimestampMs((s as any).createdAt || (s as any).provisionedAt),
            subscriptionStatus: c?.subscriptionStatus || (c?.active === false ? 'PENDING' : 'COLLEGE_ACTIVE'),
            accountStatus: deriveStatus(s),
          });
        });

        users
          .filter((u) => (u.role || '').toUpperCase() === 'STUDENT')
          .forEach((u) => {
            const c = colMap.get(u.collegeId);
            const emailKey = (u.email || '').trim().toLowerCase() || u.uid;
            const existing = byEmail.get(emailKey);
            if (existing) {
              existing.createdAtMs = existing.createdAtMs || parseTimestampMs(u.createdAt);
              if (u.active === false || u.deleted) existing.accountStatus = deriveStatus(u);
            } else {
              byEmail.set(emailKey, {
                key: u.uid,
                collectionName: COLLECTIONS.USERS,
                rawRecord: u,
                uid: u.uid,
                name: u.name || 'Student',
                email: u.email || '—',
                phone: u.phone || '—',
                role: 'STUDENT',
                collegeId: u.collegeId || '',
                collegeName: c?.name || u.collegeName || u.collegeId || 'Unassigned',
                department: u.departmentName || u.departmentId || 'CSE',
                identifierLabel: 'USN / UID',
                identifierValue: u.usn || u.uid,
                semester: `${u.semester || 'Sem 7'}${u.sectionId ? ` • Sec ${u.sectionId}` : ''}`,
                createdAtMs: parseTimestampMs(u.createdAt),
                subscriptionStatus: c?.subscriptionStatus || (c?.active === false ? 'PENDING' : 'COLLEGE_ACTIVE'),
                accountStatus: deriveStatus(u),
              });
            }
          });

        setRows(Array.from(byEmail.values()).sort((a, b) => a.identifierValue.localeCompare(b.identifierValue)));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [mode]);

  const openEdit = (row: ManagedAccountRow) => {
    setEditing(row);
    setEditForm({
      name: row.name,
      phone: row.phone === '—' ? '' : row.phone,
      department: row.department,
      semester: String(row.rawRecord?.semester || ''),
      designation: row.designation || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !currentUser) return;
    setBusy(true);
    try {
      const updates: Record<string, any> = {
        name: editForm.name.trim(),
        phone: editForm.phone.trim(),
      };
      if (mode === 'TEACHER' && editForm.designation.trim()) {
        updates.designation = editForm.designation.trim();
      }
      if (mode === 'STUDENT' && editForm.semester.trim()) {
        const num = Number(editForm.semester.replace(/\D/g, ''));
        if (num > 0) updates.semester = editing.collectionName === COLLECTIONS.STUDENTS ? num : `Semester ${num}`;
      }
      if (editForm.department.trim()) {
        if (editing.collectionName === COLLECTIONS.USERS) updates.departmentName = editForm.department.trim();
        else updates.departmentId = editForm.department.trim();
      }
      await updateManagedUserProfile(editing.collectionName, editing.rawRecord, updates, currentUser);
      setBanner(`Updated ${editing.name} successfully.`);
      setEditing(null);
      loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (row: ManagedAccountRow, nextActive: boolean) => {
    if (!currentUser) return;
    setBusy(true);
    try {
      await setAccountActiveStatus(row.collectionName, row.rawRecord, nextActive, currentUser);
      setBanner(
        nextActive
          ? `Reactivated ${row.name} (${row.email}). Access restored.`
          : `Deactivated ${row.name} (${row.email}). Protected modules blocked while academic history is preserved.`
      );
      loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting || !currentUser) return;
    setBusy(true);
    try {
      const msg = await safeArchiveAccount(deleting.collectionName, deleting.rawRecord, currentUser);
      setBanner(`${deleting.name}: ${msg}`);
      setDeleting(null);
      loadData();
    } finally {
      setBusy(false);
    }
  };

  const filtered = rows.filter((r) => {
    if (collegeFilter !== 'ALL' && r.collegeId !== collegeFilter) return false;
    if (statusFilter !== 'ALL' && r.accountStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.collegeName.toLowerCase().includes(q) ||
        r.identifierValue.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <DashboardLayout title={title} subtitle={`${filtered.length} of ${rows.length} accounts • ${subtitle}`}>
      <div className="space-y-4">
        {banner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between">
            <span>{banner}</span>
            <button onClick={() => setBanner('')} className="text-emerald-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, email, college, USN/ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={collegeFilter}
            onChange={(e) => setCollegeFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="DEACTIVATED">Deactivated</option>
            <option value="PENDING">Pending Verification</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="p-3">User</th>
                <th className="p-3">College / Tenant</th>
                <th className="p-3">{mode === 'ADMIN' ? 'Subscription' : mode === 'TEACHER' ? 'Dept & Teacher ID' : 'USN, Dept & Sem'}</th>
                <th className="p-3">Registered</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-500">Loading directory from Firestore...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-500">No registered accounts match your filters.</td></tr>
              ) : (
                filtered.map((r) => (
                  <tr key={`${r.collectionName}_${r.key}`} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{r.name}</div>
                      <div className="text-[11px] text-slate-500">{r.email}</div>
                      {r.phone !== '—' && <div className="text-[10px] text-slate-400">{r.phone}</div>}
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{r.collegeName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{r.collegeId}</div>
                    </td>
                    <td className="p-3">
                      {mode === 'ADMIN' ? (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-campus-800 font-bold text-[10px]">
                          {r.subscriptionStatus}
                        </span>
                      ) : mode === 'TEACHER' ? (
                        <div>
                          <div className="font-semibold text-slate-700">{r.department} • {r.designation}</div>
                          <div className="text-[10px] font-mono text-slate-400">ID: {r.identifierValue}</div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-mono font-bold text-campus-800">{r.identifierValue}</div>
                          <div className="text-[11px] text-slate-600">{r.department} • {r.semester}</div>
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-[11px] text-slate-500 whitespace-nowrap">
                      {r.createdAtMs ? formatDateTimeIst(r.createdAtMs) : 'Master Seeded'}
                    </td>
                    <td className="p-3">
                      <StatusBadge status={r.accountStatus} />
                    </td>
                    <td className="p-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        onClick={() => setViewing(r)}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 inline-flex"
                        title="View Details"
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        onClick={() => openEdit(r)}
                        className="p-1.5 rounded-lg text-campus-700 hover:bg-campus-50 inline-flex"
                        title="Edit Profile"
                      >
                        <Edit2 size={14} />
                      </button>
                      {r.accountStatus === 'ACTIVE' ? (
                        <button
                          onClick={() => handleToggleActive(r, false)}
                          disabled={busy}
                          className="px-2 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 inline-flex items-center gap-1"
                          title="Deactivate Account"
                        >
                          <UserX size={12} /> Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => handleToggleActive(r, true)}
                          disabled={busy}
                          className="px-2 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 inline-flex items-center gap-1"
                          title="Reactivate Account"
                        >
                          <UserCheck size={12} /> Reactivate
                        </button>
                      )}
                      <button
                        onClick={() => setDeleting(r)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 inline-flex"
                        title="Safe Delete / Archive"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Details Modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <StatusBadge status={viewing.accountStatus} />
                <h3 className="text-base font-extrabold text-slate-900 mt-1.5">{viewing.name}</h3>
                <p className="text-xs text-slate-500">{viewing.email}</p>
              </div>
              <button onClick={() => setViewing(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1.5">
              <p><strong>Role:</strong> {viewing.role}</p>
              <p><strong>College:</strong> {viewing.collegeName} ({viewing.collegeId})</p>
              <p><strong>{viewing.identifierLabel}:</strong> {viewing.identifierValue}</p>
              <p><strong>Department:</strong> {viewing.department}</p>
              {viewing.semester && <p><strong>Academic Cohort:</strong> {viewing.semester}</p>}
              {viewing.designation && <p><strong>Designation:</strong> {viewing.designation}</p>}
              <p><strong>Phone:</strong> {viewing.phone}</p>
              <p><strong>Subscription Status:</strong> {viewing.subscriptionStatus}</p>
              <p><strong>Firestore Collection:</strong> <code>{viewing.collectionName}/{viewing.key}</code></p>
            </div>
            <button onClick={() => setViewing(null)} className="w-full py-2 rounded-xl bg-campus-700 text-white text-xs font-bold">
              Close Details
            </button>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleSaveEdit} className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Edit Account Profile</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X size={16} />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">Email: {editing.email}</p>
            <input
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              placeholder="Full Name *"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="tel"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              placeholder="Contact Phone"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={editForm.department}
              onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
              placeholder="Department"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            {mode === 'TEACHER' && (
              <input
                type="text"
                value={editForm.designation}
                onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                placeholder="Designation"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            )}
            {mode === 'STUDENT' && (
              <input
                type="text"
                value={editForm.semester}
                onChange={(e) => setEditForm({ ...editForm, semester: e.target.value })}
                placeholder="Semester (e.g. 7)"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
                {busy ? 'Saving...' : 'Save Updates'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Deletion / Archival Confirmation */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-red-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-50 text-red-600 shrink-0">
                <ShieldAlert size={20} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Safe Account Archival &amp; Deletion</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to safely delete/archive <strong>{deleting.name}</strong> ({deleting.email})?
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
              <p><strong>Protected Academic History:</strong> Attendance records, timetable slots, exams, and leave history are strictly preserved.</p>
              <p><strong>Security Note:</strong> Portal access is disabled immediately in Cloud Firestore and logged to <code>ownerAuditLogs</code>. Permanent Firebase Auth UID deletion requires server-side Admin SDK.</p>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button onClick={handleConfirmDelete} disabled={busy} className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} /> {busy ? 'Archiving...' : 'Confirm Safe Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

export function OwnerAdminManagementPage() {
  return (
    <ManagedDirectoryView
      mode="ADMIN"
      title="College Admin Account Management"
      subtitle="Registered College Administrators, tenant assignment & subscription access"
    />
  );
}

export function OwnerTeacherManagementPage() {
  return (
    <ManagedDirectoryView
      mode="TEACHER"
      title="Registered Teacher & Faculty Management"
      subtitle="Cross-college faculty roster synchronized with Firebase"
    />
  );
}

export function OwnerStudentManagementPage() {
  return (
    <ManagedDirectoryView
      mode="STUDENT"
      title="Registered Student Management"
      subtitle="Cross-college enrolled student accounts synchronized with Firebase"
    />
  );
}

export { Users, GraduationCap };
