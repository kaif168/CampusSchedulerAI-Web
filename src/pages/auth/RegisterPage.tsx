import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, UserPlus } from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { fetchAllCollection } from '../../services/firestoreService';
import { College } from '../../types/models';

export function RegisterPage() {
  const { registerAccount } = useAuth();
  const navigate = useNavigate();
  const [colleges, setColleges] = useState<College[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('STUDENT');
  const [collegeId, setCollegeId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllCollection<College>(COLLECTIONS.COLLEGES).then((list) => {
      setColleges(list);
      if (list.length > 0) setCollegeId(list[0].id);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    setLoading(true);
    try {
      const col = colleges.find((c) => c.id === collegeId);
      const user = await registerAccount({
        name,
        email,
        password,
        phone,
        role,
        collegeId: collegeId || 'COLLEGE_1789406176044',
        collegeName: col?.name || 'HKBK College of Engineering',
      });
      if (user.role === 'COLLEGE_ADMIN') navigate('/admin');
      else if (user.role === 'TEACHER') navigate('/teacher');
      else navigate('/student');
    } catch (err: any) {
      setError(err?.message || 'Registration failed.');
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
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Register Campus Account</h1>
          <p className="text-xs text-slate-500 mt-1">
            Creates a new Firebase account connected to CampusSchedulerAI. Existing Android users should{' '}
            <Link to="/login" className="text-campus-700 font-semibold hover:underline">
              Sign In directly
            </Link>{' '}
            with their existing email and password.
          </p>
        </div>

        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
            required
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Address"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
            required
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone Number"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
            >
              <option value="STUDENT">STUDENT</option>
              <option value="TEACHER">TEACHER</option>
              <option value="COLLEGE_ADMIN">COLLEGE_ADMIN</option>
            </select>
            <select
              value={collegeId}
              onChange={(e) => setCollegeId(e.target.value)}
              className="px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
            >
              {colleges.length === 0 && <option value="COLLEGE_1789406176044">HKBK College</option>}
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <UserPlus size={16} />
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>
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
