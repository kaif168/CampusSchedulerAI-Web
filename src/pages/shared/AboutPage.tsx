import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Info,
  MessageCircle,
  Phone,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DashboardLayout } from '../../components/Layout';
import { OFFICIAL_CONTACT_PHONE } from '../../services/platformService';

const IMPLEMENTED_FEATURES = [
  'AI-Based Timetable Generation',
  'College Administration',
  'Faculty Management',
  'Student Management',
  'Academic Scheduling',
  'Attendance Management',
  'Examination Management',
  'Teacher and Student Dashboards',
  'Reports and Analytics',
  'Notifications and Announcements',
  'Android and Website Integration',
];

const DEVELOPER_TEAM = [
  {
    name: 'Mohammad Kaif',
    initials: 'MK',
    role: 'Platform Architecture, AI Engine & Full-Stack Engineering',
    accent: 'from-campus-800 to-campus-600',
  },
  {
    name: 'Riyaz Ahmed Ruheena tabasum',
    initials: 'RA',
    role: 'System Design, Academic Modules & Quality Engineering',
    accent: 'from-indigo-700 to-blue-600',
  },
  {
    name: 'S B Nusrath Fathima',
    initials: 'SN',
    role: 'UI/UX Engineering, Firebase Integration & Verification',
    accent: 'from-teal-700 to-emerald-600',
  },
];

function AboutContent() {
  return (
    <div className="space-y-6">
      {/* Header Overview Card */}
      <section className="bg-gradient-to-br from-campus-900 via-campus-800 to-campus-700 rounded-2xl p-6 sm:p-8 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white p-1.5 shadow-md shrink-0 flex items-center justify-center">
            <img
              src="/assets/campusscheduler_logo.png"
              alt="CampusSchedulerAI Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-blue-100">
              <Info size={12} /> About CampusSchedulerAI
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold mt-1.5 tracking-tight">
              CampusSchedulerAI
            </h2>
            <p className="text-xs sm:text-sm text-blue-100 mt-1">
              AI-Powered Academic Management &amp; Timetable Scheduling Platform
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-3 text-xs sm:text-sm text-blue-50 leading-relaxed max-w-4xl">
          <p>
            CampusSchedulerAI is an AI-powered academic management and timetable scheduling platform designed to simplify college administration and academic operations.
          </p>
          <p>
            It provides an integrated environment for college administrators, faculty members, and students to manage academic activities, intelligent timetable generation, attendance, examinations, notifications, and academic information.
          </p>
          <p>
            The platform connects its Android and web applications through a shared Firebase backend to provide a consistent academic management experience.
          </p>
        </div>
      </section>

      {/* Main Features */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">Main Platform Features</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Implemented modules synchronized across Website and Android
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {IMPLEMENTED_FEATURES.map((feat) => (
            <div
              key={feat}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-campus-50/70 border border-campus-100 text-xs font-semibold text-slate-800"
            >
              <CheckCircle2 size={16} className="text-campus-700 shrink-0" />
              <span>{feat}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Developed By */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users size={18} className="text-campus-700" />
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Developed By</h3>
            <p className="text-xs text-slate-500">CampusSchedulerAI Project &amp; Engineering Team</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {DEVELOPER_TEAM.map((member, idx) => (
            <div
              key={member.name}
              className="p-5 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col items-start gap-3 hover:border-campus-300 transition-colors"
            >
              <div className="flex items-center gap-3 w-full">
                <div
                  className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${member.accent} text-white flex items-center justify-center font-extrabold text-base shadow-sm shrink-0`}
                >
                  {member.initials}
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-campus-700">
                    Developer #{idx + 1}
                  </span>
                  <h4 className="text-sm font-extrabold text-slate-900 leading-snug">
                    {member.name}
                  </h4>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{member.role}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Contact Us */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Contact Us</h3>
            <p className="text-xs text-slate-500 mt-1">
              Reach the CampusSchedulerAI team for institutional onboarding, subscriptions, or technical support.
            </p>
            <p className="text-sm font-bold text-slate-800 mt-2">
              Phone:{' '}
              <a
                href={`tel:${OFFICIAL_CONTACT_PHONE}`}
                className="text-campus-700 hover:underline font-extrabold"
              >
                {OFFICIAL_CONTACT_PHONE}
              </a>
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <a
              href={`tel:${OFFICIAL_CONTACT_PHONE}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Phone size={15} /> Call {OFFICIAL_CONTACT_PHONE}
            </a>
            <a
              href={`https://wa.me/91${OFFICIAL_CONTACT_PHONE}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <MessageCircle size={15} /> WhatsApp {OFFICIAL_CONTACT_PHONE}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

export function AboutPage() {
  const { currentUser } = useAuth();

  if (currentUser) {
    return (
      <DashboardLayout
        title="About CampusSchedulerAI"
        subtitle="Platform Overview, Team & Contact Information"
      >
        <AboutContent />
      </DashboardLayout>
    );
  }

  return (
    <div className="min-h-screen bg-campus-50 py-8 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-campus-700 hover:underline"
          >
            <ArrowLeft size={15} /> Back to Portal Sign In
          </Link>
          <Link
            to="/college-register"
            className="px-3.5 py-2 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold"
          >
            Register College / Get Access
          </Link>
        </div>
        <AboutContent />
      </div>
    </div>
  );
}
