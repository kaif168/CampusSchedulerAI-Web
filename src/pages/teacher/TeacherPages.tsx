import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckSquare,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  findTeacherSingleNextClass,
  isTeacherSession,
} from '../../engine/academicEngines';
import {
  batchSaveDocuments,
  fetchCollection,
  saveDocument,
  updateDocument,
} from '../../services/firestoreService';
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
  Student,
  Timetable,
  TimetableSlot,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';
import { TimetableGrid } from '../../components/TimetableGrid';
import { exportTeacherSchedulePdf } from '../../utils/timetablePdfExporter';
import { exportTeacherScheduleXlsx } from '../../utils/timetableExcelExporter';
import {
  deducePeriodNumber,
  getDayOrder,
  getEffectiveAcademicDay,
  getTodayIsoIst,
  getWorkloadForDesignation,
  normalizeSection,
  parseTimeToMinutes,
} from '../../utils/timeUtils';

function useTeacherData() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const [cs, tts, lvs, stus] = await Promise.all([
        fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId),
        fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId),
        fetchCollection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS, collegeId),
        fetchCollection<Student>(COLLECTIONS.STUDENTS, collegeId),
      ]);

      let myCs = cs.filter((s) => isTeacherSession(s, currentUser));
      if (myCs.length === 0 && tts.length > 0) {
        const derived: ClassSession[] = [];
        for (const tt of tts) {
          for (const sl of tt.slots || []) {
            const fakeCs: ClassSession = {
              sessionId: sl.slotId || sl.id || `TT_${derived.length}`,
              collegeId,
              subjectId: sl.subjectId || '',
              subjectCode: sl.subjectCode || '',
              subjectName: sl.subjectName,
              facultyId: sl.facultyId || sl.teacherUid || '',
              teacherUid: sl.teacherUid || sl.facultyId || '',
              teacherName: sl.teacherName || sl.facultyName || '',
              dayOfWeek: sl.day || sl.dayOfWeek || 'Monday',
              startTime: sl.startTime,
              endTime: sl.endTime,
              semester: tt.semester,
              section: tt.section || sl.sectionName || 'A',
              roomNumber: sl.roomName || sl.roomNumber || '101',
              classType: sl.classType || (sl.isLab ? 'Lab' : 'Theory'),
              isLab: !!sl.isLab,
              batch: sl.batch || 'ALL',
              duration: sl.duration || (sl.isLab ? 2 : 1),
            };
            if (isTeacherSession(fakeCs, currentUser)) derived.push(fakeCs);
          }
        }
        myCs = derived;
      }

      setSessions(myCs);
      setLeaves(lvs);
      setStudents(stus);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [currentUser?.uid, collegeId]);

  return { currentUser, collegeId, sessions, leaves, students, loading, reload };
}

export function TeacherDashboardPage() {
  const { currentUser, collegeId, sessions, leaves, students, loading } = useTeacherData();
  const navigate = useNavigate();
  const [assignmentsCount, setAssignmentsCount] = useState(0);
  const [attAvg, setAttAvg] = useState('—');

  useEffect(() => {
    fetchCollection<Assignment>(COLLECTIONS.ASSIGNMENTS, collegeId).then((a) => setAssignmentsCount(a.length));
    fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId).then((att) => {
      const mine = att.filter((r) => r.teacherUid === currentUser?.uid || r.facultyId === currentUser?.uid);
      if (mine.length > 0) {
        const pres = mine.filter((r) => r.present || r.status === 'PRESENT').length;
        setAttAvg(`${Math.round((pres * 100) / mine.length)}%`);
      }
    });
  }, [collegeId, currentUser?.uid]);

  const effectiveDay = getEffectiveAcademicDay();
  const todaySessions = sessions
    .filter((s) => (s.dayOfWeek || '').toLowerCase() === effectiveDay.toLowerCase())
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const nextClass = currentUser ? findTeacherSingleNextClass(currentUser, sessions, leaves) : null;

  const quickLinks = [
    { label: 'My Timetable & Export', to: '/teacher/timetable', icon: <Calendar size={18} /> },
    { label: 'Take Attendance', to: '/teacher/attendance', icon: <CheckSquare size={18} /> },
    { label: 'My Subjects', to: '/teacher/subjects', icon: <BookOpen size={18} /> },
    { label: 'My Students', to: '/teacher/students', icon: <GraduationCap size={18} /> },
    { label: 'Assignments', to: '/teacher/assignments', icon: <FileText size={18} /> },
    { label: 'Resources', to: '/teacher/resources', icon: <Layers size={18} /> },
    { label: 'Quizzes', to: '/teacher/quizzes', icon: <Award size={18} /> },
    { label: 'Gradebook', to: '/teacher/gradebook', icon: <FileSpreadsheet size={18} /> },
    { label: 'Leave & Substitution', to: '/teacher/leave', icon: <RefreshCw size={18} /> },
    { label: 'AI Assistant', to: '/teacher/assistant', icon: <Sparkles size={18} /> },
  ];

  return (
    <DashboardLayout
      title={`Welcome, ${currentUser?.name || 'Faculty'}`}
      subtitle={`${currentUser?.designation || 'Faculty Member'} • ${currentUser?.collegeName || 'HKBK College of Engineering'}`}
    >
      <div className="space-y-6">
        {/* Next Class Hero Card */}
        <div className="rounded-2xl bg-gradient-to-r from-campus-900 via-campus-800 to-campus-700 p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold">
              <Clock size={12} /> LIVE NEXT CLASS DETECTION (IST)
            </span>
            <h2 className="text-xl font-extrabold">
              {loading
                ? 'Checking live schedule...'
                : nextClass?.session
                ? `${nextClass.session.subjectName} (${nextClass.session.startTime} - ${nextClass.session.endTime})`
                : nextClass?.message || 'No upcoming classes'}
            </h2>
            {nextClass?.session && (
              <p className="text-xs text-blue-100">
                {nextClass.dateLabel} • Sem {nextClass.session.semester} Sec {nextClass.session.section} • Venue:{' '}
                {nextClass.session.roomNumber} ({nextClass.session.isLab ? 'Lab' : 'Classroom'})
              </p>
            )}
          </div>
          <button
            onClick={() => navigate('/teacher/timetable')}
            className="px-4 py-2.5 rounded-xl bg-white text-campus-900 text-xs font-extrabold shrink-0 hover:bg-blue-50"
          >
            View Weekly Timetable
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: "Today's Classes", val: todaySessions.length },
            { label: 'Weekly Sessions', val: sessions.length },
            { label: 'Enrolled Students', val: students.length },
            { label: 'Avg Attendance', val: attAvg },
            { label: 'Assignments', val: assignmentsCount },
          ].map((c) => (
            <div key={c.label} className="bg-white p-4 rounded-xl border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">{c.label}</p>
              <p className="text-2xl font-extrabold text-campus-800 mt-1">{loading ? '—' : c.val}</p>
            </div>
          ))}
        </div>

        {/* Today's Classes + Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Today's Classes ({effectiveDay})</h3>
            {todaySessions.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No lectures or labs scheduled for {effectiveDay}.</p>
            ) : (
              <div className="space-y-2.5">
                {todaySessions.map((s, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between bg-slate-50/50">
                    <div>
                      <p className="font-bold text-sm text-slate-900">{s.subjectName}</p>
                      <p className="text-xs text-slate-500">
                        Sem {s.semester} • Section {s.section} {s.batch && s.batch !== 'ALL' ? `(${s.batch})` : ''} • Room {s.roomNumber}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-bold text-campus-800">{s.startTime} - {s.endTime}</span>
                      <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">{s.isLab ? 'LAB' : 'THEORY'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Faculty Quick Actions</h3>
            <div className="grid grid-cols-2 gap-2">
              {quickLinks.map((q) => (
                <button
                  key={q.to}
                  onClick={() => navigate(q.to)}
                  className="p-3 rounded-xl border border-slate-200 hover:border-campus-600 hover:bg-campus-50 text-left transition-all"
                >
                  <div className="text-campus-700 mb-1.5">{q.icon}</div>
                  <div className="text-xs font-bold text-slate-800 leading-tight">{q.label}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherTimetablePage() {
  const { currentUser, sessions, loading } = useTeacherData();
  const desig = currentUser?.designation || 'Assistant Professor';
  const maxLimit = getWorkloadForDesignation(desig);
  const scheduledHours = sessions.reduce((a, s) => a + (s.duration || 1), 0);

  const slots: TimetableSlot[] = sessions.map((s) => ({
    id: s.sessionId,
    slotId: s.sessionId,
    day: s.dayOfWeek,
    dayOfWeek: s.dayOfWeek,
    periodIndex: deducePeriodNumber(s.startTime),
    startTime: s.startTime,
    endTime: s.endTime,
    subjectName: s.subjectName,
    subjectCode: s.subjectCode,
    teacherName: s.teacherName,
    sectionName: `Sem ${s.semester} Sec ${s.section}`,
    roomNumber: s.roomNumber,
    roomName: s.roomNumber,
    isLab: !!s.isLab,
    classType: s.classType,
    batch: s.batch,
    duration: s.duration || 1,
  }));

  return (
    <DashboardLayout title="My Academic Timetable" subtitle={`${currentUser?.name} • ${desig}`}>
      <div className="space-y-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              Academic Schedule for {currentUser?.name}
            </h3>
            <p className="text-xs text-slate-600">
              Designation: <strong>{desig}</strong> • Weekly Limit: <strong>{maxLimit} hrs</strong> • Scheduled:{' '}
              <strong>{scheduledHours} hrs</strong> • Remaining: <strong>{Math.max(0, maxLimit - scheduledHours)} hrs</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                exportTeacherSchedulePdf(
                  currentUser?.name || 'Faculty',
                  currentUser?.uid || 'FAC',
                  desig,
                  currentUser?.collegeName || 'HKBK College of Engineering',
                  currentUser?.departmentName || 'Computer Science & Engineering',
                  slots
                )
              }
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download size={14} /> Download PDF
            </button>
            <button
              onClick={() =>
                exportTeacherScheduleXlsx(
                  currentUser?.name || 'Faculty',
                  currentUser?.uid || 'FAC',
                  desig,
                  currentUser?.collegeName || 'HKBK College of Engineering',
                  currentUser?.departmentName || 'Computer Science & Engineering',
                  slots
                )
              }
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <FileSpreadsheet size={14} /> Download Excel (.xlsx)
            </button>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-8 text-center">Loading weekly schedule...</p>
        ) : (
          <TimetableGrid slots={slots} showCohort />
        )}
      </div>
    </DashboardLayout>
  );
}

export function TeacherSubjectsPage() {
  const { sessions, loading } = useTeacherData();
  const uniqueSubs = new Map<string, ClassSession[]>();
  sessions.forEach((s) => {
    const k = `${s.subjectName}_${s.semester}_${s.section}`;
    const arr = uniqueSubs.get(k) || [];
    arr.push(s);
    uniqueSubs.set(k, arr);
  });

  return (
    <DashboardLayout title="My Assigned Subjects" subtitle="Subjects mapped to your academic schedule">
      {loading ? (
        <p className="text-xs text-slate-500">Loading...</p>
      ) : uniqueSubs.size === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
          No active subjects found in published timetables.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from(uniqueSubs.entries()).map(([k, list]) => {
            const first = list[0];
            return (
              <div key={k} className="bg-white p-5 rounded-2xl border border-slate-200">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${first.isLab ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-campus-800'}`}>
                  {first.isLab ? 'LABORATORY' : 'THEORY'}
                </span>
                <h3 className="text-base font-bold text-slate-900 mt-2">{first.subjectName}</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Semester {first.semester} • Section {first.section} {first.batch && first.batch !== 'ALL' ? `(${first.batch})` : ''}
                </p>
                <p className="text-xs font-semibold text-campus-700 mt-2">
                  {list.length} slot(s) / week • Room {first.roomNumber}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}

export function TeacherAttendancePage() {
  const { currentUser, collegeId, sessions, students } = useTeacherData();
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [date, setDate] = useState(getTodayIsoIst());
  const [presentMap, setPresentMap] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [logs, setLogs] = useState<AttendanceRecord[]>([]);

  useEffect(() => {
    if (sessions.length > 0 && !selectedSessionId) setSelectedSessionId(sessions[0].sessionId);
  }, [sessions]);

  useEffect(() => {
    fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId).then((r) =>
      setLogs(r.filter((x) => x.teacherUid === currentUser?.uid || x.facultyId === currentUser?.uid))
    );
  }, [collegeId, currentUser?.uid]);

  const activeSession = sessions.find((s) => s.sessionId === selectedSessionId) || sessions[0];
  const cohortStudents = activeSession
    ? students.filter(
        (st) =>
          st.semester === activeSession.semester &&
          normalizeSection(st.section) === normalizeSection(activeSession.section)
      )
    : [];

  useEffect(() => {
    const init: Record<string, boolean> = {};
    cohortStudents.forEach((s) => {
      init[s.uid || s.id] = true;
    });
    setPresentMap(init);
  }, [selectedSessionId, students.length]);

  const handleSaveAttendance = async () => {
    if (!activeSession || cohortStudents.length === 0) return;
    setSaving(true);
    try {
      const docs = cohortStudents.map((st) => {
        const stuKey = st.uid || st.id;
        const isPres = presentMap[stuKey] !== false;
        const recId = `ATT_${activeSession.sessionId}_${date}_${st.usn || st.id}`;
        const rec: AttendanceRecord = {
          id: recId,
          recordId: recId,
          collegeId,
          departmentId: activeSession.departmentId || 'DEP_1791378689578',
          subjectId: activeSession.subjectId,
          subjectName: activeSession.subjectName,
          facultyId: currentUser?.uid || activeSession.facultyId,
          teacherUid: currentUser?.uid || activeSession.teacherUid,
          teacherName: currentUser?.name || activeSession.teacherName,
          studentId: stuKey,
          studentName: st.name,
          usn: st.usn,
          studentUsn: st.usn,
          date,
          slotId: activeSession.sessionId,
          sessionId: activeSession.sessionId,
          section: activeSession.section,
          semester: activeSession.semester,
          present: isPres,
          status: isPres ? 'PRESENT' : 'ABSENT',
          timestamp: Date.now(),
        };
        return { id: recId, data: rec };
      });
      await batchSaveDocuments(COLLECTIONS.ATTENDANCE, docs);
      setStatusMsg(`Saved attendance for ${docs.length} students in ${activeSession.subjectName} (${date}).`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Take Class Attendance" subtitle="Mark and sync live attendance records to Cloud Firestore">
      <div className="space-y-5">
        {statusMsg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">{statusMsg}</div>}

        <div className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Class Session</label>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {sessions.map((s) => (
                <option key={s.sessionId} value={s.sessionId}>
                  {s.dayOfWeek} {s.startTime} — {s.subjectName} (Sem {s.semester} Sec {s.section})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Attendance Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900">
              Enrolled Students ({cohortStudents.length})
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  const all: Record<string, boolean> = {};
                  cohortStudents.forEach((s) => (all[s.uid || s.id] = true));
                  setPresentMap(all);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold"
              >
                Mark All Present
              </button>
              <button
                onClick={() => {
                  const all: Record<string, boolean> = {};
                  cohortStudents.forEach((s) => (all[s.uid || s.id] = false));
                  setPresentMap(all);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-bold"
              >
                Mark All Absent
              </button>
              <button
                onClick={handleSaveAttendance}
                disabled={saving || cohortStudents.length === 0}
                className="px-4 py-1.5 rounded-lg bg-campus-700 text-white text-xs font-bold"
              >
                {saving ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {cohortStudents.map((st) => {
              const key = st.uid || st.id;
              const isPres = presentMap[key] !== false;
              return (
                <div key={st.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-mono text-xs font-bold text-campus-800 mr-2">{st.usn}</span>
                    <span className="text-xs font-semibold text-slate-900">{st.name}</span>
                  </div>
                  <button
                    onClick={() => setPresentMap({ ...presentMap, [key]: !isPres })}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      isPres ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                    }`}
                  >
                    {isPres ? 'PRESENT' : 'ABSENT'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <h3 className="text-sm font-bold text-slate-900 mb-2">Recent Logged Entries ({logs.length})</h3>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
            {logs.slice(0, 30).map((l, i) => (
              <div key={i} className="py-2 flex justify-between">
                <span>{l.date} • {l.studentName} ({l.subjectName})</span>
                <span className={l.present ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                  {l.present ? 'PRESENT' : 'ABSENT'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherAssignmentsPage() {
  const { currentUser } = useAuth();
  const [list, setList] = useState<Assignment[]>([]);
  const [subs, setSubs] = useState<AssignmentSubmission[]>([]);
  const [selectedAss, setSelectedAss] = useState<Assignment | null>(null);
  const [form, setForm] = useState({ title: '', subjectName: '', dueDateStr: '', maxMarks: 20, targetAudience: 'ALL', targetValue: '', description: '' });

  const cId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const load = () => {
    fetchCollection<Assignment>(COLLECTIONS.ASSIGNMENTS, cId).then(setList);
  };
  useEffect(() => {
    load();
  }, [cId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `ASS_${Date.now()}`;
    await saveDocument(COLLECTIONS.ASSIGNMENTS, id, {
      id,
      assignmentId: id,
      collegeId: cId,
      departmentId: currentUser?.departmentId || 'DEP_1791378689578',
      teacherUid: currentUser?.uid || '',
      facultyId: currentUser?.uid || '',
      teacherName: currentUser?.name || 'Faculty',
      subjectName: form.subjectName.trim(),
      title: form.title.trim(),
      description: form.description.trim(),
      dueDateStr: form.dueDateStr,
      maxMarks: form.maxMarks,
      targetAudience: form.targetAudience,
      targetValue: form.targetValue.trim(),
      status: 'PUBLISHED',
      createdAt: Date.now(),
    });
    setForm({ title: '', subjectName: '', dueDateStr: '', maxMarks: 20, targetAudience: 'ALL', targetValue: '', description: '' });
    load();
  };

  const viewSubmissions = async (a: Assignment) => {
    setSelectedAss(a);
    const allSubs = await fetchCollection<AssignmentSubmission>(COLLECTIONS.ASSIGNMENT_SUBMISSIONS);
    setSubs(allSubs.filter((s) => s.assignmentId === a.id));
  };

  return (
    <DashboardLayout title="Assignments & Evaluations" subtitle="Create coursework assignments and grade student submissions">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreate} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Create New Assignment</h3>
          <input
            type="text"
            placeholder="Title *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder="Subject Name *"
            value={form.subjectName}
            onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={form.dueDateStr}
              onChange={(e) => setForm({ ...form, dueDateStr: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="number"
              placeholder="Max Marks"
              value={form.maxMarks}
              onChange={(e) => setForm({ ...form, maxMarks: Number(e.target.value) })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <textarea
            rows={3}
            placeholder="Instructions / Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Publish Assignment
          </button>
        </form>

        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">Published Assignments ({list.length})</h3>
            {list.map((a) => (
              <div
                key={a.id}
                onClick={() => viewSubmissions(a)}
                className="p-3.5 rounded-xl border border-slate-200 hover:border-campus-600 cursor-pointer flex justify-between"
              >
                <div>
                  <p className="font-bold text-sm text-slate-900">{a.title}</p>
                  <p className="text-xs text-slate-500">{a.subjectName} • Due: {a.dueDateStr} • Max Marks: {a.maxMarks}</p>
                </div>
                <span className="text-xs font-bold text-campus-700">View Submissions →</span>
              </div>
            ))}
          </div>

          {selectedAss && (
            <div className="bg-white p-5 rounded-2xl border border-campus-200 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">Submissions for {selectedAss.title} ({subs.length})</h4>
              {subs.length === 0 ? (
                <p className="text-xs text-slate-500">No student submissions logged yet.</p>
              ) : (
                subs.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold">{s.studentName} ({s.studentUsn || s.studentUid})</p>
                      <p className="text-slate-600">{s.notes || 'Attached submission'}</p>
                    </div>
                    <button
                      onClick={async () => {
                        const marksStr = prompt(`Enter marks (max ${selectedAss.maxMarks}):`, String(s.marks ?? selectedAss.maxMarks));
                        if (marksStr === null) return;
                        await updateDocument(COLLECTIONS.ASSIGNMENT_SUBMISSIONS, s.id, {
                          marks: Number(marksStr),
                          status: 'GRADED',
                          feedback: 'Evaluated on Web Portal',
                        });
                        viewSubmissions(selectedAss);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                    >
                      {s.status === 'GRADED' ? `Graded: ${s.marks}/${selectedAss.maxMarks}` : 'Grade'}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherResourcesPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [form, setForm] = useState({ title: '', subjectName: '', resourceType: 'Notes PDF', fileUrl: '', description: '' });

  const load = () => fetchCollection<ResourceItem>(COLLECTIONS.RESOURCES, collegeId).then(setResources);
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `RES_${Date.now()}`;
    await saveDocument(COLLECTIONS.RESOURCES, id, {
      id,
      resourceId: id,
      collegeId,
      departmentId: currentUser?.departmentId || 'DEP_1791378689578',
      teacherUid: currentUser?.uid || '',
      uploadedByFacultyId: currentUser?.uid || '',
      subjectName: form.subjectName.trim(),
      title: form.title.trim(),
      fileUrl: form.fileUrl.trim(),
      url: form.fileUrl.trim(),
      resourceType: form.resourceType,
      description: form.description.trim(),
      createdAt: Date.now(),
    });
    setForm({ title: '', subjectName: '', resourceType: 'Notes PDF', fileUrl: '', description: '' });
    load();
  };

  return (
    <DashboardLayout title="Study Resources & Notes" subtitle="Share lecture slides, notes, and reference links">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAdd} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Upload / Share Resource</h3>
          <input
            type="text"
            placeholder="Resource Title *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="text"
            placeholder="Subject Name *"
            value={form.subjectName}
            onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <input
            type="url"
            placeholder="Resource URL / Drive PDF Link *"
            value={form.fileUrl}
            onChange={(e) => setForm({ ...form, fileUrl: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Publish Resource
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Published Study Materials ({resources.length})</h3>
          {resources.map((r) => (
            <div key={r.id} className="p-3.5 rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <p className="font-bold text-sm text-slate-900">{r.title}</p>
                <p className="text-xs text-slate-500">{r.subjectName} • {r.resourceType}</p>
              </div>
              <a
                href={r.fileUrl || r.url}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-campus-50 text-campus-800 text-xs font-bold hover:bg-campus-100"
              >
                Open Link
              </a>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherQuizzesPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [title, setTitle] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [questionText, setQuestionText] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [opt3, setOpt3] = useState('');
  const [opt4, setOpt4] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);

  const load = () => fetchCollection<Quiz>(COLLECTIONS.QUIZZES, collegeId).then(setQuizzes);
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `QUIZ_${Date.now()}`;
    await saveDocument(COLLECTIONS.QUIZZES, id, {
      id,
      quizId: id,
      collegeId,
      departmentId: currentUser?.departmentId || 'DEP_1791378689578',
      subjectName: subjectName.trim(),
      title: title.trim(),
      durationMinutes,
      totalMarks: 10,
      targetAudience: 'ALL',
      createdBy: currentUser?.name || 'Faculty',
      questions: [
        {
          questionText: questionText.trim(),
          options: [opt1.trim(), opt2.trim(), opt3.trim(), opt4.trim()],
          correctOptionIndex: correctIdx,
        },
      ],
    });
    setTitle('');
    setSubjectName('');
    setQuestionText('');
    setOpt1('');
    setOpt2('');
    setOpt3('');
    setOpt4('');
    load();
  };

  return (
    <DashboardLayout title="Quizzes & Assessments" subtitle="Publish interactive online MCQ quizzes for students">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreate} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2.5 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Create Assessment</h3>
          <input type="text" placeholder="Quiz Title *" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="text" placeholder="Subject *" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="number" placeholder="Duration (mins)" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          <input type="text" placeholder="Question *" value={questionText} onChange={(e) => setQuestionText(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <div className="grid grid-cols-2 gap-2">
            <input type="text" placeholder="Option A *" value={opt1} onChange={(e) => setOpt1(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" required />
            <input type="text" placeholder="Option B *" value={opt2} onChange={(e) => setOpt2(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" required />
            <input type="text" placeholder="Option C *" value={opt3} onChange={(e) => setOpt3(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" required />
            <input type="text" placeholder="Option D *" value={opt4} onChange={(e) => setOpt4(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg" required />
          </div>
          <select value={correctIdx} onChange={(e) => setCorrectIdx(Number(e.target.value))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
            <option value={0}>Correct: Option A</option>
            <option value={1}>Correct: Option B</option>
            <option value={2}>Correct: Option C</option>
            <option value={3}>Correct: Option D</option>
          </select>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Publish Quiz
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Published Quizzes ({quizzes.length})</h3>
          {quizzes.map((q) => (
            <div key={q.id} className="p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between">
                <span className="font-bold text-sm text-slate-900">{q.title}</span>
                <span className="text-xs font-bold text-campus-700">{q.durationMinutes} mins</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">{q.subjectName} • {q.questions?.length || 0} question(s)</p>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherGradebookPage() {
  const { collegeId, students } = useTeacherData();
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);

  useEffect(() => {
    fetchCollection<QuizAttempt>(COLLECTIONS.QUIZ_ATTEMPTS).then(setAttempts);
    fetchCollection<AssignmentSubmission>(COLLECTIONS.ASSIGNMENT_SUBMISSIONS).then(setSubmissions);
  }, [collegeId]);

  return (
    <DashboardLayout title="Academic Gradebook" subtitle="Student assignment & quiz performance ledger">
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-600">
            <tr>
              <th className="p-3">USN</th>
              <th className="p-3">Student</th>
              <th className="p-3">Cohort</th>
              <th className="p-3">Assignment Status</th>
              <th className="p-3">Latest Quiz Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((st) => {
              const sub = submissions.find((s) => s.studentUid === st.uid || s.studentUsn === st.usn);
              const att = attempts.find((a) => a.studentId === st.uid || a.studentId === st.id);
              return (
                <tr key={st.id}>
                  <td className="p-3 font-mono font-bold text-campus-800">{st.usn}</td>
                  <td className="p-3 font-semibold">{st.name}</td>
                  <td className="p-3">Sem {st.semester} Sec {st.section}</td>
                  <td className="p-3">
                    {sub ? `${sub.status} (${sub.marks ?? '—'} marks)` : 'Not Submitted'}
                  </td>
                  <td className="p-3 font-bold text-emerald-700">
                    {att ? `${att.score}%` : 'No attempts'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </DashboardLayout>
  );
}

export function TeacherWorkloadAvailabilityPage() {
  const { currentUser, sessions, leaves } = useTeacherData();
  const [day, setDay] = useState('Monday');
  const maxLimit = getWorkloadForDesignation(currentUser?.designation);
  const scheduled = sessions.reduce((a, s) => a + (s.duration || 1), 0);

  const periodTimes = [
    '08:20 AM - 09:00 AM',
    '09:20 AM - 10:10 AM',
    '10:10 AM - 11:00 AM',
    '11:00 AM - 11:55 AM',
    '11:55 AM - 12:50 PM',
    '01:40 PM - 02:30 PM',
    '02:30 PM - 03:20 PM',
    '03:20 PM - 04:10 PM',
  ];

  const daySessions = sessions.filter((s) => (s.dayOfWeek || '').toLowerCase() === day.toLowerCase());

  return (
    <DashboardLayout title="Faculty Workload & Daily Availability" subtitle="Real-time teaching bandwidth and period-by-period availability">
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Designation Weekly Cap</p>
            <p className="text-2xl font-extrabold text-campus-800">{maxLimit} hrs</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Scheduled Workload</p>
            <p className="text-2xl font-extrabold text-slate-900">{scheduled} hrs</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Remaining Bandwidth</p>
            <p className="text-2xl font-extrabold text-emerald-700">{Math.max(0, maxLimit - scheduled)} hrs</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Period Availability Inspector</h3>
            <select
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {periodTimes.map((t, idx) => {
              const pNum = idx + 1;
              const match = daySessions.find((s) => deducePeriodNumber(s.startTime) === pNum);
              return (
                <div
                  key={pNum}
                  className={`p-3.5 rounded-xl border ${
                    match ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50/70 border-emerald-200'
                  }`}
                >
                  <div className="flex justify-between text-[11px] font-bold">
                    <span>Period {pNum}</span>
                    <span className={match ? 'text-amber-800' : 'text-emerald-700'}>
                      {match ? 'OCCUPIED' : 'FREE'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{t}</div>
                  {match && (
                    <div className="mt-2 text-xs font-bold text-slate-900">
                      {match.subjectName} (Sem {match.semester} {match.section})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherLeavePage() {
  const { currentUser, collegeId, leaves, reload } = useTeacherData();
  const [form, setForm] = useState({ startDate: '', endDate: '', reason: '' });
  const [msg, setMsg] = useState('');

  const myLeaves = leaves
    .filter((l) => l.applicantId === currentUser?.uid || l.applicantUid === currentUser?.uid || l.applicantName === currentUser?.name)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.startDate > form.endDate) {
      setMsg('Start date cannot be after end date.');
      return;
    }
    const id = `LR_${Date.now()}`;
    await saveDocument(COLLECTIONS.LEAVE_REQUESTS, id, {
      id,
      leaveId: id,
      requestId: id,
      collegeId,
      applicantId: currentUser?.uid || '',
      applicantUid: currentUser?.uid || '',
      applicantName: currentUser?.name || 'Faculty',
      applicantRole: 'TEACHER',
      startDate: form.startDate,
      endDate: form.endDate,
      reason: form.reason.trim(),
      status: 'PENDING',
      createdAt: Date.now(),
    });
    setForm({ startDate: '', endDate: '', reason: '' });
    setMsg('Leave request submitted for administrative review & AI substitution.');
    reload();
  };

  return (
    <DashboardLayout title="Leave Requests & Substitutions" subtitle="Apply for faculty leave and track assigned substitutes">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSubmit} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Apply for Leave</h3>
          {msg && <p className="text-xs p-2.5 rounded bg-blue-50 text-campus-800">{msg}</p>}
          <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <textarea rows={3} placeholder="Reason *" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Submit Leave Application
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">My Leave History ({myLeaves.length})</h3>
          {myLeaves.map((l) => (
            <div key={l.id} className="p-3.5 rounded-xl border border-slate-200 flex justify-between items-start">
              <div>
                <p className="font-bold text-xs text-slate-900">{l.startDate} → {l.endDate}</p>
                <p className="text-xs text-slate-600 mt-0.5">{l.reason}</p>
                {l.substitutedFacultyName && (
                  <p className="text-[11px] font-bold text-campus-700 mt-1">Assigned Substitute: {l.substitutedFacultyName}</p>
                )}
              </div>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${l.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : l.status === 'REJECTED' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                {l.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function TeacherCalendarPage() {
  const { collegeId, sessions } = useTeacherData();
  const [exams, setExams] = useState<Exam[]>([]);
  const [ia, setIa] = useState<IATimetableItem[]>([]);

  useEffect(() => {
    fetchCollection<Exam>(COLLECTIONS.EXAMS, collegeId).then(setExams);
    fetchCollection<IATimetableItem>(COLLECTIONS.IA_TIMETABLES, collegeId).then(setIa);
  }, [collegeId]);

  const sorted = [...sessions].sort((a, b) => {
    const da = getDayOrder(a.dayOfWeek);
    const db = getDayOrder(b.dayOfWeek);
    return da !== db ? da - db : parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
  });

  return (
    <DashboardLayout title="Academic Calendar & Examination Dates" subtitle="Unified view of weekly lectures, IA tests, and SEE exams">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CalendarClock size={16} className="text-campus-700" /> Weekly Lecture Schedule ({sorted.length})
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {sorted.map((s, i) => (
              <div key={i} className="py-2 flex justify-between">
                <span><strong>{s.dayOfWeek}</strong> • {s.subjectName} (Sem {s.semester} {s.section})</span>
                <span className="text-slate-600">{s.startTime} - {s.endTime}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Examinations & IA Schedule ({exams.length + ia.length})</h3>
          <div className="divide-y divide-slate-100 text-xs">
            {ia.map((item) => (
              <div key={item.id} className="py-2 flex justify-between">
                <span><strong>{item.iaName}</strong> • {item.subjectName}</span>
                <span className="text-slate-500">{item.date} • {item.timeSlot}</span>
              </div>
            ))}
            {exams.map((ex) => (
              <div key={ex.id} className="py-2 flex justify-between">
                <span><strong>SEE</strong> • {ex.subjectName}</span>
                <span className="text-slate-500">{ex.date} • Hall {ex.hallNumber}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
