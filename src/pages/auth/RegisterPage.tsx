import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  GraduationCap,
  Mail,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { fetchAllCollection, fetchCollection } from '../../services/firestoreService';
import { College, Department, Section } from '../../types/models';
import { CollegeRegisterWorkflow } from './CollegeRegisterPage';

type RegisterRoleChoice = 'STUDENT' | 'TEACHER' | 'COLLEGE_ADMIN';

export function RegisterPage() {
  const { registerAccount } = useAuth();
  const [role, setRole] = useState<RegisterRoleChoice>('STUDENT');
  const [colleges, setColleges] = useState<College[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [sections, setSections] = useState<Section[]>([]);

  const [collegeId, setCollegeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Teacher fields
  const [subjectName, setSubjectName] = useState('');
  const [designation, setDesignation] = useState('Assistant Professor');
  const [qualification, setQualification] = useState('');
  const [employeeId, setEmployeeId] = useState('');

  // Student fields
  const [usn, setUsn] = useState('');
  const [semesterNumber, setSemesterNumber] = useState(1);
  const [section, setSection] = useState('A');
  const [batch, setBatch] = useState('B1');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');

  useEffect(() => {
    fetchAllCollection<College>(COLLECTIONS.COLLEGES).then((list) => {
      const activeCols = list.filter((c) => c.active !== false);
      setColleges(activeCols);
      if (activeCols.length > 0) {
        setCollegeId(activeCols[0].id);
      } else if (list.length > 0) {
        setColleges(list);
        setCollegeId(list[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!collegeId) return;
    Promise.all([
      fetchCollection<Department>(COLLECTIONS.DEPARTMENTS, collegeId).catch(() => [] as Department[]),
      fetchCollection<Section>(COLLECTIONS.SECTIONS, collegeId).catch(() => [] as Section[]),
    ]).then(([depts, secs]) => {
      setDepartments(depts);
      setSections(secs);
      if (depts.length > 0) {
        setDepartmentId((prev) =>
          depts.some((d) => d.id === prev) ? prev : depts[0].id
        );
      } else {
        setDepartmentId('DEP_CSE');
      }
    });
  }, [collegeId]);

  const availableSectionNames = Array.from(
    new Set([
      ...sections
        .filter((s) => !departmentId || !s.departmentId || s.departmentId === departmentId)
        .map((s) => (s.sectionName || '').trim().toUpperCase())
        .filter(Boolean),
      'A',
      'B',
      'C',
    ])
  ).sort();

  const handleTeacherOrStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPendingMessage('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }
    if (!collegeId) {
      setError('Please select an approved college.');
      return;
    }
    if (role === 'STUDENT' && !usn.trim()) {
      setError('USN / Student ID is required for student registration.');
      return;
    }
    if (role === 'TEACHER' && !subjectName.trim()) {
      setError('Primary Subject / Expertise is required for teacher registration.');
      return;
    }

    const selectedCollege = colleges.find((c) => c.id === collegeId);
    const selectedDept = departments.find((d) => d.id === departmentId);
    const deptName = selectedDept?.name || selectedDept?.departmentName || 'Computer Science and Engineering';

    setLoading(true);
    try {
      const res = await registerAccount({
        name,
        email,
        password,
        phone,
        role,
        collegeId,
        collegeName: selectedCollege?.name || 'CampusSchedulerAI Institution',
        departmentId: selectedDept?.id || departmentId || 'DEP_CSE',
        departmentName: deptName,
        ...(role === 'TEACHER'
          ? {
              subjectName,
              designation,
              qualification,
              employeeId,
            }
          : {
              usn,
              semester: `Semester ${semesterNumber}`,
              semesterNumber,
              section,
              batch,
            }),
      });
      setPendingMessage(res.message);
    } catch (err: any) {
      setError(err?.message || 'Registration failed. Please verify your details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-campus-50 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-campus-700 hover:underline"
          >
            <ArrowLeft size={15} /> Back to Portal Sign In
          </Link>
          <div className="flex items-center gap-2">
            <img
              src="/assets/campusscheduler_logo.png"
              alt="CampusSchedulerAI"
              className="w-8 h-8 object-contain"
            />
            <span className="text-sm font-extrabold text-slate-900">CampusSchedulerAI</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">Create New Account</h1>
            <p className="text-xs text-slate-500 mt-1">
              Select your institutional role to continue. Teachers &amp; Students require College Admin approval; College Admins complete Institutional Subscription &amp; Official Owner verification.
            </p>
          </div>

          {/* Dynamic Role Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                key: 'STUDENT' as const,
                title: 'Student',
                desc: 'Enroll under your college, dept, semester & section',
                icon: <GraduationCap size={18} />,
              },
              {
                key: 'TEACHER' as const,
                title: 'Teacher / Faculty',
                desc: 'Faculty onboarding subject to College Admin approval',
                icon: <Users size={18} />,
              },
              {
                key: 'COLLEGE_ADMIN' as const,
                title: 'College Admin',
                desc: 'Institutional registration & subscription setup',
                icon: <Building2 size={18} />,
              },
            ].map((item) => {
              const selected = role === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setRole(item.key);
                    setError('');
                    setPendingMessage('');
                  }}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    selected
                      ? 'border-campus-700 bg-campus-50 ring-2 ring-campus-200'
                      : 'border-slate-200 hover:border-campus-400'
                  }`}
                >
                  <div className={`mb-2 ${selected ? 'text-campus-700' : 'text-slate-500'}`}>
                    {item.icon}
                  </div>
                  <p className="text-sm font-extrabold text-slate-900">{item.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.desc}</p>
                </button>
              );
            })}
          </div>

          {role === 'COLLEGE_ADMIN' ? (
            <CollegeRegisterWorkflow embedded />
          ) : pendingMessage ? (
            <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={26} />
                <div className="space-y-1">
                  <h2 className="text-base font-extrabold text-emerald-900">
                    Registration Pending Approval
                  </h2>
                  <p className="text-xs sm:text-sm text-emerald-800 leading-relaxed">
                    {pendingMessage}
                  </p>
                </div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-emerald-200 text-xs text-slate-700 space-y-1">
                <p><strong>Applicant Name:</strong> {name}</p>
                <p><strong>Email:</strong> {email}</p>
                <p><strong>Requested Role:</strong> {role}</p>
                <p><strong>Approval Status:</strong> Pending College Admin Verification</p>
              </div>
              <Link
                to="/login"
                className="inline-block px-5 py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold"
              >
                Return to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleTeacherOrStudentSubmit} className="space-y-4">
              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name *"
                  className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  required
                />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="College Email Address *"
                  className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  required
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone Number *"
                  className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  required
                />
                <select
                  value={collegeId}
                  onChange={(e) => setCollegeId(e.target.value)}
                  className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  required
                >
                  {colleges.length === 0 && (
                    <option value="">Loading approved colleges...</option>
                  )}
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Department *
                  </label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    required
                  >
                    {departments.length === 0 && (
                      <option value="DEP_CSE">Computer Science &amp; Engineering</option>
                    )}
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name || d.departmentName} ({d.code || d.departmentCode})
                      </option>
                    ))}
                  </select>
                </div>

                {role === 'TEACHER' ? (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Primary Subject / Specialization *
                      </label>
                      <input
                        type="text"
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="e.g. Machine Learning, Cloud Computing"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                        required
                      />
                    </div>
                    <input
                      type="text"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder="Designation (e.g. Assistant Professor)"
                      className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                    />
                    <input
                      type="text"
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      placeholder="Employee ID (optional)"
                      className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                    />
                    <input
                      type="text"
                      value={qualification}
                      onChange={(e) => setQualification(e.target.value)}
                      placeholder="Qualification (e.g. M.Tech, Ph.D)"
                      className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl sm:col-span-2"
                    />
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        USN / Student ID *
                      </label>
                      <input
                        type="text"
                        value={usn}
                        onChange={(e) => setUsn(e.target.value)}
                        placeholder="e.g. 1HK22CS045"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                        required
                      />
                    </div>
                    <select
                      value={semesterNumber}
                      onChange={(e) => setSemesterNumber(Number(e.target.value))}
                      className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          Semester {n}
                        </option>
                      ))}
                    </select>
                    <select
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      {availableSectionNames.map((secName) => (
                        <option key={secName} value={secName}>
                          Section {secName}
                        </option>
                      ))}
                    </select>
                    <select
                      value={batch}
                      onChange={(e) => setBatch(e.target.value)}
                      className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white sm:col-span-2"
                    >
                      <option value="B1">Lab Batch B1</option>
                      <option value="B2">Lab Batch B2</option>
                      <option value="ALL">All / Unassigned</option>
                    </select>
                  </>
                )}

                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 characters) *"
                  className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  required
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm Password *"
                  className="px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-campus-700 hover:bg-campus-800 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm"
              >
                <UserPlus size={16} />
                {loading ? 'Submitting Registration...' : `Submit ${role === 'TEACHER' ? 'Teacher' : 'Student'} Registration`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { sendResetEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ ok?: string; err?: string }>({});
  const [loading, setLoading] = useState(false);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus({});
    try {
      await sendResetEmail(email);
      setStatus({ ok: `Password reset email sent to ${email}. Check your inbox & spam folder.` });
    } catch (err: any) {
      setStatus({ err: err?.message || 'Failed to send reset link.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-campus-50 p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8 space-y-5">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-campus-700">
          <ArrowLeft size={14} /> Back to Sign In
        </Link>
        <h1 className="text-2xl font-extrabold text-slate-900">Reset Password</h1>
        <p className="text-xs text-slate-500">Enter your registered Firebase email to receive a reset link.</p>

        {status.ok && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{status.ok}</div>}
        {status.err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{status.err}</div>}

        <form onSubmit={handleReset} className="space-y-4">
          <div className="relative">
            <Mail size={16} className="absolute left-3 top-3 text-slate-400" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Registered Email"
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white font-bold text-sm"
          >
            {loading ? 'Sending Link...' : 'Send Password Reset Email'}
          </button>
        </form>
      </div>
    </div>
  );
}
