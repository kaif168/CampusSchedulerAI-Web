import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function OfficialLoginPage() {
  const { loginOfficialOwner } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await loginOfficialOwner(email, password);
      navigate('/owner');
    } catch (err: any) {
      setError(err?.message || 'Official Owner authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-campus-900 to-slate-900 p-6">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 space-y-6 border border-slate-200">
        <div className="flex items-center justify-between">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-campus-700">
            <ArrowLeft size={14} /> Standard Portal
          </Link>
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-campus-100 text-campus-800">
            PLATFORM GOVERNANCE
          </span>
        </div>

        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-xl bg-campus-800 text-white flex items-center justify-center">
            <ShieldCheck size={24} />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">Official Owner Login</h1>
          <p className="text-xs text-slate-500">
            Verified against Firebase Authentication & Firestore <code className="bg-slate-100 px-1 rounded">officialOwners</code>
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Email</label>
            <div className="relative">
              <Mail size={16} className="absolute left-3 top-3 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Authorized official owner email"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-campus-700 outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Password</label>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-3 text-slate-400" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Firebase password"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-campus-700 outline-none"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-campus-800 hover:bg-campus-900 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <KeyRound size={16} />
            {loading ? 'Verifying Authorization...' : 'Authenticate Official Owner'}
          </button>
        </form>
      </div>
    </div>
  );
}
