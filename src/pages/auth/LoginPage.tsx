import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const APPLICATION_MODULES = [
  'AI-Based Timetable Generation',
  'Faculty and Student Management',
  'Academic Scheduling and Class Management',
  'Attendance Management',
  'Examination and Internal Assessment Management',
  'Teacher and Student Dashboards',
  'Reports and Analytics',
  'Notifications and Academic Updates',
  'Android and Website Integration',
];

export function LoginPage() {
  const { loginStandard, resendVerification, logout } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unverifiedNotice, setUnverifiedNotice] = useState<{ role: string; email: string } | null>(null);

  const routeByRole = (role: string) => {
    const r = (role || '').toUpperCase();
    if (r === 'OFFICIAL_OWNER') navigate('/owner');
    else if (r === 'COLLEGE_ADMIN' || r === 'ADMIN' || r === 'HOD') navigate('/admin');
    else if (r === 'TEACHER') navigate('/teacher');
    else navigate('/student');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your college email and password.');
      return;
    }
    setLoading(true);
    try {
      const { user, emailVerified } = await loginStandard(email, password);
      if (!emailVerified && user.role !== 'COLLEGE_ADMIN' && user.role !== 'OFFICIAL_OWNER') {
        setUnverifiedNotice({ role: user.role, email: user.email });
      } else {
        routeByRole(user.role);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError(
          'Incorrect email or password, or this account is not yet active in Firebase Authentication. Verify your credentials or use Forgot Password to set a password.'
        );
      } else if (code === 'auth/too-many-requests') {
        setError('Too many failed sign-in attempts. Please wait a moment or reset your password.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network connection error while contacting Firebase Authentication.');
      } else {
        setError(err?.message || 'Sign-in failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-campus-900 via-campus-800 to-campus-700">
      {/* Left Application Information Panel */}
      <div className="hidden lg:flex lg:w-[54%] flex-col justify-between p-10 xl:p-14 text-white">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white p-1.5 shadow-lg shrink-0 flex items-center justify-center">
            <img
              src="/assets/campusscheduler_logo.png"
              alt="CampusSchedulerAI Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">CampusSchedulerAI</h1>
            <p className="text-xs font-medium text-blue-100 mt-0.5">
              AI-Powered Academic Management System
            </p>
          </div>
        </div>

        <div className="space-y-6 max-w-2xl my-auto py-8">
          <div className="space-y-3">
            <h2 className="text-3xl xl:text-4xl font-extrabold leading-tight tracking-tight text-white">
              CampusSchedulerAI — AI-Powered Academic Management System
            </h2>
            <p className="text-sm xl:text-[15px] text-blue-100 leading-relaxed">
              CampusSchedulerAI is an integrated academic management platform designed to simplify college operations through intelligent timetable scheduling, faculty and student management, attendance tracking, academic planning, examination management, and real-time notifications. It connects administrators, faculty, and students through a centralized system, providing easy access to their respective academic activities and information.
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-sm rounded-2xl border border-white/15 p-5 space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-100">
              Application Modules
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
              {APPLICATION_MODULES.map((moduleName) => (
                <li key={moduleName} className="flex items-start gap-2.5 text-xs xl:text-[13px] text-white font-medium leading-snug">
                  <CheckCircle2 size={15} className="text-blue-200 shrink-0 mt-0.5" />
                  <span>{moduleName}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="text-xs text-blue-200/90">
          CampusSchedulerAI Academic Management Platform
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-campus-50">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-7 sm:p-8 space-y-6">
          <div className="text-center space-y-2.5">
            <div className="flex items-center justify-center gap-3 lg:hidden">
              <div className="w-14 h-14 rounded-2xl bg-campus-50 p-1.5 border border-campus-200 shadow-sm flex items-center justify-center shrink-0">
                <img
                  src="/assets/campusscheduler_logo.png"
                  alt="CampusSchedulerAI Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="text-left">
                <p className="text-lg font-extrabold text-slate-900 leading-tight">CampusSchedulerAI</p>
                <p className="text-[11px] font-medium text-campus-700">
                  AI-Powered Academic Management System
                </p>
              </div>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900">Portal Sign In</h2>
            <p className="text-xs text-slate-500">
              Sign in with your CampusSchedulerAI Firebase credentials
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <ShieldAlert size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {unverifiedNotice ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
              <p className="text-sm font-bold text-amber-900">Email Verification Pending</p>
              <p className="text-xs text-amber-800">
                Your email ({unverifiedNotice.email}) is pending verification. You can continue to your dashboard or resend the verification email.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => routeByRole(unverifiedNotice.role)}
                  className="px-3 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold hover:bg-campus-800"
                >
                  Continue to Dashboard
                </button>
                <button
                  onClick={async () => {
                    await resendVerification();
                    alert('Verification email dispatched!');
                  }}
                  className="px-3 py-2 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold"
                >
                  Resend Email
                </button>
                <button
                  onClick={async () => {
                    await logout();
                    setUnverifiedNotice(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs text-slate-600 hover:underline"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Institutional / Registered Email
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your institutional email"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-campus-600 focus:border-campus-600 outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-campus-600 focus:border-campus-600 outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <Link to="/forgot-password" className="text-campus-700 font-semibold hover:underline">
                  Forgot Password?
                </Link>
                <Link to="/register" className="text-slate-600 font-medium hover:text-campus-700">
                  Create Account
                </Link>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white font-bold text-sm shadow-md shadow-campus-700/20 disabled:opacity-60 transition-all"
              >
                {loading ? 'Authenticating with Firebase...' : 'Sign In to Dashboard'}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-slate-200 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <Link
                to="/college-register"
                className="text-campus-700 font-bold hover:underline"
              >
                Register College / Get Access
              </Link>
              <Link
                to="/about"
                className="text-slate-600 font-semibold hover:text-campus-700 hover:underline"
              >
                About CampusSchedulerAI
              </Link>
            </div>
            <p className="text-center text-[11px] text-slate-400">
              Secured by Firebase Authentication
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
