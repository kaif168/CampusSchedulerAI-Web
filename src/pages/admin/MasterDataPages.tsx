import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Cpu,
  Edit2,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Mail,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  deleteDocument,
  fetchCollection,
  getRecordDocId,
  isPlaceholderUid,
  provisionStudentAccount,
  provisionTeacherAccount,
  ProvisionOptions,
  saveDocument,
} from '../../services/firestoreService';
import {
  Classroom,
  Department,
  Faculty,
  Laboratory,
  Section,
  Semester,
  Student,
  Subject,
  Timetable,
  User,
} from '../../types/models';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { DashboardLayout } from '../../components/Layout';
import {
  extractSemesterNumber,
  formatSemesterOrdinal,
  getWorkloadForDesignation,
  normalizeSection,
} from '../../utils/timeUtils';

interface ProvisionTarget {
  kind: 'TEACHER' | 'STUDENT';
  name: string;
  subtitle: string;
  email: string;
  alreadyLinked: boolean;
  onProvision: (opts: ProvisionOptions) => Promise<string>;
}

function ProvisionLoginModal({
  target,
  onClose,
  onCompleted,
}: {
  target: ProvisionTarget;
  onClose: () => void;
  onCompleted: (msg: string) => void;
}) {
  const [email, setEmail] = useState(target.email || '');
  const [mode, setMode] = useState<'EMAIL_LINK' | 'TEMP_PASSWORD'>('TEMP_PASSWORD');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [okMsg, setOkMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    setOkMsg('');
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrMsg('Please enter a valid email address.');
      return;
    }
    if (mode === 'TEMP_PASSWORD' && password.trim().length < 6) {
      setErrMsg('Initial password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const msg = await target.onProvision({
        emailOverride: cleanEmail,
        initialPassword: mode === 'TEMP_PASSWORD' ? password.trim() : undefined,
      });
      setOkMsg(msg);
      onCompleted(msg);
    } catch (err: any) {
      setErrMsg(err?.message || 'Provisioning failed. Check Firebase Authentication settings.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
              {target.kind} PROVISION LOGIN
            </span>
            <h3 className="text-base font-extrabold text-slate-900 mt-1">{target.name}</h3>
            <p className="text-xs text-slate-500">{target.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X size={16} />
          </button>
        </div>

        {target.alreadyLinked && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800">
            This account already shows a linked Firebase profile. You can update the email or dispatch a fresh password-reset link below.
          </div>
        )}

        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {errMsg}
          </div>
        )}
        {okMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {okMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Login Email Address *
            </label>
            <div className="relative">
              <Mail size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter personal or institutional email"
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-campus-600 outline-none"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-700">Provisioning Method</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('TEMP_PASSWORD')}
                className={`p-2.5 rounded-xl border text-left text-[11px] transition-all ${
                  mode === 'TEMP_PASSWORD'
                    ? 'bg-campus-50 border-campus-600 text-campus-900 font-bold'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                Set Initial Password
                <div className="text-[10px] font-normal opacity-80 mt-0.5">
                  Immediate Web &amp; Android login
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode('EMAIL_LINK')}
                className={`p-2.5 rounded-xl border text-left text-[11px] transition-all ${
                  mode === 'EMAIL_LINK'
                    ? 'bg-campus-50 border-campus-600 text-campus-900 font-bold'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                Send Setup Email Link
                <div className="text-[10px] font-normal opacity-80 mt-0.5">
                  Firebase reset link via email
                </div>
              </button>
            </div>
          </div>

          {mode === 'TEMP_PASSWORD' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Initial Login Password (min 6 chars) *
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="e.g. Campus@2026"
                  className="w-full pl-3 pr-9 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-campus-600 outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Creates the Firebase Auth login without signing out your Admin session. Users can later change password anytime via Forgot Password.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {okMsg ? 'Done' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              <KeyRound size={13} />
              {submitting ? 'Provisioning...' : 'Provision Firebase Login'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function FacultyManagementPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [list, setList] = useState<Faculty[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [editing, setEditing] = useState<Partial<Faculty> | null>(null);
  const [provisionTarget, setProvisionTarget] = useState<ProvisionTarget | null>(null);

  const load = () => {
    setLoading(true);
    fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId)
      .then((res) => setList(res.sort((a, b) => (a.name || '').localeCompare(b.name || ''))))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!editing?.name?.trim() || !editing?.email?.trim()) return;
    const id = editing.id ? getRecordDocId(editing as Faculty) || editing.id : `FAC_${Date.now()}`;
    const desig = editing.designation || 'Assistant Professor';
    const maxW = getWorkloadForDesignation(desig);
    const payload: Faculty = {
      id,
      uid: editing.uid || '',
      collegeId,
      departmentId: editing.departmentId || currentUser?.departmentId || 'DEP_1791378689578',
      name: editing.name.trim(),
      email: editing.email.trim().toLowerCase(),
      phone: editing.phone || '',
      designation: desig,
      shortName: editing.shortName || '',
      qualification: editing.qualification || '',
      experience: editing.experience || '',
      specialization: editing.specialization || '',
      expertise: editing.expertise || '',
      workloadHours: editing.workloadHours || 0,
      maxWorkloadHours: maxW,
      maxLoadPerWeek: maxW,
      qualifiedSubjectIds: editing.qualifiedSubjectIds || [],
      status: editing.status || 'ACTIVE',
    };
    try {
      await saveDocument(COLLECTIONS.FACULTY, id, payload);
      setEditing(null);
      setStatusMsg(`Saved faculty record: ${payload.name}`);
      load();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save faculty record.');
    }
  };

  const handleProvision = (f: Faculty) => {
    if (!currentUser) return;
    setProvisionTarget({
      kind: 'TEACHER',
      name: f.name || 'Faculty Member',
      subtitle: `${f.designation || 'Faculty'} • ${f.departmentId || 'CSE'}`,
      email: f.email || '',
      alreadyLinked: Boolean(!isPlaceholderUid(f.uid) || f.authProvisioned),
      onProvision: (opts) => provisionTeacherAccount(f, currentUser, opts),
    });
  };

  const filtered = list.filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (f.name || '').toLowerCase().includes(q) ||
      (f.email || '').toLowerCase().includes(q) ||
      (f.designation || '').toLowerCase().includes(q) ||
      (f.specialization || '').toLowerCase().includes(q)
    );
  });

  return (
    <DashboardLayout title="Faculty & Workload Management" subtitle={`${list.length} faculty records synced with Cloud Firestore`}>
      <div className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-campus-900">
            {statusMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
          <div className="relative flex-1 min-w-[240px]">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search faculty name, email, designation, expertise..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            onClick={() => setEditing({ designation: 'Assistant Professor', status: 'ACTIVE' })}
            className="px-4 py-2 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <UserPlus size={15} /> Add Faculty Member
          </button>
        </div>

        {editing && (
          <form onSubmit={handleSave} className="bg-white p-5 rounded-2xl border border-campus-200 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3">
            <h3 className="sm:col-span-3 text-sm font-bold text-slate-900">
              {editing.id ? 'Edit Faculty Member' : 'Add New Faculty Member'}
            </h3>
            <input
              type="text"
              placeholder="Full Name *"
              value={editing.name || ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="email"
              placeholder="Email Address *"
              value={editing.email || ''}
              onChange={(e) => setEditing({ ...editing, email: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <select
              value={editing.designation || 'Assistant Professor'}
              onChange={(e) => setEditing({ ...editing, designation: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="Professor">Professor (10 hrs/wk)</option>
              <option value="Associate Professor">Associate Professor (16 hrs/wk)</option>
              <option value="Assistant Professor">Assistant Professor (14 hrs/wk)</option>
            </select>
            <input
              type="tel"
              placeholder="Phone Number"
              value={editing.phone || ''}
              onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Qualification (e.g. Ph.D., M.Tech)"
              value={editing.qualification || ''}
              onChange={(e) => setEditing({ ...editing, qualification: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Specialization / Expertise"
              value={editing.specialization || ''}
              onChange={(e) => setEditing({ ...editing, specialization: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="sm:col-span-3 flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
                Save Faculty
              </button>
            </div>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="p-3">Faculty</th>
                <th className="p-3">Designation & Limit</th>
                <th className="p-3">Qualification & Specialization</th>
                <th className="p-3">Auth Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">Loading faculty directory...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No faculty members found.</td></tr>
              ) : (
                filtered.map((f) => {
                  const maxH = getWorkloadForDesignation(f.designation);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{f.name}</div>
                        <div className="text-[11px] text-slate-500">{f.email} {f.phone ? `• ${f.phone}` : ''}</div>
                      </td>
                      <td className="p-3">
                        <span className="font-semibold text-slate-800">{f.designation || 'Assistant Professor'}</span>
                        <div className="text-[11px] text-campus-700 font-semibold">Weekly Max: {maxH} hrs</div>
                      </td>
                      <td className="p-3 text-slate-600">
                        <div>{f.qualification || '—'}</div>
                        <div className="text-[11px] text-slate-400">{f.specialization || f.expertise || '—'}</div>
                      </td>
                      <td className="p-3">
                        {!isPlaceholderUid(f.uid) || f.authProvisioned ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            PROVISIONED
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            NOT LINKED
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleProvision(f)}
                          title="Provision Firebase Login"
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold inline-flex items-center gap-1"
                        >
                          <KeyRound size={12} /> Provision Login
                        </button>
                        <button
                          onClick={() => setEditing(f)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 inline-flex"
                          title="Edit"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            if (confirm(`Delete faculty record ${f.name}? (Firebase Auth user is preserved)`)) {
                              await deleteDocument(COLLECTIONS.FACULTY, getRecordDocId(f));
                              load();
                            }
                          }}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 inline-flex"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {provisionTarget && (
        <ProvisionLoginModal
          target={provisionTarget}
          onClose={() => setProvisionTarget(null)}
          onCompleted={(msg) => {
            setStatusMsg(msg);
            load();
          }}
        />
      )}
    </DashboardLayout>
  );
}

export function StudentManagementPage({ teacherMode = false }: { teacherMode?: boolean }) {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [students, setStudents] = useState<Student[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [search, setSearch] = useState('');
  const [semFilter, setSemFilter] = useState('ALL');
  const [secFilter, setSecFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);
  const [form, setForm] = useState({ usn: '', name: '', email: '', phone: '', semester: '7', section: 'A' });
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [provisionTarget, setProvisionTarget] = useState<ProvisionTarget | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([
      fetchCollection<Student>(COLLECTIONS.STUDENTS, collegeId),
      fetchCollection<Section>(COLLECTIONS.SECTIONS, collegeId).catch(() => [] as Section[]),
      fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId).catch(() => [] as Timetable[]),
    ])
      .then(([res, secs, tts]) => {
        setStudents(res.sort((a, b) => (a.usn || '').localeCompare(b.usn || '')));
        setSections(secs);
        setTimetables(tts);
      })
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const usn = form.usn.trim().toUpperCase();
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    if (!usn || !name || !email) {
      setErrorMsg('Please enter USN, Student Full Name, and Email ID.');
      return;
    }
    const sem = extractSemesterNumber(form.semester) || 7;
    const sec = normalizeSection(form.section) || 'A';
    const id = `STU_${collegeId}_${usn.replace(/[^a-zA-Z0-9]/g, '')}`;
    const s: Student = {
      id,
      studentId: id,
      collegeId,
      departmentId: currentUser?.departmentId || 'DEP_1791378689578',
      usn,
      rollNumber: usn,
      name,
      email,
      phone: form.phone.trim(),
      semester: sem,
      section: sec,
      sectionName: sec,
    };
    setSavingStudent(true);
    try {
      await saveDocument(COLLECTIONS.STUDENTS, id, s);
      setForm({ usn: '', name: '', email: '', phone: '', semester: '7', section: 'A' });
      setStatusMsg(`Student ${s.name} (${usn}) saved to Firestore.`);
      load();
    } catch (err: any) {
      setErrorMsg(
        `Unable to add student (${usn}): ${err?.message || err}. Please verify your College Admin permissions.`
      );
    } finally {
      setSavingStudent(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setErrorMsg('');
    const docId = getRecordDocId(editingStudent);
    const usn = (editingStudent.usn || '').trim().toUpperCase();
    const sem = extractSemesterNumber(String(editingStudent.semester)) || 7;
    const sec = normalizeSection(editingStudent.section) || 'A';
    try {
      await saveDocument(COLLECTIONS.STUDENTS, docId, {
        collegeId: editingStudent.collegeId || collegeId,
        name: editingStudent.name.trim(),
        email: (editingStudent.email || '').trim().toLowerCase(),
        phone: String(editingStudent.phone ?? '').trim(),
        usn,
        rollNumber: usn,
        semester: sem,
        section: sec,
        sectionName: sec,
      });
      setStatusMsg(`Updated student ${editingStudent.name} (${usn}).`);
      setEditingStudent(null);
      load();
    } catch (err: any) {
      setErrorMsg(`Unable to update student (${usn}): ${err?.message || err}`);
    }
  };

  const handleProvisionStudent = (s: Student) => {
    if (!currentUser) return;
    setProvisionTarget({
      kind: 'STUDENT',
      name: `${s.name} (${s.usn})`,
      subtitle: `Semester ${s.semester} • Section ${s.section}`,
      email: s.email || '',
      alreadyLinked: Boolean(!isPlaceholderUid(s.uid) || s.authProvisioned),
      onProvision: (opts) => provisionStudentAccount(s, currentUser, opts),
    });
  };

  const filtered = students.filter((s) => {
    if (semFilter !== 'ALL' && String(s.semester) !== semFilter) return false;
    if (secFilter !== 'ALL' && normalizeSection(s.section) !== secFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (s.name || '').toLowerCase().includes(q) ||
        (s.usn || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <DashboardLayout
      title={teacherMode ? 'My Enrolled Students' : 'Institutional Student Management'}
      subtitle={`${filtered.length} of ${students.length} students displayed`}
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-campus-900">
            {statusMsg}
          </div>
        )}

        {!teacherMode && (
          <form onSubmit={handleAdd} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <input
              type="text"
              placeholder="USN (e.g. 1HK23CS082) *"
              value={form.usn}
              onChange={(e) => setForm({ ...form, usn: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="text"
              placeholder="Student Full Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="email"
              placeholder="Email ID *"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="number"
              min={1}
              max={8}
              placeholder="Semester"
              value={form.semester}
              onChange={(e) => setForm({ ...form, semester: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Section (A/B)"
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={savingStudent}
              className="px-4 py-2 rounded-lg bg-campus-700 hover:bg-campus-800 disabled:opacity-60 text-white text-xs font-bold"
            >
              {savingStudent ? 'Adding...' : '+ Add Student'}
            </button>
          </form>
        )}

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by USN, Name, or Email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={semFilter}
            onChange={(e) => setSemFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={String(s)}>
                {formatSemesterOrdinal(s)}
              </option>
            ))}
          </select>
          <select
            value={secFilter}
            onChange={(e) => setSecFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Sections</option>
            {['A', 'B', 'C', 'D'].map((sec) => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>
        </div>

        {editingStudent && !teacherMode && (
          <form onSubmit={handleSaveEdit} className="bg-white p-5 rounded-2xl border border-campus-200 shadow-sm grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <h3 className="sm:col-span-6 text-sm font-bold text-slate-900">
              Edit Student — {editingStudent.usn}
            </h3>
            <input
              type="text"
              value={editingStudent.name || ''}
              onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })}
              placeholder="Student Name *"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg sm:col-span-2"
              required
            />
            <input
              type="email"
              value={editingStudent.email || ''}
              onChange={(e) => setEditingStudent({ ...editingStudent, email: e.target.value })}
              placeholder="Email ID *"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg sm:col-span-2"
              required
            />
            <input
              type="tel"
              value={editingStudent.phone || ''}
              onChange={(e) => setEditingStudent({ ...editingStudent, phone: e.target.value })}
              placeholder="Phone"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={8}
                value={editingStudent.semester}
                onChange={(e) => setEditingStudent({ ...editingStudent, semester: Number(e.target.value) || 7 })}
                className="w-1/2 px-2 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={editingStudent.section || ''}
                onChange={(e) => setEditingStudent({ ...editingStudent, section: e.target.value })}
                className="w-1/2 px-2 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-campus-700 text-white text-xs font-bold">
                Save Changes
              </button>
            </div>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="p-3">USN</th>
                <th className="p-3">Student Name</th>
                <th className="p-3">Email & Phone</th>
                <th className="p-3">Cohort</th>
                <th className="p-3">Assigned Class Teacher</th>
                {!teacherMode && <th className="p-3">Auth Status</th>}
                {!teacherMode && <th className="p-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={teacherMode ? 5 : 7} className="p-6 text-center text-slate-500">Loading students...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={teacherMode ? 5 : 7} className="p-6 text-center text-slate-500">No matching students found.</td></tr>
              ) : (
                filtered.map((s) => {
                  const sSem = extractSemesterNumber(s.semester);
                  const sSec = normalizeSection(s.section);
                  const secMatch = sections.find(
                    (sec) =>
                      extractSemesterNumber(sec.semester || sec.semesterNumber) === sSem &&
                      normalizeSection(sec.sectionName) === sSec &&
                      (!s.departmentId || !sec.departmentId || sec.departmentId === s.departmentId)
                  );
                  const ttMatch = timetables.find(
                    (tt) =>
                      extractSemesterNumber(tt.semester) === sSem &&
                      normalizeSection(tt.section) === sSec &&
                      (!s.departmentId || !tt.departmentId || tt.departmentId === s.departmentId)
                  );
                  const ctName = secMatch?.classTeacherName || ttMatch?.classTeacherName || '';
                  return (
                  <tr key={getRecordDocId(s)} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-campus-800">{s.usn}</td>
                    <td className="p-3 font-semibold text-slate-900">{s.name}</td>
                    <td className="p-3 text-slate-600">
                      <div>{s.email || '—'}</div>
                      <div className="text-[11px] text-slate-400">{s.phone || '—'}</div>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-campus-800 font-bold text-[10px]">
                        Sem {s.semester} • Sec {s.section}
                      </span>
                    </td>
                    <td className="p-3">
                      {ctName ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[10px]">
                          {ctName}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[10px]">
                          Not Mapped
                        </span>
                      )}
                    </td>
                    {!teacherMode && (
                      <td className="p-3">
                        {!isPlaceholderUid(s.uid) || s.authProvisioned ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            PROVISIONED
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            NOT LINKED
                          </span>
                        )}
                      </td>
                    )}
                    {!teacherMode && (
                      <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleProvisionStudent(s)}
                          title="Provision Firebase Login"
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold inline-flex items-center gap-1"
                        >
                          <KeyRound size={12} /> Provision Login
                        </button>
                        <button
                          onClick={() => setEditingStudent(s)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 inline-flex"
                          title="Edit"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={async () => {
                            if (confirm(`Remove student ${s.name}? (Firebase Auth account preserved)`)) {
                              await deleteDocument(COLLECTIONS.STUDENTS, getRecordDocId(s));
                              load();
                            }
                          }}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 inline-flex"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {provisionTarget && (
        <ProvisionLoginModal
          target={provisionTarget}
          onClose={() => setProvisionTarget(null)}
          onCompleted={(msg) => {
            setStatusMsg(msg);
            load();
          }}
        />
      )}
    </DashboardLayout>
  );
}

export function SubjectManagementPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [semFilter, setSemFilter] = useState(0);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    code: '',
    name: '',
    semester: 7,
    credits: 3,
    weeklyHoursRequired: 4,
    isLab: false,
    requiresBatch: false,
  });

  const load = () => {
    fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId).then(setSubjects);
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `SUB_${Date.now()}`;
    const sub: Subject = {
      id,
      collegeId,
      departmentId: currentUser?.departmentId || 'DEP_1791378689578',
      code: form.code.trim().toUpperCase(),
      subjectCode: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      subjectName: form.name.trim(),
      semester: form.semester,
      credits: form.credits,
      weeklyHoursRequired: form.weeklyHoursRequired,
      weeklyPeriods: form.weeklyHoursRequired,
      isLab: form.isLab,
      type: form.isLab ? 'Lab' : 'Theory',
      labDuration: form.isLab ? 2 : 1,
      requiresBatch: form.isLab ? form.requiresBatch : false,
      status: 'ACTIVE',
    };
    await saveDocument(COLLECTIONS.SUBJECTS, id, sub);
    setForm({ code: '', name: '', semester: 7, credits: 3, weeklyHoursRequired: 4, isLab: false, requiresBatch: false });
    load();
  };

  const filtered = subjects.filter((s) => {
    if (semFilter > 0 && s.semester !== semFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (s.name || s.subjectName || '').toLowerCase().includes(q) || (s.code || s.subjectCode || '').toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <DashboardLayout title="Subject & Curriculum Management" subtitle="Configure Theory & 2-Hour Laboratory subjects">
      <div className="space-y-4">
        <form onSubmit={handleAdd} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-center">
          <input
            type="text"
            placeholder="Subject Code *"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder="Subject Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="sm:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="number"
            min={1}
            max={8}
            placeholder="Sem"
            value={form.semester}
            onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="number"
            min={1}
            max={10}
            placeholder="Weekly Hrs"
            value={form.weeklyHoursRequired}
            onChange={(e) => setForm({ ...form, weeklyHoursRequired: Number(e.target.value) })}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.isLab}
                onChange={(e) => setForm({ ...form, isLab: e.target.checked, weeklyHoursRequired: e.target.checked ? 2 : 4 })}
              />
              2-Hr Lab
            </label>
            <button type="submit" className="px-3 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold flex-1">
              + Add
            </button>
          </div>
        </form>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap gap-3">
          <input
            type="text"
            placeholder="Search subjects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <select
            value={semFilter}
            onChange={(e) => setSemFilter(Number(e.target.value))}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value={0}>All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={s}>{formatSemesterOrdinal(s)}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((sub) => {
            const isLab = !!(sub.isLab || sub.lab || sub.type?.toLowerCase() === 'lab');
            return (
              <div key={sub.id} className="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-start">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {sub.code || sub.subjectCode}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        isLab ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-campus-800'
                      }`}
                    >
                      {isLab ? 'LAB (2h Block)' : 'THEORY'}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 mt-1.5">{sub.name || sub.subjectName}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Semester {sub.semester} • {sub.weeklyHoursRequired || sub.credits} hrs/week
                  </p>
                </div>
                <button
                  onClick={async () => {
                    if (confirm(`Delete subject ${sub.name}?`)) {
                      await deleteDocument(COLLECTIONS.SUBJECTS, sub.id);
                      load();
                    }
                  }}
                  className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function RoomsAndLabsPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [tab, setTab] = useState<'CLASSROOMS' | 'LABS'>('CLASSROOMS');
  const [form, setForm] = useState({ roomNumber: '', building: 'Main Block', capacity: 60, hasProjector: true });

  const load = () => {
    fetchCollection<Classroom>(COLLECTIONS.CLASSROOMS, collegeId).then(setClassrooms);
    fetchCollection<Laboratory>(COLLECTIONS.LABORATORIES, collegeId).then(setLabs);
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === 'CLASSROOMS') {
      const id = `CR_${Date.now()}`;
      await saveDocument(COLLECTIONS.CLASSROOMS, id, {
        id,
        collegeId,
        roomNumber: form.roomNumber.trim(),
        buildingBlock: form.building.trim(),
        building: form.building.trim(),
        capacity: form.capacity,
        available: true,
        hasProjector: form.hasProjector,
        hasLabEquipment: false,
      });
    } else {
      const id = `LAB_${Date.now()}`;
      await saveDocument(COLLECTIONS.LABORATORIES, id, {
        id,
        collegeId,
        departmentId: currentUser?.departmentId || 'DEP_1791378689578',
        labName: form.roomNumber.trim(),
        roomNumber: form.roomNumber.trim(),
        labNumber: form.roomNumber.trim(),
        capacity: form.capacity,
        labType: form.building.trim() || 'Computer Lab',
        hasProjector: form.hasProjector,
      });
    }
    setForm({ roomNumber: '', building: 'Main Block', capacity: tab === 'CLASSROOMS' ? 60 : 30, hasProjector: true });
    load();
  };

  return (
    <DashboardLayout title="Classrooms & Laboratories" subtitle="Physical infrastructure inventory synced with Firestore">
      <div className="space-y-4">
        <div className="flex gap-2">
          <button
            onClick={() => setTab('CLASSROOMS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              tab === 'CLASSROOMS' ? 'bg-campus-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            Classrooms ({classrooms.length})
          </button>
          <button
            onClick={() => setTab('LABS')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              tab === 'LABS' ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            Laboratories ({labs.length})
          </button>
        </div>

        <form onSubmit={handleAdd} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder={tab === 'CLASSROOMS' ? 'Room Number (e.g. 101)' : 'Lab Name / Number (e.g. Lab 202)'}
            value={form.roomNumber}
            onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder={tab === 'CLASSROOMS' ? 'Building Block' : 'Lab Type'}
            value={form.building}
            onChange={(e) => setForm({ ...form, building: e.target.value })}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="number"
            placeholder="Capacity"
            value={form.capacity}
            onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button type="submit" className="px-4 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
            + Add {tab === 'CLASSROOMS' ? 'Classroom' : 'Laboratory'}
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tab === 'CLASSROOMS'
            ? classrooms.map((r) => (
                <div key={r.id} className="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <Layers size={15} className="text-campus-700" />
                      <span className="font-bold text-sm text-slate-900">Room {r.roomNumber}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {r.buildingBlock || r.building || 'Block A'} • Capacity: {r.capacity}
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      await deleteDocument(COLLECTIONS.CLASSROOMS, r.id);
                      load();
                    }}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            : labs.map((l) => (
                <div key={l.id} className="bg-white p-4 rounded-xl border border-emerald-200 flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <Cpu size={15} className="text-emerald-700" />
                      <span className="font-bold text-sm text-slate-900">{l.labName || l.roomNumber}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Room {l.roomNumber} • {l.labType || 'Computer Lab'} • Cap: {l.capacity}
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      await deleteDocument(COLLECTIONS.LABORATORIES, l.id);
                      load();
                    }}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function AcademicStructurePage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [departments, setDepartments] = useState<Department[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [teacherOptions, setTeacherOptions] = useState<{ uid: string; facultyId?: string; name: string }[]>([]);
  const [deptForm, setDeptForm] = useState({ name: '', code: '' });
  const [semNum, setSemNum] = useState(7);
  const [secForm, setSecForm] = useState({ semester: 7, sectionName: 'A', studentCount: 60, classTeacherUid: '' });

  const load = () => {
    fetchCollection<Department>(COLLECTIONS.DEPARTMENTS, collegeId).then(setDepartments);
    fetchCollection<Semester>(COLLECTIONS.SEMESTERS, collegeId).then(setSemesters);
    fetchCollection<Section>(COLLECTIONS.SECTIONS, collegeId).then(setSections);
    Promise.all([
      fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId).catch(() => [] as Faculty[]),
      getDocs(query(collection(db, COLLECTIONS.USERS), where('collegeId', '==', collegeId)))
        .then((s) => s.docs.map((d) => ({ uid: d.id, ...(d.data() as any) } as User)))
        .catch(() => [] as User[]),
    ]).then(([facs, usrs]) => {
      const opts = usrs
        .filter((u) => {
          const r = String(u.role || '').toUpperCase();
          return (r === 'TEACHER' || r === 'FACULTY') && u.active !== false && u.deleted !== true;
        })
        .map((u) => {
          const fac = facs.find(
            (f) => f.uid === u.uid || (u.email && (f.email || '').toLowerCase() === u.email.toLowerCase())
          );
          return {
            uid: u.uid,
            facultyId: fac?.id || u.facultyId,
            name: u.name || fac?.name || u.email || 'Teacher',
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      setTeacherOptions(opts);
    });
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  return (
    <DashboardLayout title="Departments, Semesters & Sections" subtitle="Academic cohort taxonomy synced with Firestore">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Departments */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookOpen size={16} className="text-campus-700" /> Departments ({departments.length})
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const id = `DEP_${Date.now()}`;
              await saveDocument(COLLECTIONS.DEPARTMENTS, id, {
                id,
                collegeId,
                name: deptForm.name.trim(),
                departmentName: deptForm.name.trim(),
                code: deptForm.code.trim().toUpperCase(),
                departmentCode: deptForm.code.trim().toUpperCase(),
              });
              setDeptForm({ name: '', code: '' });
              load();
            }}
            className="space-y-2"
          >
            <input
              type="text"
              placeholder="Department Name"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Code (e.g. CSE)"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
                <Plus size={14} />
              </button>
            </div>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {departments.map((d) => (
              <div key={d.id} className="py-2 flex justify-between items-center">
                <div>
                  <span className="font-bold text-slate-800">{d.name || d.departmentName}</span>
                  <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100">{d.code || d.departmentCode}</span>
                </div>
                <button onClick={() => deleteDocument(COLLECTIONS.DEPARTMENTS, d.id).then(load)} className="text-red-500">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Semesters */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Semesters ({semesters.length})</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const id = `SEM_${semNum}_${Date.now()}`;
              await saveDocument(COLLECTIONS.SEMESTERS, id, {
                id,
                collegeId,
                departmentId: departments[0]?.id || 'DEP_1791378689578',
                semesterNumber: semNum,
                semesterName: formatSemesterOrdinal(semNum),
                academicYear: '2026-27',
              });
              load();
            }}
            className="flex gap-2"
          >
            <select
              value={semNum}
              onChange={(e) => setSemNum(Number(e.target.value))}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>{formatSemesterOrdinal(s)}</option>
              ))}
            </select>
            <button type="submit" className="px-3 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
              + Add
            </button>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {semesters.map((s) => (
              <div key={s.id} className="py-2 flex justify-between items-center">
                <span className="font-bold text-slate-800">{s.semesterName || formatSemesterOrdinal(s.semesterNumber)}</span>
                <button onClick={() => deleteDocument(COLLECTIONS.SEMESTERS, s.id).then(load)} className="text-red-500">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Sections */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Sections &amp; Class Teachers ({sections.length})</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const id = `SEC_${secForm.semester}_${secForm.sectionName.toUpperCase()}_${Date.now()}`;
              const ct = teacherOptions.find((t) => t.uid === secForm.classTeacherUid);
              await saveDocument(COLLECTIONS.SECTIONS, id, {
                id,
                collegeId,
                departmentId: departments[0]?.id || 'DEP_1791378689578',
                semester: secForm.semester,
                semesterNumber: secForm.semester,
                sectionName: secForm.sectionName.trim().toUpperCase(),
                studentCount: secForm.studentCount,
                ...(ct
                  ? {
                      classTeacherUid: ct.uid,
                      classTeacherId: ct.facultyId || ct.uid,
                      classTeacherName: ct.name,
                    }
                  : {}),
              });
              load();
            }}
            className="space-y-2"
          >
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                max={8}
                value={secForm.semester}
                onChange={(e) => setSecForm({ ...secForm, semester: Number(e.target.value) })}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                placeholder="Sem"
              />
              <input
                type="text"
                value={secForm.sectionName}
                onChange={(e) => setSecForm({ ...secForm, sectionName: e.target.value })}
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                placeholder="Sec (A/B)"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
                + Add
              </button>
            </div>
            <select
              value={secForm.classTeacherUid}
              onChange={(e) => setSecForm({ ...secForm, classTeacherUid: e.target.value })}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Assign Class Teacher (recommended for Medical Claims)</option>
              {teacherOptions.map((t) => (
                <option key={t.uid} value={t.uid}>
                  {t.name}
                </option>
              ))}
            </select>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {sections.map((sec) => (
              <div key={sec.id} className="py-2.5 space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-800">
                    Sem {sec.semester || sec.semesterNumber} • Section {sec.sectionName} ({sec.studentCount || 60} students)
                  </span>
                  <button onClick={() => deleteDocument(COLLECTIONS.SECTIONS, sec.id).then(load)} className="text-red-500">
                    <Trash2 size={13} />
                  </button>
                </div>
                <select
                  value={sec.classTeacherUid || ''}
                  onChange={async (e) => {
                    const chosen = teacherOptions.find((t) => t.uid === e.target.value);
                    await saveDocument(COLLECTIONS.SECTIONS, sec.id, {
                      classTeacherUid: chosen?.uid || '',
                      classTeacherId: chosen?.facultyId || chosen?.uid || '',
                      classTeacherName: chosen?.name || '',
                    });
                    load();
                  }}
                  className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50"
                >
                  <option value="">
                    {sec.classTeacherName ? `Mapped: ${sec.classTeacherName} (Select to link UID)` : 'Unassigned — Select Class Teacher'}
                  </option>
                  {teacherOptions.map((t) => (
                    <option key={t.uid} value={t.uid}>
                      Class Teacher: {t.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
