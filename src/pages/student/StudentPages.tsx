import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CalendarClock,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Hospital,
  Layers,
  Sparkles,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { detectCurrentClass } from '../../engine/academicEngines';
import { fetchCollection, fetchCollectionWhere, saveDocument } from '../../services/firestoreService';
import {
  computeStudentAttendanceSummary,
  LOW_ATTENDANCE_THRESHOLD,
} from '../../services/medicalClaimService';
import {
  Assignment,
  AssignmentSubmission,
  AttendanceRecord,
  ClassSession,
  Exam,
  IATimetableItem,
  LeaveRequest,
  Quiz,
  QuizAttempt,
  ResourceItem,
  Subject,
  Timetable,
  TimetableSlot,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';
import { TimetableGrid } from '../../components/TimetableGrid';
import { exportTimetablePdf } from '../../utils/timetablePdfExporter';
import { exportTimetableXlsx } from '../../utils/timetableExcelExporter';
import {
  extractSemesterNumber,
  formatTimeGreeting,
  getEffectiveAcademicDay,
  normalizeSection,
  parseTimeToMinutes,
} from '../../utils/timeUtils';
import {
  findMatchedStudentRecord,
  isStudentEligibleForAssessment,
} from '../../services/academicVisibilityService';
import { Student } from '../../types/models';

function useStudentScheduleData() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';

  const [studentProfile, setStudentProfile] = useState<Student | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [timetable, setTimetable] = useState<Timetable | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const studentDeptId = studentProfile?.departmentId || currentUser?.departmentId || '';
  const studentSem =
    extractSemesterNumber(studentProfile?.semester ?? currentUser?.semester) || 7;
  const studentSec =
    normalizeSection(studentProfile?.sectionName || studentProfile?.section || currentUser?.sectionId) || 'A';
  const studentBatch = ((studentProfile as any)?.batch || '').trim();

  const reload = React.useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      fetchCollection<Student>(COLLECTIONS.STUDENTS, collegeId),
      fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId),
      fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId),
      fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId),
    ])
      .then(([stus, subs, cs, tts]) => {
        const matchedStu = findMatchedStudentRecord(currentUser, stus);
        setStudentProfile(matchedStu);

        const resolvedSem =
          extractSemesterNumber(matchedStu?.semester ?? currentUser?.semester) || 7;
        const resolvedSec =
          normalizeSection(matchedStu?.sectionName || matchedStu?.section || currentUser?.sectionId) || 'A';
        const resolvedDept = matchedStu?.departmentId || currentUser?.departmentId || '';

        const eligibleSubs = subs.filter(
          (s) =>
            (!s.semester || s.semester === resolvedSem) &&
            (!resolvedDept || !s.departmentId || s.departmentId === resolvedDept)
        );
        setSubjects(eligibleSubs);

        const matchedTt = tts.find(
          (t) =>
            (!t.semester || t.semester === resolvedSem) &&
            (!t.section || normalizeSection(t.section) === resolvedSec) &&
            (!resolvedDept || !t.departmentId || t.departmentId === resolvedDept)
        );
        setTimetable(matchedTt || null);

        const matchedCs = cs.filter(
          (s) =>
            (!s.semester || s.semester === resolvedSem) &&
            (!s.section || normalizeSection(s.section) === resolvedSec) &&
            (!resolvedDept || !s.departmentId || s.departmentId === resolvedDept)
        );
        if (matchedCs.length > 0) {
          setSessions(matchedCs);
        } else if (matchedTt?.slots) {
          setSessions(
            matchedTt.slots.map((sl, i) => ({
              sessionId: sl.slotId || sl.id || `S_${i}`,
              collegeId,
              departmentId: matchedTt.departmentId || '',
              subjectId: sl.subjectId || '',
              subjectCode: sl.subjectCode || '',
              subjectName: sl.subjectName,
              facultyId: sl.facultyId || '',
              teacherName: sl.teacherName || sl.facultyName || 'Faculty',
              dayOfWeek: sl.day || sl.dayOfWeek || 'Monday',
              startTime: sl.startTime,
              endTime: sl.endTime,
              semester: matchedTt.semester,
              section: matchedTt.section || resolvedSec,
              roomNumber: sl.roomName || sl.roomNumber || '101',
              classType: sl.classType || (sl.isLab ? 'Lab' : 'Theory'),
              isLab: !!sl.isLab,
              batch: sl.batch || 'ALL',
              duration: sl.duration || 1,
            }))
          );
        } else {
          setSessions([]);
        }
      })
      .catch((err: any) => {
        setError(err?.message || 'Failed to load student overview data from Firestore.');
      })
      .finally(() => setLoading(false));
  }, [collegeId, currentUser?.uid, currentUser?.semester, currentUser?.sectionId, currentUser?.departmentId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const eligibleSubjectIds = new Set<string>();
  const eligibleSubjectNames = new Set<string>();
  subjects.forEach((s) => {
    if (s.id) eligibleSubjectIds.add(s.id.trim());
    const nm = (s.name || s.subjectName || '').trim().toLowerCase();
    if (nm) eligibleSubjectNames.add(nm);
  });
  sessions.forEach((s) => {
    if (s.subjectId) eligibleSubjectIds.add(s.subjectId.trim());
    if (s.subjectName) eligibleSubjectNames.add(s.subjectName.trim().toLowerCase());
  });

  return {
    currentUser,
    studentProfile,
    collegeId,
    studentDeptId,
    studentSem,
    studentSec,
    studentBatch,
    subjects,
    eligibleSubjectIds,
    eligibleSubjectNames,
    sessions,
    timetable,
    loading,
    error,
    reload,
  };
}

export function StudentDashboardPage() {
  const { currentUser, studentSem, studentSec, sessions, loading } = useStudentScheduleData();
  const navigate = useNavigate();
  const [greetingNow, setGreetingNow] = useState(() => new Date());

  useEffect(() => {
    const refreshGreeting = () => setGreetingNow(new Date());
    const id = window.setInterval(refreshGreeting, 60000);
    window.addEventListener('focus', refreshGreeting);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', refreshGreeting);
    };
  }, []);

  const detection = detectCurrentClass(sessions);
  const effectiveDay = getEffectiveAcademicDay();
  const todayClasses = sessions
    .filter((s) => (s.dayOfWeek || '').toLowerCase() === effectiveDay.toLowerCase())
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const greetingHeading = formatTimeGreeting(currentUser?.name || 'Student', greetingNow);

  return (
    <DashboardLayout
      title={greetingHeading}
      subtitle={`Welcome back, ${currentUser?.name || 'Student'}! Here's your academic overview for today • Sem ${studentSem} Sec ${studentSec}`}
    >
      <div className="space-y-6">
        <div className="rounded-2xl bg-gradient-to-r from-campus-900 via-campus-800 to-campus-700 p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold">
              <Clock size={12} /> LIVE CLASS DETECTION ({detection.status})
            </span>
            <h2 className="text-xl font-extrabold mt-2">
              {detection.session ? detection.session.subjectName : 'No Active Class Right Now'}
            </h2>
            <p className="text-xs text-blue-100 mt-1">{detection.explanation}</p>
          </div>
          <button
            onClick={() => navigate('/student/timetable')}
            className="px-4 py-2.5 rounded-xl bg-white text-campus-900 text-xs font-extrabold shrink-0 hover:bg-blue-50"
          >
            View Class Timetable
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          {[
            { label: 'Attendance', to: '/student/attendance', icon: <ClipboardCheck size={18} /> },
            { label: 'Overview', to: '/student/overview', icon: <BookOpen size={18} /> },
            { label: 'Syllabus', to: '/student/syllabus', icon: <Layers size={18} /> },
            { label: 'Assignments', to: '/student/assignments', icon: <FileText size={18} /> },
            { label: 'Quizzes', to: '/student/quizzes', icon: <Award size={18} /> },
            { label: 'Feedback & Support', to: '/feedback', icon: <Sparkles size={18} /> },
          ].map((c) => (
            <button
              key={c.to}
              onClick={() => navigate(c.to)}
              className="bg-white p-4 rounded-xl border border-slate-200 hover:border-campus-600 text-left transition-all"
            >
              <div className="text-campus-700 mb-2">{c.icon}</div>
              <div className="text-xs font-bold text-slate-800">{c.label}</div>
            </button>
          ))}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Today's Timetable ({effectiveDay})</h3>
          {loading ? (
            <p className="text-xs text-slate-500">Loading classes...</p>
          ) : todayClasses.length === 0 ? (
            <p className="text-xs text-slate-500">No classes scheduled today.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {todayClasses.map((s, idx) => (
                <div key={idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex justify-between items-center">
                  <div>
                    <p className="font-bold text-sm text-slate-900">{s.subjectName}</p>
                    <p className="text-xs text-slate-500">
                      Faculty: {s.teacherName} • Room {s.roomNumber}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-campus-800">{s.startTime} - {s.endTime}</span>
                    <div className="text-[10px] font-bold text-emerald-700">{s.isLab ? `LAB ${s.batch || ''}` : 'THEORY'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentTimetablePage() {
  const { currentUser, collegeId, studentSem, studentSec, sessions, timetable, loading } = useStudentScheduleData();
  const [batchFilter, setBatchFilter] = useState<'ALL' | 'B1' | 'B2'>('ALL');

  const slots: TimetableSlot[] =
    timetable?.slots ||
    sessions.map((s) => ({
      id: s.sessionId,
      day: s.dayOfWeek,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      subjectName: s.subjectName,
      teacherName: s.teacherName,
      roomNumber: s.roomNumber,
      roomName: s.roomNumber,
      isLab: !!s.isLab,
      classType: s.classType,
      batch: s.batch,
      duration: s.duration,
    }));

  const exportObj: Timetable = timetable || {
    id: `TT_SEM${studentSem}_${studentSec}`,
    collegeId,
    departmentId: currentUser?.departmentId || 'DEP_1791378689578',
    collegeName: currentUser?.collegeName || 'HKBK College of Engineering',
    departmentName: currentUser?.departmentName || 'Computer Science & Engineering',
    semester: studentSem,
    section: studentSec,
    academicYear: '2026-27',
    status: 'PUBLISHED',
    fitnessScore: 100,
    hardConflictsCount: 0,
    slots,
  };

  return (
    <DashboardLayout title="My Class Timetable" subtitle={`Semester ${studentSem} • Section ${studentSec}`}>
      <div className="space-y-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-600">Batch Filter:</span>
            {(['ALL', 'B1', 'B2'] as const).map((b) => (
              <button
                key={b}
                onClick={() => setBatchFilter(b)}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  batchFilter === b ? 'bg-campus-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {b === 'ALL' ? 'Full Section' : `Batch ${b}`}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => exportTimetablePdf(exportObj, batchFilter)}
              className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download size={14} /> Download PDF
            </button>
            <button
              onClick={() => exportTimetableXlsx(exportObj, batchFilter)}
              className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <FileSpreadsheet size={14} /> Download Excel
            </button>
          </div>
        </div>
        {loading ? <p className="text-xs text-slate-500">Loading timetable...</p> : <TimetableGrid slots={slots} batchFilter={batchFilter} />}
      </div>
    </DashboardLayout>
  );
}

export function StudentAttendancePage() {
  const { currentUser, collegeId, studentSem, studentSec } = useStudentScheduleData();
  const navigate = useNavigate();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  useEffect(() => {
    fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId).then((all) => {
      const matched = all
        .filter(
          (r) =>
            r.studentId === currentUser?.uid ||
            (currentUser?.usn && (r.usn === currentUser.usn || r.studentUsn === currentUser.usn))
        )
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      setRecords(matched);
    });
  }, [collegeId, currentUser?.uid, currentUser?.usn]);

  const bySubject = new Map<string, { present: number; absent: number; total: number }>();
  records.forEach((r) => {
    const sub = r.subjectName || 'Course';
    const cur = bySubject.get(sub) || { present: 0, absent: 0, total: 0 };
    cur.total++;
    const isPresent = r.present || r.status === 'PRESENT';
    if (isPresent) cur.present++;
    else cur.absent++;
    bySubject.set(sub, cur);
  });

  const summary = computeStudentAttendanceSummary(records, LOW_ATTENDANCE_THRESHOLD);
  const totalP = summary.attended;
  const totalAbsent = summary.absent;
  const overallPct = summary.overallPct;
  const overallStatus =
    records.length === 0
      ? 'No Records'
      : summary.lowSubjects.length > 0 && overallPct >= 75
      ? `Warning (${summary.lowSubjects.length} Subject Low)`
      : overallPct >= 75
      ? 'Eligible (Good)'
      : 'Low (< 75%)';

  return (
    <DashboardLayout
      title="Student Attendance"
      subtitle={`Attendance summary, subject breakdown & date-wise history • Semester ${studentSem} Sec ${studentSec}`}
    >
      <div className="space-y-5">
        {/* Low Attendance & Medical Attendance Claim Callout (shown when ANY subject < 75% OR overall < 75%, plus always accessible) */}
        <div
          className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
            summary.hasAnyLowSubject
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-blue-50 border-blue-200 text-blue-950'
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs">
            {summary.hasAnyLowSubject ? (
              <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-700" />
            ) : (
              <Hospital size={18} className="shrink-0 mt-0.5 text-campus-700" />
            )}
            <div>
              <p className="font-extrabold text-sm">
                {summary.hasAnyLowSubject
                  ? `Low Attendance Detected (< 75%): ${
                      summary.lowSubjects.length > 0
                        ? summary.lowSubjects.map((s) => `${s.subjectName} (${s.percentage}%)`).join(', ')
                        : `Overall ${overallPct}%`
                    }`
                  : 'Need Medical Leave Verification?'}
              </p>
              <p className="mt-0.5 opacity-90">
                Submit a Medical Attendance Claim with JPG/PNG/PDF proof directly to your Assigned Class Teacher (you can select one or multiple affected subjects in a single claim).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student/medical-claims')}
            className="px-4 py-2 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 shadow-sm"
          >
            <Hospital size={14} /> Submit Medical Attendance Claim
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Overall Attendance</p>
            <p className={`text-3xl font-extrabold mt-1 ${overallPct >= 75 ? 'text-emerald-700' : 'text-amber-600'}`}>
              {overallPct}%
            </p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Total Classes</p>
            <p className="text-3xl font-extrabold text-slate-900 mt-1">{records.length}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Classes Attended</p>
            <p className="text-3xl font-extrabold text-emerald-700 mt-1">{totalP}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Classes Absent</p>
            <p className="text-3xl font-extrabold text-rose-600 mt-1">{totalAbsent}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Attendance Status</p>
            <p className={`text-sm font-extrabold mt-2.5 ${overallPct >= 75 ? 'text-emerald-700' : 'text-amber-700'}`}>
              {overallStatus}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Subject-Wise Attendance Breakdown</h3>
          {bySubject.size === 0 ? (
            <p className="text-xs text-slate-500">No attendance records logged for your account yet.</p>
          ) : (
            <div className="space-y-3">
              {Array.from(bySubject.entries()).map(([sub, st]) => {
                const pct = Math.round((st.present * 100) / st.total);
                return (
                  <div key={sub} className="p-3 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5">
                    <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-bold">
                      <span className="text-slate-900">{sub}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-600">Total: {st.total} • Attended: {st.present} • Absent: {st.absent}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] ${pct >= 75 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                          {pct}% ({pct >= 75 ? 'Regular' : 'Low'})
                        </span>
                      </div>
                    </div>
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div className={`h-full ${pct >= 75 ? 'bg-emerald-600' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Date-Wise Attendance History ({records.length})</h3>
          {records.length === 0 ? (
            <p className="text-xs text-slate-500">No date-wise attendance history recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {records.map((rec, i) => {
                const isPresent = rec.present || rec.status === 'PRESENT';
                return (
                  <div key={rec.id || i} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{rec.subjectName}</p>
                      <p className="text-[11px] text-slate-500">
                        Date: {rec.date || 'Recorded'} {rec.teacherName ? `• By ${rec.teacherName}` : ''}
                      </p>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${isPresent ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {isPresent ? 'PRESENT' : 'ABSENT'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

// Preserve route symbol compatibility while keeping attendance isolated
export const StudentAcademicsPage = StudentAttendancePage;

export function StudentOverviewPage() {
  const { currentUser, studentProfile, studentSem, studentSec, subjects, sessions, loading, error, reload } =
    useStudentScheduleData();
  const navigate = useNavigate();

  return (
    <DashboardLayout
      title="Academic Overview"
      subtitle={`Enrolled Curriculum Summary • Semester ${studentSem} Section ${studentSec}`}
    >
      <div className="space-y-5">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={reload} className="underline">Retry</button>
          </div>
        )}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <p className="text-slate-500 font-semibold">Student Identity</p>
            <p className="text-base font-extrabold text-slate-900">{currentUser?.name}</p>
            <p className="text-slate-600">Email: {currentUser?.email}</p>
            <p className="text-slate-600">USN / Roll No: {studentProfile?.usn || currentUser?.usn || 'Assigned'}</p>
            {(studentProfile?.phone || currentUser?.phone) && (
              <p className="text-slate-600">Phone: {studentProfile?.phone || currentUser?.phone}</p>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-slate-500 font-semibold">Academic Enrollment</p>
            <p className="text-base font-extrabold text-campus-800">{currentUser?.collegeName}</p>
            <p className="text-slate-600">Department: {currentUser?.departmentName || 'Enrolled Department'}</p>
            <p className="text-slate-600">Semester {studentSem} • Section {studentSec}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Semester Subjects</p>
            <p className="text-2xl font-extrabold text-campus-800 mt-1">{loading ? '—' : subjects.length}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Weekly Sessions</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">{loading ? '—' : sessions.length}</p>
          </div>
          <button onClick={() => navigate('/student/attendance')} className="bg-white p-4 rounded-xl border border-slate-200 hover:border-campus-600 text-left">
            <p className="text-xs text-slate-500">Attendance</p>
            <p className="text-xs font-bold text-campus-700 mt-2">Open Attendance →</p>
          </button>
          <button onClick={() => navigate('/student/coursework')} className="bg-white p-4 rounded-xl border border-slate-200 hover:border-campus-600 text-left">
            <p className="text-xs text-slate-500">Course Work</p>
            <p className="text-xs font-bold text-campus-700 mt-2">Open Course Work →</p>
          </button>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Enrolled Subjects for Semester {studentSem}</h3>
            <button
              type="button"
              onClick={reload}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700"
            >
              Refresh
            </button>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500">Loading academic overview...</p>
          ) : subjects.length === 0 ? (
            <p className="text-xs text-slate-500">No subjects mapped yet for your semester and department.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {subjects.map((sub) => (
                <div key={sub.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-campus-700">{sub.code || sub.subjectCode}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sub.isLab ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-campus-800'}`}>
                      {sub.isLab ? '2h LAB' : 'THEORY'}
                    </span>
                  </div>
                  <p className="font-bold text-slate-900">{sub.name || sub.subjectName}</p>
                  <p className="text-[11px] text-slate-500">{sub.credits} Credits • {sub.weeklyHoursRequired} hrs/wk</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentSyllabusPage() {
  const { collegeId, studentDeptId, studentSem, subjects } = useStudentScheduleData();
  const [syllabi, setSyllabi] = useState<any[]>([]);

  useEffect(() => {
    fetchCollection<any>(COLLECTIONS.SYLLABI, collegeId).then((all) =>
      setSyllabi(
        all.filter(
          (s) =>
            (!s.semester || extractSemesterNumber(s.semester) === studentSem) &&
            (!studentDeptId || !s.departmentId || s.departmentId === studentDeptId)
        )
      )
    );
  }, [collegeId, studentDeptId, studentSem]);

  return (
    <DashboardLayout
      title="Syllabus & Curriculum"
      subtitle={`Approved semester courses and module syllabus for Semester ${studentSem}`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {subjects.map((sub) => {
            const matchedSyl = syllabi.find(
              (sy) =>
                sy.subjectId === sub.id ||
                (sy.subjectName || '').toLowerCase() === (sub.name || sub.subjectName || '').toLowerCase()
            );
            return (
              <div key={sub.id} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-bold">{sub.code || sub.subjectCode}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sub.isLab ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-campus-800'}`}>
                    {sub.isLab ? 'LAB' : 'THEORY'}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">{sub.name || sub.subjectName}</h3>
                <p className="text-xs text-slate-500">{sub.credits} Credits • {sub.weeklyHoursRequired} hrs/week</p>
                {matchedSyl ? (
                  <p className="text-xs text-slate-700 pt-2 border-t border-slate-100">
                    {matchedSyl.description || matchedSyl.units || matchedSyl.modulesSummary || 'Syllabus modules published.'}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                    Standard university curriculum units prescribed for Semester {studentSem}.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentCourseWorkPage() {
  const { subjects, sessions, studentSem, studentSec } = useStudentScheduleData();
  const navigate = useNavigate();

  return (
    <DashboardLayout
      title="Course Work & Subjects"
      subtitle={`Active coursework modules and schedule mapping for Semester ${studentSem} Section ${studentSec}`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => navigate('/student/assignments')} className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Open Section Assignments
          </button>
          <button onClick={() => navigate('/student/quizzes')} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">
            Open Section Quizzes
          </button>
          <button onClick={() => navigate('/student/resources')} className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold">
            Open Study Resources
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {subjects.map((sub) => {
            const subSessions = sessions.filter(
              (s) =>
                (s.subjectId && s.subjectId === sub.id) ||
                (s.subjectName || '').toLowerCase() === (sub.name || sub.subjectName || '').toLowerCase()
            );
            const faculty = subSessions[0]?.teacherName || 'Assigned Faculty';
            return (
              <div key={sub.id} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex justify-between">
                  <span className="text-xs font-bold text-campus-700">{sub.code || sub.subjectCode}</span>
                  <span className="text-xs font-semibold text-slate-500">{subSessions.length} weekly session(s)</span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900">{sub.name || sub.subjectName}</h3>
                <p className="text-xs text-slate-600">Instructor: {faculty}</p>
                <p className="text-[11px] text-slate-500">{sub.credits} Credits • {sub.isLab ? 'Practical / Lab Coursework' : 'Lecture Coursework'}</p>
              </div>
            );
          })}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentSubjectsPage() {
  return <StudentSyllabusPage />;
}

export function StudentAssignmentsPage() {
  const {
    currentUser,
    collegeId,
    studentDeptId,
    studentSem,
    studentSec,
    studentBatch,
    eligibleSubjectIds,
    eligibleSubjectNames,
    loading,
  } = useStudentScheduleData();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, AssignmentSubmission>>({});

  const load = async () => {
    const [ass, subs] = await Promise.all([
      fetchCollection<Assignment>(COLLECTIONS.ASSIGNMENTS, collegeId),
      currentUser?.uid
        ? fetchCollectionWhere<AssignmentSubmission>(COLLECTIONS.ASSIGNMENT_SUBMISSIONS, 'studentUid', currentUser.uid)
        : Promise.resolve([] as AssignmentSubmission[]),
    ]);
    const filtered = ass.filter((a) =>
      isStudentEligibleForAssessment(a, {
        studentCollegeId: collegeId,
        studentDeptId,
        studentSem,
        studentSec,
        studentBatch,
        eligibleSubjectIds,
        eligibleSubjectNames,
      })
    );
    setAssignments(filtered);
    const map: Record<string, AssignmentSubmission> = {};
    subs
      .filter((s) => s.studentUid === currentUser?.uid)
      .forEach((s) => (map[s.assignmentId] = s));
    setSubmissions(map);
  };
  useEffect(() => {
    if (!loading) load();
  }, [loading, collegeId, currentUser?.uid, studentDeptId, studentSem, studentSec, studentBatch]);

  const submitSolution = async (a: Assignment) => {
    if (!currentUser) return;
    const notes = prompt(`Submit solution notes or link for "${a.title}":`);
    if (!notes) return;
    const id = `SUB_${a.id}_${currentUser.uid}`;
    await saveDocument(COLLECTIONS.ASSIGNMENT_SUBMISSIONS, id, {
      id,
      assignmentId: a.id,
      collegeId,
      studentUid: currentUser.uid,
      studentName: currentUser.name,
      studentUsn: currentUser.usn || '',
      notes,
      status: 'SUBMITTED',
      submittedAt: Date.now(),
    });
    load();
  };

  return (
    <DashboardLayout
      title="My Assignments"
      subtitle={`Coursework restricted to Semester ${studentSem} • Section ${studentSec}`}
    >
      <div className="space-y-3">
        {assignments.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            No assignments published for Semester {studentSem} Section {studentSec}.
          </div>
        ) : (
          assignments.map((a) => {
            const sub = submissions[a.id];
            return (
              <div key={a.id} className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{a.title} ({a.subjectName})</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sem {a.semester || studentSem} Sec {a.section || a.sectionName || studentSec} • Due: {a.dueDateStr} • Max Marks: {a.maxMarks}
                  </p>
                  {a.description && <p className="text-xs text-slate-600 mt-1">{a.description}</p>}
                </div>
                {sub ? (
                  <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold">
                    {sub.status === 'GRADED' ? `Graded: ${sub.marks}/${a.maxMarks}` : 'Submitted'}
                  </span>
                ) : (
                  <button
                    onClick={() => submitSolution(a)}
                    className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold shrink-0"
                  >
                    Submit Solution
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </DashboardLayout>
  );
}

export function StudentQuizzesPage() {
  const {
    currentUser,
    collegeId,
    studentDeptId,
    studentSem,
    studentSec,
    studentBatch,
    eligibleSubjectIds,
    eligibleSubjectNames,
    loading,
  } = useStudentScheduleData();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Record<string, QuizAttempt>>({});
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const load = async () => {
    const [qz, att] = await Promise.all([
      fetchCollection<Quiz>(COLLECTIONS.QUIZZES, collegeId),
      currentUser?.uid
        ? fetchCollectionWhere<QuizAttempt>(COLLECTIONS.QUIZ_ATTEMPTS, 'studentId', currentUser.uid)
        : Promise.resolve([] as QuizAttempt[]),
    ]);
    const eligible = qz.filter((q) =>
      isStudentEligibleForAssessment(q, {
        studentCollegeId: collegeId,
        studentDeptId,
        studentSem,
        studentSec,
        studentBatch,
        eligibleSubjectIds,
        eligibleSubjectNames,
      })
    );
    setQuizzes(eligible);
    const map: Record<string, QuizAttempt> = {};
    att.filter((a) => a.studentId === currentUser?.uid).forEach((a) => (map[a.quizId] = a));
    setAttempts(map);
  };
  useEffect(() => {
    if (!loading) load();
  }, [loading, collegeId, currentUser?.uid, studentDeptId, studentSem, studentSec, studentBatch]);

  const submitQuiz = async () => {
    if (!activeQuiz || !currentUser) return;
    const qs = activeQuiz.questions || [];
    let correct = 0;
    qs.forEach((q, i) => {
      if (answers[i] === q.correctOptionIndex) correct++;
    });
    const score = qs.length > 0 ? Math.round((correct * 100) / qs.length) : 100;
    const id = `ATT_${activeQuiz.id}_${currentUser.uid}`;
    await saveDocument(COLLECTIONS.QUIZ_ATTEMPTS, id, {
      id,
      collegeId,
      quizId: activeQuiz.id,
      quizTitle: activeQuiz.title,
      studentId: currentUser.uid,
      studentName: currentUser.name,
      score,
      correctCount: correct,
      totalQuestions: qs.length,
      timestamp: Date.now(),
    });
    setActiveQuiz(null);
    load();
  };

  return (
    <DashboardLayout
      title="Online Quizzes & Assessments"
      subtitle={`Assessments restricted to Semester ${studentSem} • Section ${studentSec}`}
    >
      {activeQuiz ? (
        <div className="bg-white p-6 rounded-2xl border border-campus-200 space-y-5">
          <h3 className="text-lg font-bold text-slate-900">{activeQuiz.title}</h3>
          {(activeQuiz.questions || []).map((q, idx) => (
            <div key={idx} className="space-y-2 border-b border-slate-100 pb-4">
              <p className="text-sm font-semibold">{idx + 1}. {q.questionText}</p>
              <div className="space-y-1.5">
                {q.options.map((opt, oIdx) => (
                  <label key={oIdx} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name={`q_${idx}`}
                      checked={answers[idx] === oIdx}
                      onChange={() => setAnswers({ ...answers, [idx]: oIdx })}
                    />
                    {opt}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <button onClick={() => setActiveQuiz(null)} className="px-4 py-2 rounded-lg border text-xs font-bold">Cancel</button>
            <button onClick={submitQuiz} className="px-5 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">Submit Quiz</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {quizzes.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
              No quizzes published for Semester {studentSem} Section {studentSec}.
            </div>
          ) : (
            quizzes.map((q) => {
            const att = attempts[q.id];
            return (
              <div key={q.id} className="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-center">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">{q.title} ({q.subjectName})</h4>
                  <p className="text-xs text-slate-500">{q.questions?.length || 0} Questions • {q.durationMinutes} mins</p>
                </div>
                {att ? (
                  <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">Score: {att.score}%</span>
                ) : (
                  <button
                    onClick={() => {
                      setAnswers({});
                      setActiveQuiz(q);
                    }}
                    className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold"
                  >
                    Attempt Quiz
                  </button>
                )}
              </div>
            );
          })
          )}
        </div>
      )}
    </DashboardLayout>
  );
}

export function StudentResourcesPage() {
  const {
    collegeId,
    studentDeptId,
    studentSem,
    studentSec,
    studentBatch,
    eligibleSubjectIds,
    eligibleSubjectNames,
    loading,
  } = useStudentScheduleData();
  const [resources, setResources] = useState<ResourceItem[]>([]);
  useEffect(() => {
    if (loading) return;
    fetchCollection<ResourceItem>(COLLECTIONS.RESOURCES, collegeId).then((all) =>
      setResources(
        all.filter((r) =>
          isStudentEligibleForAssessment(r, {
            studentCollegeId: collegeId,
            studentDeptId,
            studentSem,
            studentSec,
            studentBatch,
            eligibleSubjectIds,
            eligibleSubjectNames,
          })
        )
      )
    );
  }, [loading, collegeId, studentDeptId, studentSem, studentSec, studentBatch]);

  return (
    <DashboardLayout title="Study Resources & Materials" subtitle="Notes and slides uploaded by your faculty">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {resources.map((r) => (
          <div key={r.id} className="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-center">
            <div>
              <h4 className="font-bold text-sm text-slate-900">{r.title}</h4>
              <p className="text-xs text-slate-500">{r.subjectName} • {r.resourceType}</p>
            </div>
            <a href={r.fileUrl || r.url} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-campus-50 text-campus-800 text-xs font-bold">
              View
            </a>
          </div>
        ))}
      </div>
    </DashboardLayout>
  );
}

export function StudentExamsPage() {
  const { collegeId, studentSem } = useStudentScheduleData();
  const [exams, setExams] = useState<Exam[]>([]);
  const [ia, setIa] = useState<IATimetableItem[]>([]);

  useEffect(() => {
    fetchCollection<Exam>(COLLECTIONS.EXAMS, collegeId).then((l) =>
      setExams(l.filter((e) => !e.semester || e.semester === studentSem))
    );
    fetchCollection<IATimetableItem>(COLLECTIONS.IA_TIMETABLES, collegeId).then((l) =>
      setIa(l.filter((i) => !i.semester || i.semester === studentSem))
    );
  }, [collegeId, studentSem]);

  return (
    <DashboardLayout title="Exams & IA Timetable" subtitle={`Semester ${studentSem} Assessment Schedule`}>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">Internal Assessments ({ia.length})</h3>
          {ia.map((item) => (
            <div key={item.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between">
              <span><strong>{item.iaName}</strong> • {item.subjectName}</span>
              <span>{item.date} | {item.timeSlot} | Room {item.roomNo}</span>
            </div>
          ))}
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">Semester End Exams ({exams.length})</h3>
          {exams.map((ex) => (
            <div key={ex.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between">
              <span><strong>{ex.subjectName}</strong> ({ex.subjectCode})</span>
              <span>{ex.date} | {ex.startTime} | Hall {ex.hallNumber}</span>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentLeavePage() {
  const { currentUser, collegeId } = useStudentScheduleData();
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [form, setForm] = useState({ startDate: '', endDate: '', reason: '' });

  const load = () => {
    fetchCollection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS, collegeId).then((l) =>
      setLeaves(l.filter((x) => x.applicantUid === currentUser?.uid || x.applicantId === currentUser?.uid))
    );
  };
  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const id = `LR_STU_${Date.now()}`;
    await saveDocument(COLLECTIONS.LEAVE_REQUESTS, id, {
      id,
      leaveId: id,
      requestId: id,
      collegeId,
      applicantId: currentUser.uid,
      applicantUid: currentUser.uid,
      applicantName: currentUser.name,
      applicantRole: 'STUDENT',
      startDate: form.startDate,
      endDate: form.endDate,
      reason: form.reason.trim(),
      status: 'PENDING',
      createdAt: Date.now(),
    });
    setForm({ startDate: '', endDate: '', reason: '' });
    load();
  };

  return (
    <DashboardLayout title="Student Leave Applications" subtitle="Apply for leave and monitor status">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleApply} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Apply for Leave</h3>
          <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <textarea rows={3} placeholder="Reason *" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">Submit</button>
        </form>
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">My Leave Records ({leaves.length})</h3>
          {leaves.map((l) => (
            <div key={l.id} className="p-3 rounded-xl border border-slate-200 flex justify-between text-xs">
              <div>
                <p className="font-bold">{l.startDate} → {l.endDate}</p>
                <p className="text-slate-600">{l.reason}</p>
              </div>
              <span className="font-bold text-campus-700">{l.status}</span>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}
