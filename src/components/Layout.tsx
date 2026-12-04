import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  Info,
  KeyRound,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquare,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { subscribeUserUnreadCount } from '../services/platformService';
import { getCollegeLogoUrl } from '../utils/collegeIdentity';

export interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  section?: string;
}

export function getNavItemsForRole(role: string): NavItem[] {
  const r = (role || '').toUpperCase();
  if (r === 'OFFICIAL_OWNER') {
    return [
      { label: 'Platform Overview', to: '/owner', icon: <LayoutDashboard size={18} />, section: 'Command Center' },
      { label: 'Broadcast & Announcements', to: '/owner/updates', icon: <Radio size={18} />, section: 'Command Center' },
      { label: 'Payments & Subscriptions', to: '/owner/payments', icon: <CreditCard size={18} />, section: 'Command Center' },
      { label: 'Colleges & Tenants', to: '/owner/colleges', icon: <Building2 size={18} />, section: 'Tenants & Users' },
      { label: 'College Admins', to: '/owner/admins', icon: <ShieldCheck size={18} />, section: 'Tenants & Users' },
      { label: 'Registered Teachers', to: '/owner/teachers', icon: <Users size={18} />, section: 'Tenants & Users' },
      { label: 'Registered Students', to: '/owner/students', icon: <GraduationCap size={18} />, section: 'Tenants & Users' },
      { label: 'Admin Profile Requests', to: '/owner/profile-requests', icon: <UserCheck size={18} />, section: 'Governance' },
      { label: 'Admin Support Tickets', to: '/owner/feedback', icon: <LifeBuoy size={18} />, section: 'Governance' },
      { label: 'Owner Access Control', to: '/owner/access', icon: <KeyRound size={18} />, section: 'Governance' },
      { label: 'Cross-Tenant Analytics', to: '/owner/analytics', icon: <BarChart3 size={18} />, section: 'Governance' },
      { label: 'System Governance & Audit', to: '/owner/governance', icon: <Activity size={18} />, section: 'Governance' },
      { label: 'Settings', to: '/settings', icon: <Settings size={18} />, section: 'System' },
    ];
  }

  if (r === 'COLLEGE_ADMIN' || r === 'ADMIN' || r === 'HOD') {
    return [
      { label: 'Live Overview', to: '/admin', icon: <LayoutDashboard size={18} />, section: 'Core' },
      { label: 'AI Timetable Generator', to: '/admin/generator', icon: <Sparkles size={18} />, section: 'Scheduling' },
      { label: 'Published Timetables', to: '/admin/timetables', icon: <Calendar size={18} />, section: 'Scheduling' },
      { label: 'Class Assignments', to: '/admin/class-assignments', icon: <ClipboardList size={18} />, section: 'Scheduling' },
      { label: 'Faculty & Workload', to: '/admin/faculty', icon: <Users size={18} />, section: 'Master Data' },
      { label: 'Student Management', to: '/admin/students', icon: <GraduationCap size={18} />, section: 'Master Data' },
      { label: 'Subject Management', to: '/admin/subjects', icon: <BookOpen size={18} />, section: 'Master Data' },
      { label: 'Rooms & Laboratories', to: '/admin/rooms', icon: <Cpu size={18} />, section: 'Master Data' },
      { label: 'Depts, Sems & Sections', to: '/admin/structure', icon: <Layers size={18} />, section: 'Master Data' },
      { label: 'Bulk Excel / CSV Import', to: '/admin/import', icon: <FileSpreadsheet size={18} />, section: 'Master Data' },
      { label: 'Attendance Audit Register', to: '/admin/attendance', icon: <ClipboardCheck size={18} />, section: 'Operations' },
      { label: 'Leave & AI Substitution', to: '/admin/substitution', icon: <RefreshCw size={18} />, section: 'Operations' },
      { label: 'Profile Change Requests', to: '/admin/profile-requests', icon: <UserCheck size={18} />, section: 'Operations' },
      { label: 'Exam & IA Scheduling', to: '/admin/exams', icon: <CalendarClock size={18} />, section: 'Operations' },
      { label: 'Reports & Analytics', to: '/admin/reports', icon: <BarChart3 size={18} />, section: 'Operations' },
      { label: 'Broadcasts & Alerts', to: '/admin/notifications', icon: <SendNotificationIcon />, section: 'Operations' },
      { label: 'Feedback Management', to: '/admin/feedback', icon: <LifeBuoy size={18} />, section: 'Operations' },
      { label: 'Submit Feedback / Support', to: '/feedback', icon: <MessageSquare size={18} />, section: 'System' },
      { label: 'Inbox & Announcements', to: '/notifications', icon: <Bell size={18} />, section: 'Operations' },
      { label: 'Data Reconciliation', to: '/admin/reconciliation', icon: <Activity size={18} />, section: 'System' },
      { label: 'Help & Settings', to: '/settings', icon: <Settings size={18} />, section: 'System' },
    ];
  }

  if (r === 'TEACHER') {
    return [
      { label: 'Teacher Dashboard', to: '/teacher', icon: <LayoutDashboard size={18} />, section: 'Academics' },
      { label: 'My Timetable', to: '/teacher/timetable', icon: <Calendar size={18} />, section: 'Academics' },
      { label: 'My Subjects', to: '/teacher/subjects', icon: <BookOpen size={18} />, section: 'Academics' },
      { label: 'My Students', to: '/teacher/students', icon: <GraduationCap size={18} />, section: 'Academics' },
      { label: 'Take Attendance', to: '/teacher/attendance', icon: <CheckSquare size={18} />, section: 'Academics' },
      { label: 'Assignments', to: '/teacher/assignments', icon: <FileText size={18} />, section: 'Academics' },
      { label: 'Study Resources', to: '/teacher/resources', icon: <Layers size={18} />, section: 'Academics' },
      { label: 'Quizzes & Assessments', to: '/teacher/quizzes', icon: <Award size={18} />, section: 'Academics' },
      { label: 'Gradebook', to: '/teacher/gradebook', icon: <BarChart3 size={18} />, section: 'Academics' },
      { label: 'Workload & Availability', to: '/teacher/workload', icon: <Activity size={18} />, section: 'Schedule' },
      { label: 'Leave & Substitutions', to: '/teacher/leave', icon: <RefreshCw size={18} />, section: 'Schedule' },
      { label: 'Academic Calendar & Exams', to: '/teacher/calendar', icon: <CalendarClock size={18} />, section: 'Schedule' },
      { label: 'AI Academic Assistant', to: '/teacher/assistant', icon: <Sparkles size={18} />, section: 'Communication' },
      { label: 'Discussions & Forum', to: '/discussion', icon: <MessageSquare size={18} />, section: 'Communication' },
      { label: 'Feedback & Support', to: '/feedback', icon: <LifeBuoy size={18} />, section: 'Communication' },
      { label: 'Notifications', to: '/notifications', icon: <Bell size={18} />, section: 'Communication' },
      { label: 'Profile Requests & Settings', to: '/settings', icon: <Settings size={18} />, section: 'System' },
    ];
  }

  // STUDENT
  return [
    { label: 'Student Dashboard', to: '/student', icon: <LayoutDashboard size={18} />, section: 'Academics' },
    { label: 'Class Timetable', to: '/student/timetable', icon: <Calendar size={18} />, section: 'Academics' },
    { label: 'Attendance', to: '/student/attendance', icon: <ClipboardCheck size={18} />, section: 'Academics' },
    { label: 'Overview', to: '/student/overview', icon: <LayoutDashboard size={18} />, section: 'Academics' },
    { label: 'Syllabus', to: '/student/syllabus', icon: <BookOpen size={18} />, section: 'Academics' },
    { label: 'Course Work', to: '/student/coursework', icon: <ClipboardList size={18} />, section: 'Academics' },
    { label: 'Resources', to: '/student/resources', icon: <Layers size={18} />, section: 'Academics' },
    { label: 'Assignments', to: '/student/assignments', icon: <FileText size={18} />, section: 'Academics' },
    { label: 'Quizzes', to: '/student/quizzes', icon: <Award size={18} />, section: 'Academics' },
    { label: 'Exams & IA Timetable', to: '/student/exams', icon: <CalendarClock size={18} />, section: 'Academics' },
    { label: 'Leave Applications', to: '/student/leave', icon: <RefreshCw size={18} />, section: 'Services' },
    { label: 'AI Student Assistant', to: '/student/assistant', icon: <Sparkles size={18} />, section: 'Services' },
    { label: 'Discussion Forum', to: '/discussion', icon: <MessageSquare size={18} />, section: 'Services' },
    { label: 'Feedback & Support', to: '/feedback', icon: <LifeBuoy size={18} />, section: 'Services' },
    { label: 'Notifications', to: '/notifications', icon: <Bell size={18} />, section: 'Services' },
    { label: 'Profile Requests & Settings', to: '/settings', icon: <Settings size={18} />, section: 'System' },
  ];
}

function SendNotificationIcon() {
  return <Radio size={18} />;
}

export function DashboardLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!currentUser) return;
    return subscribeUserUnreadCount(currentUser, setUnreadCount);
  }, [currentUser?.uid, currentUser?.collegeId, currentUser?.role]);

  const navItems = getNavItemsForRole(currentUser?.role || 'STUDENT');
  const logoUrl = getCollegeLogoUrl(currentUser?.collegeId, currentUser?.collegeName);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  // Group items by section
  const sections: { name: string; items: NavItem[] }[] = [];
  navItems.forEach((item) => {
    const secName = item.section || 'Menu';
    let sec = sections.find((s) => s.name === secName);
    if (!sec) {
      sec = { name: secName, items: [] };
      sections.push(sec);
    }
    sec.items.push(item);
  });

  const SidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100 w-68">
      <div className="p-4 border-b border-slate-800 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0">
          <img src={logoUrl} alt="Campus Logo" className="w-full h-full object-contain" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">CampusSchedulerAI</p>
          <p className="text-[11px] text-blue-300 truncate">
            {currentUser?.collegeName || 'HKBK College of Engineering'}
          </p>
        </div>
      </div>

      <div className="px-4 py-3 bg-slate-800/60 border-b border-slate-800">
        <p className="text-xs font-semibold text-white truncate">{currentUser?.name || 'User'}</p>
        <div className="flex items-center justify-between mt-1">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-600/30 text-blue-200 border border-blue-500/30">
            {currentUser?.role || 'USER'}
          </span>
          <span className="text-[10px] text-slate-400 truncate ml-2">{currentUser?.email}</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {sections.map((sec) => (
          <div key={sec.name}>
            <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {sec.name}
            </p>
            <div className="space-y-0.5">
              {sec.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={['/owner', '/admin', '/teacher', '/student'].includes(item.to)}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-campus-700 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`
                  }
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-1">
        <NavLink
          to="/about"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
              isActive ? 'bg-campus-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`
          }
        >
          <Info size={17} />
          <span>About CampusSchedulerAI</span>
        </NavLink>
        <NavLink
          to="/help"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
              isActive ? 'bg-campus-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`
          }
        >
          <HelpCircle size={17} />
          <span>Help Center</span>
        </NavLink>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-300 hover:bg-red-950/60 hover:text-red-200 transition-colors"
        >
          <LogOut size={17} />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-campus-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            <button
              onClick={() => setSidebarOpen(false)}
              className="absolute top-3 right-3 text-slate-300 hover:text-white p-1"
              aria-label="Close navigation"
            >
              <X size={20} />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
          <div className="px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Open navigation"
              >
                <Menu size={20} />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{title}</h1>
                {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Firebase Sync Live
              </span>
              <button
                onClick={() => navigate('/notifications')}
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 relative"
                title="Notifications"
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => navigate('/settings')}
                className="hidden sm:flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
              >
                <span className="w-6 h-6 rounded-full bg-campus-700 text-white flex items-center justify-center font-bold">
                  {(currentUser?.name || 'U').charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[120px] truncate">{currentUser?.name}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
