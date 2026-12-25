import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { PersistentDashboardLayout } from './components/Layout';
import { LoginPage } from './pages/auth/LoginPage';
import { OfficialLoginPage } from './pages/auth/OfficialLoginPage';
import { ForgotPasswordPage, RegisterPage } from './pages/auth/RegisterPage';
import { CollegeRegisterPage } from './pages/auth/CollegeRegisterPage';
import {
  CollegeManagementPage,
  OwnerAccessManagementPage,
  OwnerAnalyticsPage,
  OwnerDashboardPage,
  OwnerProfileChangeRequestsPage,
  PlatformUpdatesPage,
  SystemGovernancePage,
} from './pages/owner/OwnerPages';
import {
  OwnerAdminManagementPage,
  OwnerStudentManagementPage,
  OwnerTeacherManagementPage,
} from './pages/owner/OwnerUserManagementPages';
import { OwnerPaymentDashboardPage } from './pages/owner/OwnerPaymentDashboardPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import {
  AcademicStructurePage,
  FacultyManagementPage,
  RoomsAndLabsPage,
  StudentManagementPage,
  SubjectManagementPage,
} from './pages/admin/MasterDataPages';
import {
  BulkImportPage,
  ClassAssignmentPage,
  TimetableGeneratorPage,
  TimetableManagementPage,
} from './pages/admin/TimetablePages';
import {
  AdminAttendanceAuditPage,
  AdminProfileChangeRequestsPage,
  AdminRegistrationRequestsPage,
  AdminReportsPage,
  AdminSubstitutionPage,
  DataReconciliationPage,
  ExamAndIASchedulingPage,
  NotificationBroadcastPage,
} from './pages/admin/AdminOperationsPages';
import {
  TeacherAssignmentsPage,
  TeacherAttendancePage,
  TeacherCalendarPage,
  TeacherDashboardPage,
  TeacherGradebookPage,
  TeacherLeavePage,
  TeacherQuizzesPage,
  TeacherResourcesPage,
  TeacherSubjectsPage,
  TeacherTimetablePage,
  TeacherWorkloadAvailabilityPage,
} from './pages/teacher/TeacherPages';
import {
  StudentAcademicsPage,
  StudentAssignmentsPage,
  StudentAttendancePage,
  StudentCourseWorkPage,
  StudentDashboardPage,
  StudentExamsPage,
  StudentLeavePage,
  StudentOverviewPage,
  StudentQuizzesPage,
  StudentResourcesPage,
  StudentSubjectsPage,
  StudentSyllabusPage,
  StudentTimetablePage,
} from './pages/student/StudentPages';
import {
  AdminFeedbackManagementPage,
  FeedbackSupportPage,
  OwnerFeedbackSupportPage,
} from './pages/shared/FeedbackSupportPage';
import {
  AdminMedicalClaimsPage,
  StudentMedicalClaimPage,
  TeacherMedicalClaimsPage,
} from './pages/shared/MedicalClaimsPages';
import {
  AiAssistantPage,
  DiscussionForumPage,
  HelpCenterPage,
  NotificationsPage,
  SettingsAndProfilePage,
} from './pages/shared/SharedPages';
import { AboutPage } from './pages/shared/AboutPage';

function getDefaultRouteForRole(role?: string): string {
  const r = (role || '').toUpperCase();
  if (r === 'OFFICIAL_OWNER') return '/owner';
  if (r === 'COLLEGE_ADMIN' || r === 'ADMIN' || r === 'HOD') return '/admin';
  if (r === 'TEACHER') return '/teacher';
  return '/student';
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: string[];
  children: React.ReactNode;
}) {
  const { currentUser, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-campus-50">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 border-4 border-campus-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-600">Restoring verified Firebase session...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const r = (currentUser.role || '').toUpperCase();
    const ok = allowedRoles.map((a) => a.toUpperCase()).includes(r);
    if (!ok) {
      return <Navigate to={getDefaultRouteForRole(currentUser.role)} replace />;
    }
  }

  return <>{children}</>;
}

function RootRedirect() {
  const { currentUser, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-campus-50 text-xs font-bold text-slate-600">
        Initializing CampusSchedulerAI...
      </div>
    );
  }
  if (!currentUser) return <Navigate to="/login" replace />;
  return <Navigate to={getDefaultRouteForRole(currentUser.role)} replace />;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-campus-50 p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-red-200 p-6 shadow-lg space-y-3 text-xs">
            <h2 className="text-base font-extrabold text-red-700">Page Render Error</h2>
            <p className="text-slate-700">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-campus-700 text-white font-bold"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/official-login" element={<OfficialLoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/college-register" element={<CollegeRegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/about" element={<AboutPage />} />

            {/* Persistent Authenticated Dashboard Shell — prevents sidebar/header remounts across navigation */}
            <Route element={<PersistentDashboardLayout />}>
              {/* Official Owner Routes */}
              <Route path="/owner" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerDashboardPage /></ProtectedRoute>} />
              <Route path="/owner/colleges" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><CollegeManagementPage /></ProtectedRoute>} />
              <Route path="/owner/admins" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerAdminManagementPage /></ProtectedRoute>} />
              <Route path="/owner/teachers" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerTeacherManagementPage /></ProtectedRoute>} />
              <Route path="/owner/students" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerStudentManagementPage /></ProtectedRoute>} />
              <Route path="/owner/payments" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerPaymentDashboardPage /></ProtectedRoute>} />
              <Route path="/owner/profile-requests" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerProfileChangeRequestsPage /></ProtectedRoute>} />
              <Route path="/owner/feedback" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerFeedbackSupportPage /></ProtectedRoute>} />
              <Route path="/owner/access" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerAccessManagementPage /></ProtectedRoute>} />
              <Route path="/owner/updates" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><PlatformUpdatesPage /></ProtectedRoute>} />
              <Route path="/owner/analytics" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><OwnerAnalyticsPage /></ProtectedRoute>} />
              <Route path="/owner/governance" element={<ProtectedRoute allowedRoles={['OFFICIAL_OWNER']}><SystemGovernancePage /></ProtectedRoute>} />

              {/* College Admin Routes */}
              <Route path="/admin" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminDashboardPage /></ProtectedRoute>} />
              <Route path="/admin/registrations" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminRegistrationRequestsPage /></ProtectedRoute>} />
              <Route path="/admin/generator" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><TimetableGeneratorPage /></ProtectedRoute>} />
              <Route path="/admin/timetables" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><TimetableManagementPage /></ProtectedRoute>} />
              <Route path="/admin/class-assignments" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><ClassAssignmentPage /></ProtectedRoute>} />
              <Route path="/admin/faculty" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><FacultyManagementPage /></ProtectedRoute>} />
              <Route path="/admin/students" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><StudentManagementPage /></ProtectedRoute>} />
              <Route path="/admin/subjects" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><SubjectManagementPage /></ProtectedRoute>} />
              <Route path="/admin/rooms" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><RoomsAndLabsPage /></ProtectedRoute>} />
              <Route path="/admin/structure" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AcademicStructurePage /></ProtectedRoute>} />
              <Route path="/admin/import" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><BulkImportPage /></ProtectedRoute>} />
              <Route path="/admin/attendance" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminAttendanceAuditPage /></ProtectedRoute>} />
              <Route path="/admin/medical-claims" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminMedicalClaimsPage /></ProtectedRoute>} />
              <Route path="/admin/substitution" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminSubstitutionPage /></ProtectedRoute>} />
              <Route path="/admin/profile-requests" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminProfileChangeRequestsPage /></ProtectedRoute>} />
              <Route path="/admin/exams" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><ExamAndIASchedulingPage /></ProtectedRoute>} />
              <Route path="/admin/reports" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminReportsPage /></ProtectedRoute>} />
              <Route path="/admin/notifications" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><NotificationBroadcastPage /></ProtectedRoute>} />
              <Route path="/admin/feedback" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><AdminFeedbackManagementPage /></ProtectedRoute>} />
              <Route path="/admin/reconciliation" element={<ProtectedRoute allowedRoles={['COLLEGE_ADMIN', 'ADMIN', 'HOD']}><DataReconciliationPage /></ProtectedRoute>} />

              {/* Teacher Routes */}
              <Route path="/teacher" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherDashboardPage /></ProtectedRoute>} />
              <Route path="/teacher/timetable" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherTimetablePage /></ProtectedRoute>} />
              <Route path="/teacher/subjects" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherSubjectsPage /></ProtectedRoute>} />
              <Route path="/teacher/students" element={<ProtectedRoute allowedRoles={['TEACHER']}><StudentManagementPage teacherMode /></ProtectedRoute>} />
              <Route path="/teacher/attendance" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherAttendancePage /></ProtectedRoute>} />
              <Route path="/teacher/medical-claims" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherMedicalClaimsPage /></ProtectedRoute>} />
              <Route path="/teacher/assignments" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherAssignmentsPage /></ProtectedRoute>} />
              <Route path="/teacher/resources" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherResourcesPage /></ProtectedRoute>} />
              <Route path="/teacher/quizzes" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherQuizzesPage /></ProtectedRoute>} />
              <Route path="/teacher/gradebook" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherGradebookPage /></ProtectedRoute>} />
              <Route path="/teacher/workload" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherWorkloadAvailabilityPage /></ProtectedRoute>} />
              <Route path="/teacher/leave" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherLeavePage /></ProtectedRoute>} />
              <Route path="/teacher/calendar" element={<ProtectedRoute allowedRoles={['TEACHER']}><TeacherCalendarPage /></ProtectedRoute>} />
              <Route path="/teacher/assistant" element={<ProtectedRoute allowedRoles={['TEACHER']}><AiAssistantPage /></ProtectedRoute>} />

              {/* Student Routes */}
              <Route path="/student" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentDashboardPage /></ProtectedRoute>} />
              <Route path="/student/timetable" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentTimetablePage /></ProtectedRoute>} />
              <Route path="/student/attendance" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentAttendancePage /></ProtectedRoute>} />
              <Route path="/student/medical-claims" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentMedicalClaimPage /></ProtectedRoute>} />
              <Route path="/student/academics" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentAcademicsPage /></ProtectedRoute>} />
              <Route path="/student/overview" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentOverviewPage /></ProtectedRoute>} />
              <Route path="/student/syllabus" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentSyllabusPage /></ProtectedRoute>} />
              <Route path="/student/coursework" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentCourseWorkPage /></ProtectedRoute>} />
              <Route path="/student/subjects" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentSubjectsPage /></ProtectedRoute>} />
              <Route path="/student/assignments" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentAssignmentsPage /></ProtectedRoute>} />
              <Route path="/student/quizzes" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentQuizzesPage /></ProtectedRoute>} />
              <Route path="/student/resources" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentResourcesPage /></ProtectedRoute>} />
              <Route path="/student/exams" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentExamsPage /></ProtectedRoute>} />
              <Route path="/student/leave" element={<ProtectedRoute allowedRoles={['STUDENT']}><StudentLeavePage /></ProtectedRoute>} />
              <Route path="/student/assistant" element={<ProtectedRoute allowedRoles={['STUDENT']}><AiAssistantPage /></ProtectedRoute>} />

              {/* Shared Authenticated Routes */}
              <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
              <Route path="/discussion" element={<ProtectedRoute><DiscussionForumPage /></ProtectedRoute>} />
              <Route path="/feedback" element={<ProtectedRoute><FeedbackSupportPage /></ProtectedRoute>} />
              <Route path="/settings" element={<ProtectedRoute><SettingsAndProfilePage /></ProtectedRoute>} />
              <Route path="/help" element={<ProtectedRoute><HelpCenterPage /></ProtectedRoute>} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
    </AppErrorBoundary>
  );
}
