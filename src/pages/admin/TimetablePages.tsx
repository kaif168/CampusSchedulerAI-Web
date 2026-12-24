import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { Chromosome } from '../../engine/constraintChecker';
import { generateXaiRationale } from '../../engine/explainableAI';
import { GeneticAlgorithm } from '../../engine/geneticAlgorithm';
import {
  batchSaveDocuments,
  deleteDocument,
  fetchCollection,
  saveDocument,
} from '../../services/firestoreService';
import {
  ClassAssignment,
  ClassSession,
  Classroom,
  Department,
  Faculty,
  Laboratory,
  Section,
  Semester,
  Student,
  Subject,
  Timetable,
  TimetableSlot,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';
import { TimetableGrid } from '../../components/TimetableGrid';
import { exportTimetablePdf } from '../../utils/timetablePdfExporter';
import { exportTimetableXlsx } from '../../utils/timetableExcelExporter';
import {
  parseClassroomImportFile,
  parseFacultyImportFile,
  parseStudentImportFile,
} from '../../utils/excelImporter';
import { formatSemesterOrdinal, normalizeSection } from '../../utils/timeUtils';
import { formatCollegeName } from '../../utils/collegeIdentity';

export function ClassAssignmentPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';

  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [form, setForm] = useState({
    departmentId: 'DEP_1791378689578',
    semester: 7,
    section: 'A',
    subjectId: '',
    facultyId: '',
    classType: 'Theory',
    batch: 'ALL',
    weeklyHours: 4,
  });
  const [statusMsg, setStatusMsg] = useState('');

  const load = () => {
    Promise.all([
      fetchCollection<ClassAssignment>(COLLECTIONS.CLASS_ASSIGNMENTS, collegeId),
      fetchCollection<Department>(COLLECTIONS.DEPARTMENTS, collegeId),
      fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId),
      fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId),
    ]).then(([ca, deps, subs, fac]) => {
      setAssignments(ca);
      setDepartments(deps);
      setSubjects(subs);
      setFaculty(fac.sort((a, b) => (a.name || '').localeCompare(b.name || '')));
      if (deps.length > 0) setForm((f) => ({ ...f, departmentId: deps[0].id }));
    });
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleSubjectChange = (subId: string) => {
    const sub = subjects.find((s) => s.id === subId);
    const isLab = !!(sub && (sub.isLab || sub.lab || sub.type?.toLowerCase() === 'lab'));
    setForm((f) => ({
      ...f,
      subjectId: subId,
      classType: isLab ? 'Lab' : 'Theory',
      batch: isLab ? (f.batch === 'ALL' ? 'B1' : f.batch) : 'ALL',
      weeklyHours: sub ? sub.weeklyHoursRequired || sub.credits || (isLab ? 2 : 4) : f.weeklyHours,
      semester: sub?.semester || f.semester,
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const sub = subjects.find((s) => s.id === form.subjectId);
    const fac = faculty.find((f) => f.id === form.facultyId || f.uid === form.facultyId);
    if (!sub || !fac) {
      setStatusMsg('Please select both a Subject and a Faculty member.');
      return;
    }

    const secNorm = normalizeSection(form.section) || 'A';
    const cleanSub = (sub.name || sub.subjectName || 'SUB').replace(/[^a-zA-Z0-9]/g, '');
    const batchSuffix = form.batch !== 'ALL' ? `_${form.batch}` : '';
    const docId = `ASSIGN_${collegeId}_${form.departmentId}_${form.semester}_${secNorm}_${cleanSub}${batchSuffix}`;

    // Duplicate check
    const dup = assignments.find(
      (ex) =>
        ex.semester === form.semester &&
        normalizeSection(ex.section) === secNorm &&
        (ex.subjectId === sub.id || ex.subjectName === (sub.name || sub.subjectName)) &&
        (ex.batch || 'ALL').toUpperCase() === form.batch.toUpperCase()
    );
    if (dup) {
      setStatusMsg(
        `Duplicate Assignment: '${sub.name || sub.subjectName}' is already assigned to Section ${secNorm} (${form.batch}) in Semester ${form.semester}.`
      );
      return;
    }

    const ca: ClassAssignment = {
      id: docId,
      assignmentId: docId,
      collegeId,
      departmentId: form.departmentId,
      departmentName: departments.find((d) => d.id === form.departmentId)?.name || 'Computer Science & Engineering',
      academicYear: '2026-27',
      subjectId: sub.id,
      subjectCode: sub.code || sub.subjectCode || '',
      subjectName: sub.name || sub.subjectName || 'Subject',
      facultyId: fac.uid || fac.id,
      teacherUid: fac.uid || fac.id,
      teacherName: fac.name,
      semester: form.semester,
      section: secNorm,
      sectionId: secNorm,
      sectionName: secNorm,
      classType: form.classType,
      batch: form.batch,
      weeklyHours: form.weeklyHours,
      credits: form.weeklyHours,
    };

    await saveDocument(COLLECTIONS.CLASS_ASSIGNMENTS, docId, ca);
    setStatusMsg(`Assigned '${ca.subjectName}' (${ca.classType} • ${ca.batch}) to ${ca.teacherName} for Sem ${ca.semester} Sec ${ca.section}.`);
    load();
  };

  return (
    <DashboardLayout
      title="Class Assignments & Batch Mapping"
      subtitle="Bind Theory & Laboratory (Full Section / B1 / B2) courses to faculty"
    >
      <div className="space-y-5">
        {statusMsg && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-campus-900">
            {statusMsg}
          </div>
        )}

        <form onSubmit={handleCreate} className="bg-white p-5 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Subject</label>
            <select
              value={form.subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              required
            >
              <option value="">-- Select Subject --</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code || s.subjectCode} — {s.name || s.subjectName} (Sem {s.semester})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Faculty Member</label>
            <select
              value={form.facultyId}
              onChange={(e) => setForm({ ...form, facultyId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              required
            >
              <option value="">-- Select Faculty --</option>
              {faculty.map((f) => (
                <option key={f.id} value={f.uid || f.id}>
                  {f.name} ({f.designation})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Semester</label>
              <input
                type="number"
                min={1}
                max={8}
                value={form.semester}
                onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Section</label>
              <select
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {['A', 'B', 'C', 'D'].map((s) => (
                  <option key={s} value={s}>Sec {s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Batch</label>
              <select
                value={form.batch}
                onChange={(e) => setForm({ ...form, batch: e.target.value })}
                className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">ALL</option>
                <option value="B1">Batch B1</option>
                <option value="B2">Batch B2</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Hrs/Wk</label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.weeklyHours}
                onChange={(e) => setForm({ ...form, weeklyHours: Number(e.target.value) })}
                className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button type="submit" className="py-2 rounded-lg bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold">
              Assign
            </button>
          </div>
        </form>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="p-3">Cohort</th>
                <th className="p-3">Subject</th>
                <th className="p-3">Faculty</th>
                <th className="p-3">Type & Batch</th>
                <th className="p-3">Hours/Wk</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-campus-800">Sem {a.semester} • Sec {a.section}</td>
                  <td className="p-3 font-semibold text-slate-900">
                    {a.subjectName} {a.subjectCode ? `(${a.subjectCode})` : ''}
                  </td>
                  <td className="p-3 text-slate-700">{a.teacherName}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        a.classType?.toLowerCase() === 'lab'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-blue-50 text-campus-800'
                      }`}
                    >
                      {a.classType} {a.batch && a.batch !== 'ALL' ? `• Batch ${a.batch}` : ''}
                    </span>
                  </td>
                  <td className="p-3 font-bold">{a.weeklyHours} hrs</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => deleteDocument(COLLECTIONS.CLASS_ASSIGNMENTS, a.id).then(load)}
                      className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}

const ALL_WEEK_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function TimetableGeneratorPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';

  const [departments, setDepartments] = useState<Department[]>([]);
  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [labs, setLabs] = useState<Laboratory[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [selectedDept, setSelectedDept] = useState('');
  const [semester, setSemester] = useState(7);
  const [section, setSection] = useState('A');
  const [academicYear, setAcademicYear] = useState('2026-27');
  const [selectedDays, setSelectedDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
  ]);

  const [result, setResult] = useState<Chromosome | null>(null);
  const [previewTimetable, setPreviewTimetable] = useState<Timetable | null>(null);
  const [batchFilter, setBatchFilter] = useState<'ALL' | 'B1' | 'B2'>('ALL');
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishConfig, setPublishConfig] = useState({
    classTeacherName: 'Dr. Pushpa Mohan',
    effectiveStartDate: '2026-08-01',
    effectiveEndDate: '2026-12-31',
    coordinatorName: 'Dr. Sivarajan',
    hodName: 'Dr. Vilasini M',
    principalName: 'Dr. Pushpa Mohan',
  });
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    Promise.all([
      fetchCollection<Department>(COLLECTIONS.DEPARTMENTS, collegeId),
      fetchCollection<ClassAssignment>(COLLECTIONS.CLASS_ASSIGNMENTS, collegeId),
      fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId),
      fetchCollection<Classroom>(COLLECTIONS.CLASSROOMS, collegeId),
      fetchCollection<Laboratory>(COLLECTIONS.LABORATORIES, collegeId),
      fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId),
    ]).then(([deps, ca, fac, cr, lb, sub]) => {
      setDepartments(deps);
      if (deps.length > 0) setSelectedDept(deps[0].id);
      setAssignments(ca);
      setFaculty(fac);
      setClassrooms(cr);
      setLabs(lb);
      setSubjects(sub);
    });
  }, [collegeId]);

  const cohortAssignments = assignments.filter(
    (a) => a.semester === semester && normalizeSection(a.section) === normalizeSection(section)
  );

  const toggleDay = (day: string) => {
    setSelectedDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : ALL_WEEK_DAYS.filter((d) => d === day || prev.includes(d))
    );
  };

  const handleGenerate = () => {
    if (selectedDays.length === 0) {
      setStatusMsg('Please select at least one working day before generating a timetable.');
      return;
    }
    if (cohortAssignments.length === 0) {
      setStatusMsg(`No Class Assignments found for Semester ${semester} Section ${section}. Please map subjects first.`);
      return;
    }
    setGenerating(true);
    setStatusMsg('');

    setTimeout(() => {
      const days = ALL_WEEK_DAYS.filter((d) => selectedDays.includes(d));

      const ga = new GeneticAlgorithm(50, 100, 0.05);
      const best = ga.run(cohortAssignments, faculty, classrooms, labs, subjects, days, []);

      const slots: TimetableSlot[] = best.genes.map((g, idx) => ({
        id: g.geneId || `SLOT_${idx + 1}`,
        slotId: g.geneId || `SLOT_${idx + 1}`,
        collegeId,
        sectionId: section,
        sectionName: section,
        day: g.timeSlot.dayOfWeek,
        dayOfWeek: g.timeSlot.dayOfWeek,
        periodIndex: g.timeSlot.periodNumber,
        startTime: g.timeSlot.startTime,
        endTime: g.timeSlot.endTime,
        subjectId: g.classSession.subjectId,
        subjectCode: g.classSession.subjectCode,
        subjectName: g.classSession.subjectName,
        facultyId: g.classSession.facultyId,
        teacherUid: g.classSession.teacherUid,
        facultyName: g.classSession.teacherName,
        teacherName: g.classSession.teacherName,
        classroomId: g.classroom.id,
        roomId: g.classroom.id,
        roomNumber: g.classroom.roomNumber,
        roomName: g.classroom.roomNumber,
        classType: g.classSession.classType,
        isLab: !!g.classSession.isLab,
        batch: g.classSession.batch || 'ALL',
        duration: g.classSession.duration || (g.classSession.isLab ? 2 : 1),
        published: false,
      }));

      const deptObj = departments.find((d) => d.id === selectedDept);
      const tt: Timetable = {
        id: `TT_PREVIEW_${Date.now()}`,
        collegeId,
        departmentId: selectedDept || 'DEP_1791378689578',
        departmentName: deptObj?.name || 'Computer Science & Engineering',
        collegeName: formatCollegeName(currentUser?.collegeName),
        collegeAddress: currentUser?.collegeAddress || 'Nagawara, Bengaluru, Karnataka 560045',
        semester,
        section,
        academicYear,
        status: 'DRAFT',
        fitnessScore: best.fitnessScore,
        hardConflictsCount: best.hardViolations,
        rationale: generateXaiRationale(best),
        slots,
        ...publishConfig,
      };

      setResult(best);
      setPreviewTimetable(tt);
      if (best.unschedulableConflicts && best.unschedulableConflicts.length > 0) {
        setStatusMsg(
          `Scheduling Conflict Detected (${best.unschedulableConflicts.length}): ${best.unschedulableConflicts.join(' | ')}`
        );
      } else if (best.hardViolations > 0) {
        setStatusMsg(
          `Generated with ${best.hardViolations} hard constraint violation(s). Review XAI Audit before publishing.`
        );
      } else {
        setStatusMsg('Timetable generated with 0 hard conflicts and atomic continuous 2-hour lab blocks!');
      }
      setGenerating(false);
    }, 50);
  };

  const handlePublish = async () => {
    if (!previewTimetable || !result) return;
    if (result.unschedulableConflicts && result.unschedulableConflicts.length > 0) {
      setStatusMsg('Cannot publish: resolve the continuous 2-hour lab conflict(s) shown above first.');
      return;
    }
    setPublishing(true);
    try {
      const timetableId = `TT_${collegeId}_SEM${semester}_${section}_${Date.now()}`;
      const publishedSlots = previewTimetable.slots.map((s) => ({ ...s, timetableId, published: true }));
      const finalTt: Timetable = {
        ...previewTimetable,
        id: timetableId,
        timetableId,
        status: 'PUBLISHED',
        publishedBy: currentUser?.name || currentUser?.email || 'Admin',
        publishedAt: Date.now(),
        createdAt: Date.now(),
        slots: publishedSlots,
        ...publishConfig,
      };

      await saveDocument(COLLECTIONS.TIMETABLES, timetableId, finalTt);

      // Save canonical ClassSession records matching Android TimetableGeneratorActivity.java
      const sessionDocs = result.genes.map((g, idx) => {
        const sId = `SESS_${g.geneId || `${timetableId}_${idx}`}`;
        const cs: ClassSession = {
          sessionId: sId,
          classAssignmentId: g.classSession.classAssignmentId,
          collegeId,
          departmentId: selectedDept || 'DEP_1791378689578',
          subjectId: g.classSession.subjectId,
          subjectCode: g.classSession.subjectCode,
          subjectName: g.classSession.subjectName,
          facultyId: g.classSession.facultyId,
          teacherUid: g.classSession.teacherUid,
          facultyName: g.classSession.teacherName,
          teacherName: g.classSession.teacherName,
          dayOfWeek: g.timeSlot.dayOfWeek,
          startTime: g.timeSlot.startTime,
          endTime: g.timeSlot.endTime,
          semester,
          section,
          sectionId: section,
          sectionName: section,
          classroomId: g.classroom.id,
          roomNumber: g.classroom.roomNumber,
          classType: g.classSession.classType,
          isLab: !!g.classSession.isLab,
          batch: g.classSession.batch || 'ALL',
          duration: g.classSession.duration || 1,
          status: 'SCHEDULED',
        };
        return { id: sId, data: cs };
      });
      await batchSaveDocuments(COLLECTIONS.CLASS_SESSIONS, sessionDocs);

      setPreviewTimetable(finalTt);
      setStatusMsg(`Published Timetable ${timetableId} & synced ${sessionDocs.length} live Class Sessions to Firestore (visible on Android & Web)!`);
    } catch (err: any) {
      setStatusMsg(`Publish failed: ${err?.message}`);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <DashboardLayout
      title="AI Genetic Timetable Generator"
      subtitle="16 Hard Constraints • 2-Hour Continuous Labs • B1/B2 Rotation • Full-Day Friday"
    >
      <div className="space-y-6">
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
            {statusMsg}
          </div>
        )}

        {/* Configuration Bar */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Department</label>
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {departments.length === 0 && <option value="DEP_1791378689578">CSE</option>}
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name || d.departmentName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Semester</label>
              <select
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={s}>{formatSemesterOrdinal(s)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Section</label>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {['A', 'B', 'C', 'D'].map((sec) => (
                  <option key={sec} value={sec}>Section {sec}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Academic Year</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="py-2.5 px-4 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Sparkles size={15} />
              {generating ? 'Evolving...' : `Generate (${cohortAssignments.length} maps)`}
            </button>
          </div>

          {/* All Working Days Selection */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Select Working Days ({selectedDays.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDays(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  Mon–Fri (5 Days)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDays([...ALL_WEEK_DAYS])}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-campus-50 hover:bg-campus-100 text-campus-800 border border-campus-200"
                >
                  All Days (Mon–Sat)
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {ALL_WEEK_DAYS.map((day) => {
                  const checked = selectedDays.includes(day);
                  return (
                    <label
                      key={day}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        checked
                          ? 'bg-campus-700 text-white border-campus-700 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDay(day)}
                        className="accent-white"
                      />
                      <span>{day}</span>
                      {day === 'Saturday' && (
                        <span className={`text-[10px] ${checked ? 'text-blue-100' : 'text-slate-400'}`}>
                          (Half-Day)
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Results & XAI Audit */}
        {result && previewTimetable && (
          <div className="space-y-5">
            {/* Fitness Summary */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Genetic Fitness Score</p>
                <p className="text-2xl font-extrabold text-emerald-700">{result.fitnessScore.toFixed(1)}%</p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Hard Constraint Violations</p>
                <p className={`text-2xl font-extrabold ${result.hardViolations === 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                  {result.hardViolations}
                </p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Scheduled Slots</p>
                <p className="text-2xl font-extrabold text-campus-800">{previewTimetable.slots.length}</p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Soft Penalty</p>
                <p className="text-2xl font-extrabold text-slate-800">{result.softPenalty}</p>
              </div>
            </div>

            {/* Batch Filter & Export Toolbar */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Batch Filter:</span>
                {(['ALL', 'B1', 'B2'] as const).map((b) => (
                  <button
                    key={b}
                    onClick={() => setBatchFilter(b)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      batchFilter === b ? 'bg-campus-700 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {b === 'ALL' ? 'Full Section' : `Batch ${b}`}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => exportTimetablePdf(previewTimetable, batchFilter)}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <FileText size={14} /> Download PDF ({batchFilter})
                </button>
                <button
                  onClick={() => exportTimetableXlsx(previewTimetable, batchFilter)}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <FileSpreadsheet size={14} /> Download Excel (.xlsx)
                </button>
                <button
                  onClick={() => window.print()}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer size={14} /> Print
                </button>
              </div>
            </div>

            {/* Weekly Timetable Grid */}
            <TimetableGrid
              slots={previewTimetable.slots}
              batchFilter={batchFilter}
              visibleDays={ALL_WEEK_DAYS.filter((d) => selectedDays.includes(d))}
            />

            {/* Publish Card */}
            <div className="bg-white p-5 rounded-2xl border border-campus-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Publish Timetable & Official Metadata</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <input
                  type="text"
                  placeholder="Class Teacher"
                  value={publishConfig.classTeacherName}
                  onChange={(e) => setPublishConfig({ ...publishConfig, classTeacherName: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  value={publishConfig.effectiveStartDate}
                  onChange={(e) => setPublishConfig({ ...publishConfig, effectiveStartDate: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  value={publishConfig.effectiveEndDate}
                  onChange={(e) => setPublishConfig({ ...publishConfig, effectiveEndDate: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Coordinator"
                  value={publishConfig.coordinatorName}
                  onChange={(e) => setPublishConfig({ ...publishConfig, coordinatorName: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="HOD Name"
                  value={publishConfig.hodName}
                  onChange={(e) => setPublishConfig({ ...publishConfig, hodName: e.target.value })}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  onClick={handlePublish}
                  disabled={publishing}
                  className="px-4 py-2 rounded-xl bg-campus-800 hover:bg-campus-900 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Save size={14} /> {publishing ? 'Publishing...' : 'Publish to Firestore'}
                </button>
              </div>
            </div>

            {/* 16 Constraint XAI Audit */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Explainable AI (XAI) — 16 Hard Constraint Audit</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {result.constraintReports.map((rep) => (
                  <div
                    key={rep.constraintNumber}
                    className={`p-3 rounded-xl border text-xs ${
                      rep.passed ? 'bg-emerald-50/50 border-emerald-200' : 'bg-red-50 border-red-200'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center gap-1.5">
                        {rep.passed ? (
                          <CheckCircle2 size={14} className="text-emerald-600" />
                        ) : (
                          <ShieldAlert size={14} className="text-red-600" />
                        )}
                        {rep.constraintName}
                      </span>
                      <span className={rep.passed ? 'text-emerald-700' : 'text-red-700'}>
                        {rep.passed ? 'PASS' : `${rep.violationCount} Violations`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{rep.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export function TimetableManagementPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [selected, setSelected] = useState<Timetable | null>(null);
  const [batchFilter, setBatchFilter] = useState<'ALL' | 'B1' | 'B2'>('ALL');

  const load = () => {
    fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId).then((list) => {
      const sorted = list.sort((a, b) => Number(b.publishedAt || 0) - Number(a.publishedAt || 0));
      setTimetables(sorted);
      if (sorted.length > 0 && !selected) setSelected(sorted[0]);
    });
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  return (
    <DashboardLayout title="Published Timetables" subtitle="Inspect, filter by B1/B2 batch, and download official PDF or Excel files">
      <div className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {timetables.map((tt) => (
            <div
              key={tt.id}
              onClick={() => setSelected(tt)}
              className={`p-4 rounded-xl border cursor-pointer transition-all ${
                selected?.id === tt.id
                  ? 'bg-campus-50 border-campus-700 shadow-sm'
                  : 'bg-white border-slate-200 hover:border-campus-400'
              }`}
            >
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-bold text-sm text-slate-900">
                    Sem {tt.semester} • Section {tt.section}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {tt.departmentName || 'CSE'} • AY {tt.academicYear || '2026-27'}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                  {tt.fitnessScore?.toFixed(0) || 100}% Fit
                </span>
              </div>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100 text-[11px]">
                <span className="text-slate-500">{tt.slots?.length || 0} slots</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm('Delete this timetable document?')) {
                      deleteDocument(COLLECTIONS.TIMETABLES, tt.id).then(() => {
                        setSelected(null);
                        load();
                      });
                    }
                  }}
                  className="text-red-500 hover:underline flex items-center gap-1"
                >
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        {selected && (
          <div className="space-y-3">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700">Batch View:</span>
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
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => exportTimetablePdf(selected, batchFilter)}
                  className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Download size={14} /> Official PDF ({batchFilter})
                </button>
                <button
                  onClick={() => exportTimetableXlsx(selected, batchFilter)}
                  className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <FileSpreadsheet size={14} /> Excel (.xlsx)
                </button>
              </div>
            </div>
            <TimetableGrid slots={selected.slots || []} batchFilter={batchFilter} />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export function BulkImportPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const defaultDeptId = currentUser?.departmentId || 'DEP_1791378689578';

  const [mode, setMode] = useState<'FACULTY' | 'STUDENTS' | 'CLASSROOMS'>('FACULTY');
  const [previewRows, setPreviewRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [fileName, setFileName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [importing, setImporting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setStatusMsg('');
    if (mode === 'FACULTY') {
      const res = await parseFacultyImportFile(file, collegeId, defaultDeptId);
      setPreviewRows(res.records);
      setSkipped(res.skipped);
    } else if (mode === 'STUDENTS') {
      const res = await parseStudentImportFile(file, collegeId, defaultDeptId);
      setPreviewRows(res.records);
      setSkipped(res.skipped);
    } else {
      const res = await parseClassroomImportFile(file, collegeId);
      setPreviewRows(res.records);
      setSkipped(res.skipped);
    }
  };

  const handleCommit = async () => {
    if (previewRows.length === 0) return;
    setImporting(true);
    try {
      const colName =
        mode === 'FACULTY'
          ? COLLECTIONS.FACULTY
          : mode === 'STUDENTS'
          ? COLLECTIONS.STUDENTS
          : COLLECTIONS.CLASSROOMS;
      await batchSaveDocuments(
        colName,
        previewRows.map((r) => ({ id: r.id, data: r }))
      );
      setStatusMsg(`Successfully imported ${previewRows.length} ${mode.toLowerCase()} record(s) into Cloud Firestore!`);
      setPreviewRows([]);
    } catch (err: any) {
      setStatusMsg(`Import failed: ${err?.message}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <DashboardLayout title="Bulk Excel / CSV Import" subtitle="Import Faculty Master, Student Sections, or Classrooms & Labs with live preview">
      <div className="space-y-5">
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
            {statusMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'FACULTY', label: 'Faculty Master (.xlsx / .csv)' },
            { id: 'STUDENTS', label: 'Student Bulk Import (.xlsx / .csv)' },
            { id: 'CLASSROOMS', label: 'Classrooms & Labs (.xlsx / .csv)' },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setMode(m.id as any);
                setPreviewRows([]);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold ${
                mode === m.id ? 'bg-campus-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="bg-white p-6 rounded-2xl border border-dashed border-campus-300 text-center space-y-3">
          <Upload size={28} className="mx-auto text-campus-700" />
          <div>
            <p className="text-sm font-bold text-slate-900">Select {mode} Excel (.xlsx) or CSV File</p>
            <p className="text-xs text-slate-500 mt-1">
              {mode === 'FACULTY'
                ? 'Reads "Faculty Master" sheet: Faculty Name, Designation, Department, Email, Phone, Qualification, Experience, Specialization'
                : mode === 'STUDENTS'
                ? 'Columns: USN, Name, Department, Phone Number, Email ID, Semester, Year, Section'
                : 'Columns: Room Number, Building Block, Capacity, Type (Classroom/Lab), Has Projector'}
            </p>
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="text-xs file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-campus-700 file:text-white hover:file:bg-campus-800"
          />
        </div>

        {previewRows.length > 0 && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Dry-Run Preview ({fileName}) — {previewRows.length} valid rows ({skipped} skipped)
                </h3>
              </div>
              <button
                onClick={handleCommit}
                disabled={importing}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                {importing ? 'Importing to Firestore...' : `Commit ${previewRows.length} Records to Firestore`}
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 sticky top-0 text-[10px] uppercase text-slate-600">
                  <tr>
                    <th className="p-2.5">ID / USN / Room</th>
                    <th className="p-2.5">Name / Block</th>
                    <th className="p-2.5">Email / Details</th>
                    <th className="p-2.5">Extra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.slice(0, 50).map((r, i) => (
                    <tr key={i}>
                      <td className="p-2.5 font-mono font-bold">{r.usn || r.roomNumber || r.id}</td>
                      <td className="p-2.5">{r.name || r.buildingBlock}</td>
                      <td className="p-2.5 text-slate-600">{r.email || `Cap: ${r.capacity}`}</td>
                      <td className="p-2.5">{r.designation || (r.semester ? `Sem ${r.semester} Sec ${r.section}` : r.hasLabEquipment ? 'Lab' : 'Classroom')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
