import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Calendar,
  CalendarClock,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Sparkles,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { detectCurrentClass } from '../../engine/academicEngines';
import { fetchCollection, saveDocument } from '../../services/firestoreService';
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
  getEffectiveAcademicDay,
  normalizeSection,
  parseTimeToMinutes,
} from '../../utils/timeUtils';

function useStudentScheduleData() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const studentSem = extractSemesterNumber(currentUser?.semester) || 7;
  const studentSec = normalizeSection(currentUser?.sectionId) || 'A';

  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [timetable, setTimetable] = useState<Timetable | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId),
      fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId),
    ])
      .then(([cs, tts]) => {
        const matchedTt = tts.find(
          (t) =>
            (!t.semester || t.semester === studentSem) &&
            (!t.section || normalizeSection(t.section) === studentSec)
        );
        if (matchedTt) setTimetable(matchedTt);

        const matchedCs = cs.filter(
          (s) =>
            (!s.semester || s.semester === studentSem) &&
            (!s.section || normalizeSection(s.section) === studentSec)
        );
        if (matchedCs.length > 0) {
          setSessions(matchedCs);
        } else if (matchedTt?.slots) {
          setSessions(
            matchedTt.slots.map((sl, i) => ({
              sessionId: sl.slotId || sl.id || `S_${i}`,
              collegeId,
              subjectId: sl.subjectId || '',
              subjectCode: sl.subjectCode || '',
              subjectName: sl.subjectName,
              facultyId: sl.facultyId || '',
              teacherName: sl.teacherName || sl.facultyName || 'Faculty',
              dayOfWeek: sl.day || sl.dayOfWeek || 'Monday',
              startTime: sl.startTime,
              endTime: sl.endTime,
              semester: matchedTt.semester,
              section: matchedTt.section || studentSec,
              roomNumber: sl.roomName || sl.roomNumber || '101',
              classType: sl.classType || (sl.isLab ? 'Lab' : 'Theory'),
              isLab: !!sl.isLab,
              batch: sl.batch || 'ALL',
              duration: sl.duration || 1,
            }))
          );
        }
      })
      .finally(() => setLoading(false));
  }, [collegeId, studentSem, studentSec]);

  return { currentUser, collegeId, studentSem, studentSec, sessions, timetable, loading };
}

export function StudentDashboardPage() {
  const { currentUser, studentSem, studentSec, sessions, loading } = useStudentScheduleData();
  const navigate = useNavigate();
  const detection = detectCurrentClass(sessions);
  const effectiveDay = getEffectiveAcademicDay();
  const todayClasses = sessions
    .filter((s) => (s.dayOfWeek || '').toLowerCase() === effectiveDay.toLowerCase())
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  return (
    <DashboardLayout
      title={`Welcome, ${currentUser?.name || 'Student'}`}
      subtitle={`USN: ${currentUser?.usn || 'Pending'} • Semester ${studentSem} • Section ${studentSec} • ${currentUser?.collegeName || 'HKBK College of Engineering'}`}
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

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Attendance & Academics', to: '/student/academics', icon: <ClipboardCheck size={18} /> },
            { label: 'Assignments', to: '/student/assignments', icon: <FileText size={18} /> },
            { label: 'Online Quizzes', to: '/student/quizzes', icon: <Award size={18} /> },
            { label: 'Exams & IA Schedule', to: '/student/exams', icon: <CalendarClock size={18} /> },
            { label: 'Ask AI Assistant', to: '/student/assistant', icon: <Sparkles size={18} /> },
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

export function StudentAcademicsPage() {
  const { currentUser, collegeId, studentSem } = useStudentScheduleData();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);

  useEffect(() => {
    fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId).then((all) =>
      setRecords(
        all.filter(
          (r) =>
            r.studentId === currentUser?.uid ||
            (currentUser?.usn && (r.usn === currentUser.usn || r.studentUsn === currentUser.usn))
        )
      )
    );
    fetchCollection<Exam>(COLLECTIONS.EXAMS, collegeId).then(setExams);
  }, [collegeId, currentUser?.uid, currentUser?.usn]);

  const bySubject = new Map<string, { present: number; total: number }>();
  records.forEach((r) => {
    const sub = r.subjectName || 'Course';
    const cur = bySubject.get(sub) || { present: 0, total: 0 };
    cur.total++;
    if (r.present || r.status === 'PRESENT') cur.present++;
    bySubject.set(sub, cur);
  });

  const totalP = records.filter((r) => r.present || r.status === 'PRESENT').length;
  const overallPct = records.length ? Math.round((totalP * 100) / records.length) : 0;

  return (
    <DashboardLayout title="Student Academics & Attendance" subtitle={`Term 2026-27 • Semester ${studentSem}`}>
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Overall Attendance</p>
            <p className={`text-3xl font-extrabold mt-1 ${overallPct >= 75 ? 'text-emerald-700' : 'text-amber-600'}`}>
              {overallPct}%
            </p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Classes Attended</p>
            <p className="text-3xl font-extrabold text-campus-800 mt-1">{totalP} / {records.length}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Scheduled Exams</p>
            <p className="text-3xl font-extrabold text-indigo-700 mt-1">{exams.length}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Subject-Wise Attendance Breakdown</h3>
          {bySubject.size === 0 ? (
            <p className="text-xs text-slate-500">No attendance records logged for your account yet.</p>
          ) : (
            Array.from(bySubject.entries()).map(([sub, st]) => {
              const pct = Math.round((st.present * 100) / st.total);
              return (
                <div key={sub} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span>{sub}</span>
                    <span>{st.present}/{st.total} ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${pct >= 75 ? 'bg-emerald-600' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function StudentSubjectsPage() {
  const { collegeId, studentSem } = useStudentScheduleData();
  const [subjects, setSubjects] = useState<Subject[]>([]);

  useEffect(() => {
    fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId).then((all) =>
      setSubjects(all.filter((s) => !s.semester || s.semester === studentSem))
    );
  }, [collegeId, studentSem]);

  return (
    <DashboardLayout title="My Semester Subjects" subtitle={`Curriculum courses for Semester ${studentSem}`}>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {subjects.map((sub) => (
          <div key={sub.id} className="bg-white p-5 rounded-2xl border border-slate-200">
            <div className="flex justify-between">
              <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-bold">{sub.code || sub.subjectCode}</span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sub.isLab ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-campus-800'}`}>
                {sub.isLab ? 'LAB' : 'THEORY'}
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-900 mt-2">{sub.name || sub.subjectName}</h3>
            <p className="text-xs text-slate-500 mt-1">{sub.credits} Credits • {sub.weeklyHoursRequired} hrs/week</p>
          </div>
        ))}
      </div>
    </DashboardLayout>
  );
}

export function StudentAssignmentsPage() {
  const { currentUser, collegeId } = useStudentScheduleData();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, AssignmentSubmission>>({});

  const load = async () => {
    const [ass, subs] = await Promise.all([
      fetchCollection<Assignment>(COLLECTIONS.ASSIGNMENTS, collegeId),
      fetchCollection<AssignmentSubmission>(COLLECTIONS.ASSIGNMENT_SUBMISSIONS),
    ]);
    setAssignments(ass);
    const map: Record<string, AssignmentSubmission> = {};
    subs
      .filter((s) => s.studentUid === currentUser?.uid)
      .forEach((s) => (map[s.assignmentId] = s));
    setSubmissions(map);
  };
  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

  const submitSolution = async (a: Assignment) => {
    if (!currentUser) return;
    const notes = prompt(`Submit solution notes or link for "${a.title}":`);
    if (!notes) return;
    const id = `SUB_${a.id}_${currentUser.uid}`;
    await saveDocument(COLLECTIONS.ASSIGNMENT_SUBMISSIONS, id, {
      id,
      assignmentId: a.id,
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
    <DashboardLayout title="My Assignments" subtitle="Submit coursework solutions and check grades">
      <div className="space-y-3">
        {assignments.map((a) => {
          const sub = submissions[a.id];
          return (
            <div key={a.id} className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900">{a.title} ({a.subjectName})</h3>
                <p className="text-xs text-slate-500 mt-0.5">Due: {a.dueDateStr} • Max Marks: {a.maxMarks}</p>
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
        })}
      </div>
    </DashboardLayout>
  );
}

export function StudentQuizzesPage() {
  const { currentUser, collegeId } = useStudentScheduleData();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Record<string, QuizAttempt>>({});
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const load = async () => {
    const [qz, att] = await Promise.all([
      fetchCollection<Quiz>(COLLECTIONS.QUIZZES, collegeId),
      fetchCollection<QuizAttempt>(COLLECTIONS.QUIZ_ATTEMPTS),
    ]);
    setQuizzes(qz);
    const map: Record<string, QuizAttempt> = {};
    att.filter((a) => a.studentId === currentUser?.uid).forEach((a) => (map[a.quizId] = a));
    setAttempts(map);
  };
  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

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
    <DashboardLayout title="Online Quizzes & Assessments" subtitle="Attempt published assessments">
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
          {quizzes.map((q) => {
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
          })}
        </div>
      )}
    </DashboardLayout>
  );
}

export function StudentResourcesPage() {
  const { collegeId } = useStudentScheduleData();
  const [resources, setResources] = useState<ResourceItem[]>([]);
  useEffect(() => {
    fetchCollection<ResourceItem>(COLLECTIONS.RESOURCES, collegeId).then(setResources);
  }, [collegeId]);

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
