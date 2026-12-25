import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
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
  Hospital,
  Info,
  KeyRound,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeMode, useTheme } from '../context/ThemeContext';
import { subscribeUserUnreadCount } from '../services/platformService';
import { getCollegeLogoUrl } from '../utils/collegeIdentity';

export interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  section?: string;
}

const ROOT_DASHBOARD_PATHS = new Set(['/owner', '/admin', '/teacher', '/student']);

export function normalizeRoutePath(path: string): string {
  const clean = (path || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean || '/';
}

export function isSidebarItemActive(currentPathname: string, itemPath: string): boolean {
  const current = normalizeRoutePath(currentPathname);
  const target = normalizeRoutePath(itemPath);

  if (current === target) return true;
  if (current === '/student/academics' && target === '/student/attendance') return true;

  if (ROOT_DASHBOARD_PATHS.has(target)) {
    return false;
  }
  return current.startsWith(`${target}/`);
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
      { label: 'User Registration Requests', to: '/admin/registrations', icon: <UserPlus size={18} />, section: 'Core' },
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
      { label: 'Medical Attendance Claims', to: '/admin/medical-claims', icon: <Hospital size={18} />, section: 'Operations' },
      { label: 'Leave & AI Substitution', to: '/admin/substitution', icon: <RefreshCw size={18} />, section: 'Operations' },
      { label: 'Profile Change Requests', to: '/admin/profile-requests', icon: <UserCheck size={18} />, section: 'Operations' },
      { label: 'Exam & IA Scheduling', to: '/admin/exams', icon: <CalendarClock size={18} />, section: 'Operations' },
      { label: 'Reports & Analytics', to: '/admin/reports', icon: <BarChart3 size={18} />, section: 'Operations' },
      { label: 'Broadcasts & Alerts', to: '/admin/notifications', icon: <Radio size={18} />, section: 'Operations' },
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
      { label: 'Medical Attendance Claims', to: '/teacher/medical-claims', icon: <Hospital size={18} />, section: 'Academics' },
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

  return [
    { label: 'Student Dashboard', to: '/student', icon: <LayoutDashboard size={18} />, section: 'Academics' },
    { label: 'Class Timetable', to: '/student/timetable', icon: <Calendar size={18} />, section: 'Academics' },
    { label: 'Attendance', to: '/student/attendance', icon: <ClipboardCheck size={18} />, section: 'Academics' },
    { label: 'Medical Attendance Claim', to: '/student/medical-claims', icon: <Hospital size={18} />, section: 'Academics' },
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

interface HeaderMeta {
  title: string;
  subtitle?: string;
}

const DashboardHeaderContext = createContext<{
  setHeader: (meta: HeaderMeta) => void;
} | null>(null);

function ThemeQuickSwitcher({ userUid }: { userUid?: string }) {
  const { themeMode, setThemeMode } = useTheme();
  const options: { mode: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { mode: 'light', label: 'White / Light Theme', icon: <Sun size={14} /> },
    { mode: 'dark', label: 'Dark Theme', icon: <Moon size={14} /> },
    { mode: 'system', label: 'System Default Theme', icon: <Monitor size={14} /> },
  ];

  return (
    <div
      className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80"
      role="group"
      aria-label="Theme mode"
    >
      {options.map((opt) => {
        const selected = themeMode === opt.mode;
        return (
          <button
            key={opt.mode}
            type="button"
            title={opt.label}
            aria-label={opt.label}
            aria-pressed={selected}
            onClick={() => setThemeMode(opt.mode, userUid)}
            className={`p-1.5 rounded-md transition-colors ${
              selected
                ? 'bg-campus-700 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
            }`}
          >
            {opt.icon}
          </button>
        );
      })}
    </div>
  );
}

function DashboardShell({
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
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const desktopNavRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!currentUser) return;
    return subscribeUserUnreadCount(currentUser, setUnreadCount);
  }, [currentUser?.uid, currentUser?.collegeId, currentUser?.role]);

  useEffect(() => {
    const activeEl = desktopNavRef.current?.querySelector<HTMLElement>('[data-nav-active="true"]');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [location.pathname]);

  const navItems = getNavItemsForRole(currentUser?.role || 'STUDENT');
  const logoUrl = getCollegeLogoUrl(currentUser?.collegeId, currentUser?.collegeName);
  const currentPathname = normalizeRoutePath(location.pathname);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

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

  const renderSidebarInner = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-slate-900 dark:bg-[#070b14] text-slate-100 w-full border-r border-slate-800/80 select-none">
      <div className="p-4 border-b border-slate-800 flex items-center gap-3 shrink-0">
        <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0">
          <img src={logoUrl} alt="Campus Logo" className="w-full h-full object-contain" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">CampusSchedulerAI</p>
          <p className="text-[11px] text-blue-300 truncate">
            {currentUser?.collegeName || 'CampusSchedulerAI Portal'}
          </p>
        </div>
      </div>

      <div className="px-4 py-3 bg-slate-800/60 border-b border-slate-800 shrink-0">
        <p className="text-xs font-semibold text-white truncate">{currentUser?.name || 'User'}</p>
        <div className="flex items-center justify-between mt-1">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-600/30 text-blue-200 border border-blue-500/30">
            {currentUser?.role || 'USER'}
          </span>
          <span className="text-[10px] text-slate-400 truncate ml-2">{currentUser?.email}</span>
        </div>
      </div>

      <nav
        ref={isMobile ? undefined : desktopNavRef}
        aria-label="Sidebar Navigation"
        className="flex-1 overflow-y-auto px-3 py-3 space-y-4"
      >
        {sections.map((sec) => (
          <div key={sec.name}>
            <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {sec.name}
            </p>
            <div className="space-y-0.5">
              {sec.items.map((item) => {
                const active = isSidebarItemActive(currentPathname, item.to);
                return (
                  <Link
                    key={`${item.to}:${item.label}`}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    data-nav-active={active ? 'true' : 'false'}
                    onClick={() => {
                      if (isMobile) setSidebarOpen(false);
                    }}
                    className={`relative flex items-center gap-2.5 pl-3 pr-3 py-2 rounded-lg text-xs font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-campus-700 text-white shadow-sm font-semibold'
                        : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-blue-300"
                      />
                    )}
                    <span className={`shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-1 shrink-0">
        {(['/about', '/help'] as const).map((routePath) => {
          const active = isSidebarItemActive(currentPathname, routePath);
          const isAbout = routePath === '/about';
          return (
            <Link
              key={routePath}
              to={routePath}
              aria-current={active ? 'page' : undefined}
              data-nav-active={active ? 'true' : 'false'}
              onClick={() => {
                if (isMobile) setSidebarOpen(false);
              }}
              className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-campus-700 text-white font-semibold'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-blue-300"
                />
              )}
              {isAbout ? <Info size={17} /> : <HelpCircle size={17} />}
              <span>{isAbout ? 'About CampusSchedulerAI' : 'Help Center'}</span>
            </Link>
          );
        })}
        <button
          type="button"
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
    <div className="min-h-screen flex bg-campus-50 dark:bg-[#090e1a] transition-colors">
      {/* Desktop Sidebar — Fixed valid width w-[272px] and persistently mounted across routes */}
      <aside className="hidden lg:block w-[272px] min-w-[272px] shrink-0 sticky top-0 h-screen no-print">
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute top-3 right-3 text-slate-300 hover:text-white p-1 z-20"
              aria-label="Close navigation"
            >
              <X size={20} />
            </button>
            {renderSidebarInner(true)}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 no-print transition-colors">
          <div className="px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Open navigation"
              >
                <Menu size={20} />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:border-emerald-800/50">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Firebase Sync Live
              </span>
              <ThemeQuickSwitcher userUid={currentUser?.uid} />
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 relative"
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
                type="button"
                onClick={() => navigate('/settings')}
                className="hidden sm:flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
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

/**
 * Persistent route layout wrapper used by App.tsx so Sidebar and Header never unmount
 * across route transitions (preventing scroll reset & active highlight jumping).
 */
export function PersistentDashboardLayout() {
  const { currentUser, loading } = useAuth();
  const [meta, setMeta] = useState<HeaderMeta>({ title: 'CampusSchedulerAI' });

  const setHeader = useCallback((next: HeaderMeta) => {
    setMeta((prev) =>
      prev.title === next.title && prev.subtitle === next.subtitle ? prev : next
    );
  }, []);

  const ctxValue = useMemo(() => ({ setHeader }), [setHeader]);

  if (loading || !currentUser) {
    return <Outlet />;
  }

  return (
    <DashboardHeaderContext.Provider value={ctxValue}>
      <DashboardShell title={meta.title} subtitle={meta.subtitle}>
        <Outlet />
      </DashboardShell>
    </DashboardHeaderContext.Provider>
  );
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
  const ctx = useContext(DashboardHeaderContext);

  useEffect(() => {
    if (ctx) {
      ctx.setHeader({ title, subtitle });
    }
  }, [ctx, title, subtitle]);

  if (ctx) {
    return <>{children}</>;
  }

  return (
    <DashboardShell title={title} subtitle={subtitle}>
      {children}
    </DashboardShell>
  );
}
