import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building,
  Calendar,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  RefreshCw,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { fetchCollection } from '../../services/firestoreService';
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

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchCollection(COLLECTIONS.DEPARTMENTS, collegeId),
      fetchCollection(COLLECTIONS.FACULTY, collegeId),
      fetchCollection(COLLECTIONS.STUDENTS, collegeId),
      fetchCollection(COLLECTIONS.SUBJECTS, collegeId),
      fetchCollection(COLLECTIONS.CLASSROOMS, collegeId),
      fetchCollection(COLLECTIONS.LABORATORIES, collegeId),
      fetchCollection(COLLECTIONS.CLASS_ASSIGNMENTS, collegeId),
      fetchCollection(COLLECTIONS.TIMETABLES, collegeId),
    ])
      .then(([deps, fac, stu, sub, cr, lab, ca, tt]) => {
        setCounts({
          departments: deps.length,
          faculty: fac.length,
          students: stu.length,
          subjects: sub.length,
          classrooms: cr.length,
          laboratories: lab.length,
          assignments: ca.length,
          timetables: tt.length,
        });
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
