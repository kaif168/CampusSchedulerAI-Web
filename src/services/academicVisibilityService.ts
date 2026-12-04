import {
  Assignment,
  ClassAssignment,
  ClassSession,
  Faculty,
  Quiz,
  Student,
  Subject,
  Timetable,
  User,
} from '../types/models';
import { extractSemesterNumber, normalizeSection } from '../utils/timeUtils';

export interface TeacherAllocationEntry {
  key: string;
  collegeId: string;
  departmentId: string;
  departmentName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  semester: number;
  section: string;
  batch: string;
  academicYear: string;
  classType: string;
  isLab: boolean;
  facultyId: string;
  teacherUid: string;
  teacherName: string;
  roomNumber: string;
  weeklyHours: number;
  slotsCount: number;
}

/**
 * Resolves authoritative IDs linked to the currently authenticated teacher
 * via Firebase UID and Faculty email/uid lookup (never relying purely on displayed name).
 */
export function resolveTeacherAllowedIds(
  user: User | null | undefined,
  facultyList: Faculty[]
): Set<string> {
  const ids = new Set<string>();
  if (!user) return ids;
  if (user.uid) ids.add(user.uid.trim());
  if (user.facultyId) ids.add(user.facultyId.trim());

  const userEmail = (user.email || '').trim().toLowerCase();
  for (const f of facultyList || []) {
    if (f.uid && user.uid && f.uid.trim() === user.uid.trim()) {
      if (f.id) ids.add(f.id.trim());
      continue;
    }
    if (userEmail && f.email && f.email.trim().toLowerCase() === userEmail) {
      if (f.id) ids.add(f.id.trim());
      if (f.uid) ids.add(f.uid.trim());
    }
  }
  return ids;
}

/**
 * Strict UID-based check for whether a session or assignment belongs to the logged-in teacher.
 */
export function isRecordAssignedToTeacher(
  rec: { teacherUid?: string; facultyId?: string; facultyName?: string; teacherName?: string },
  user: User | null | undefined,
  allowedIds: Set<string>
): boolean {
  if (!rec || !user) return false;
  const fId = (rec.facultyId || '').trim();
  const tUid = (rec.teacherUid || '').trim();
  if (tUid && allowedIds.has(tUid)) return true;
  if (fId && allowedIds.has(fId)) return true;

  // Legacy fallback ONLY when record carries no UID/facultyId at all
  if (!tUid && !fId && user.name) {
    const clean = (s: string) => s.replace(/dr\.|prof\./gi, '').trim().toLowerCase();
    const recName = clean(rec.facultyName || rec.teacherName || '');
    const uName = clean(user.name);
    if (recName && uName && recName === uName) return true;
  }
  return false;
}

/**
 * Computes ONLY the logged-in teacher's allocated subjects & section mappings
 * combining official ClassAssignments + ClassSessions + Subject Master metadata.
 */
export function getTeacherAllocatedSubjects(
  user: User | null | undefined,
  classAssignments: ClassAssignment[],
  sessions: ClassSession[],
  timetables: Timetable[],
  subjects: Subject[],
  facultyList: Faculty[]
): TeacherAllocationEntry[] {
  if (!user) return [];
  const allowedIds = resolveTeacherAllowedIds(user, facultyList);
  const subjectById = new Map<string, Subject>();
  const subjectByName = new Map<string, Subject>();
  for (const sub of subjects || []) {
    if (sub.id) subjectById.set(sub.id, sub);
    const nm = (sub.name || sub.subjectName || '').trim().toLowerCase();
    if (nm) subjectByName.set(nm, sub);
  }

  const map = new Map<string, TeacherAllocationEntry>();

  const upsert = (entry: Omit<TeacherAllocationEntry, 'key' | 'slotsCount'>, addSlot: number) => {
    const sem = Number(entry.semester) || 0;
    const sec = normalizeSection(entry.section) || 'A';
    const batch = (entry.batch || 'ALL').trim().toUpperCase();
    const key = `${(entry.subjectId || entry.subjectName).toLowerCase()}_${sem}_${sec}_${batch}`;
    const existing = map.get(key);
    if (existing) {
      existing.slotsCount += addSlot;
      if (!existing.subjectCode && entry.subjectCode) existing.subjectCode = entry.subjectCode;
      if (!existing.departmentName && entry.departmentName) existing.departmentName = entry.departmentName;
      if (!existing.academicYear && entry.academicYear) existing.academicYear = entry.academicYear;
      if (!existing.roomNumber && entry.roomNumber) existing.roomNumber = entry.roomNumber;
      return;
    }
    map.set(key, {
      ...entry,
      semester: sem,
      section: sec,
      batch,
      key,
      slotsCount: addSlot,
    });
  };

  // 1. Authoritative ClassAssignments filtered strictly by authenticated UID/Faculty IDs
  for (const ca of classAssignments || []) {
    if (!isRecordAssignedToTeacher(ca, user, allowedIds)) continue;
    const subMeta =
      subjectById.get(ca.subjectId) ||
      subjectByName.get((ca.subjectName || '').trim().toLowerCase());
    upsert(
      {
        collegeId: ca.collegeId || user.collegeId,
        departmentId: ca.departmentId || subMeta?.departmentId || user.departmentId || '',
        departmentName: ca.departmentName || subMeta?.departmentName || user.departmentName || '',
        subjectId: ca.subjectId || subMeta?.id || '',
        subjectCode: ca.subjectCode || subMeta?.code || subMeta?.subjectCode || '',
        subjectName: ca.subjectName || subMeta?.name || subMeta?.subjectName || 'Subject',
        semester: Number(ca.semester) || subMeta?.semester || 0,
        section: ca.sectionName || ca.section || ca.sectionId || 'A',
        batch: ca.batch || 'ALL',
        academicYear: ca.academicYear || '2026-27',
        classType: ca.classType || (subMeta?.isLab ? 'Lab' : 'Theory'),
        isLab: String(ca.classType || '').toLowerCase().includes('lab') || !!subMeta?.isLab,
        facultyId: ca.facultyId || user.facultyId || user.uid,
        teacherUid: ca.teacherUid || user.uid,
        teacherName: ca.teacherName || user.name,
        roomNumber: ca.roomName || '',
        weeklyHours: Number(ca.weeklyHours) || subMeta?.weeklyHoursRequired || 0,
      },
      0
    );
  }

  // 2. ClassSessions filtered strictly by authenticated UID/Faculty IDs
  const filteredSessions = (sessions || []).filter((s) => isRecordAssignedToTeacher(s, user, allowedIds));
  for (const s of filteredSessions) {
    const subMeta =
      subjectById.get(s.subjectId) ||
      subjectByName.get((s.subjectName || '').trim().toLowerCase());
    upsert(
      {
        collegeId: s.collegeId || user.collegeId,
        departmentId: s.departmentId || subMeta?.departmentId || user.departmentId || '',
        departmentName: subMeta?.departmentName || user.departmentName || '',
        subjectId: s.subjectId || subMeta?.id || '',
        subjectCode: s.subjectCode || subMeta?.code || subMeta?.subjectCode || '',
        subjectName: s.subjectName || subMeta?.name || 'Subject',
        semester: Number(s.semester) || subMeta?.semester || 0,
        section: s.sectionName || s.section || s.sectionId || 'A',
        batch: s.batch || 'ALL',
        academicYear: '2026-27',
        classType: s.classType || (s.isLab ? 'Lab' : 'Theory'),
        isLab: !!s.isLab || String(s.classType || '').toLowerCase().includes('lab'),
        facultyId: s.facultyId || user.facultyId || user.uid,
        teacherUid: s.teacherUid || user.uid,
        teacherName: s.teacherName || s.facultyName || user.name,
        roomNumber: s.roomNumber || '',
        weeklyHours: subMeta?.weeklyHoursRequired || 0,
      },
      1
    );
  }

  // 3. Fallback scan inside published Timetable slots if ClassSessions weren't materialized
  if (filteredSessions.length === 0) {
    for (const tt of timetables || []) {
      for (const sl of tt.slots || []) {
        if (!isRecordAssignedToTeacher(sl, user, allowedIds)) continue;
        const subMeta =
          subjectById.get(sl.subjectId || '') ||
          subjectByName.get((sl.subjectName || '').trim().toLowerCase());
        upsert(
          {
            collegeId: tt.collegeId || user.collegeId,
            departmentId: tt.departmentId || subMeta?.departmentId || user.departmentId || '',
            departmentName: tt.departmentName || subMeta?.departmentName || user.departmentName || '',
            subjectId: sl.subjectId || subMeta?.id || '',
            subjectCode: sl.subjectCode || subMeta?.code || subMeta?.subjectCode || '',
            subjectName: sl.subjectName || subMeta?.name || 'Subject',
            semester: Number(tt.semester) || subMeta?.semester || 0,
            section: tt.section || sl.sectionName || 'A',
            batch: sl.batch || 'ALL',
            academicYear: tt.academicYear || '2026-27',
            classType: sl.classType || (sl.isLab ? 'Lab' : 'Theory'),
            isLab: !!sl.isLab || String(sl.classType || '').toLowerCase().includes('lab'),
            facultyId: sl.facultyId || user.facultyId || user.uid,
            teacherUid: sl.teacherUid || user.uid,
            teacherName: sl.teacherName || sl.facultyName || user.name,
            roomNumber: sl.roomNumber || sl.roomName || '',
            weeklyHours: subMeta?.weeklyHoursRequired || 0,
          },
          1
        );
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => a.semester - b.semester || a.subjectName.localeCompare(b.subjectName) || a.section.localeCompare(b.section)
  );
}

/**
 * Checks whether an Assignment or Quiz belongs to the logged-in teacher.
 */
export function isAssessmentOwnedByTeacher(
  item: Pick<Assignment, 'teacherUid' | 'facultyId' | 'subjectId' | 'subjectName'> |
    Pick<Quiz, 'teacherUid' | 'facultyId' | 'subjectId' | 'subjectName'>,
  user: User | null | undefined,
  allowedIds: Set<string>
): boolean {
  if (!user) return false;
  if (item.teacherUid && allowedIds.has(item.teacherUid.trim())) return true;
  if (item.facultyId && allowedIds.has(item.facultyId.trim())) return true;
  return false;
}

/**
 * Strict student eligibility filter for Quizzes & Assignments.
 * Validates College, Department, Semester, Section, Batch, and enrolled Subject.
 */
export function isStudentEligibleForAssessment(
  item: {
    collegeId?: string;
    departmentId?: string;
    semester?: number | string;
    semesterName?: string;
    semesterId?: string;
    section?: string;
    sectionId?: string;
    sectionName?: string;
    targetAudience?: string;
    targetValue?: string;
    batch?: string;
    subjectId?: string;
    subjectName?: string;
  },
  params: {
    studentCollegeId: string;
    studentDeptId?: string;
    studentSem: number;
    studentSec: string;
    studentBatch?: string;
    eligibleSubjectIds: Set<string>;
    eligibleSubjectNames: Set<string>;
  }
): boolean {
  // 1. College / Tenant isolation
  if (item.collegeId && params.studentCollegeId && item.collegeId !== params.studentCollegeId) {
    return false;
  }

  // 2. Department check (if item specifies department and student has department)
  if (item.departmentId && params.studentDeptId && item.departmentId.trim() !== params.studentDeptId.trim()) {
    return false;
  }

  // 3. Semester check (extract from semester | semesterName | semesterId)
  const rawSem = item.semester || item.semesterName || item.semesterId;
  if (rawSem !== undefined && rawSem !== null && String(rawSem).trim() !== '') {
    const itemSem = extractSemesterNumber(rawSem);
    if (itemSem > 0 && params.studentSem > 0 && itemSem !== params.studentSem) {
      return false;
    }
  }

  // 4. Section check (from section | sectionName | sectionId | targetValue when SECTION scoped)
  const rawSec =
    item.section ||
    item.sectionName ||
    item.sectionId ||
    (item.targetAudience === 'SECTION' ? item.targetValue : '');
  if (rawSec && String(rawSec).trim() !== '' && String(rawSec).trim().toUpperCase() !== 'ALL') {
    const normItemSec = normalizeSection(String(rawSec));
    const normStuSec = normalizeSection(params.studentSec);
    if (normItemSec && normStuSec && normItemSec !== normStuSec) {
      return false;
    }
  }

  // 5. TargetAudience check when non-ALL and targetValue indicates section/batch
  if (item.targetAudience && item.targetAudience !== 'ALL' && item.targetValue) {
    const normTarget = normalizeSection(item.targetValue);
    const normStuSec = normalizeSection(params.studentSec);
    if (item.targetAudience === 'SECTION' && normTarget && normStuSec && normTarget !== normStuSec) {
      return false;
    }
    if (item.targetAudience === 'SEMESTER') {
      const targetSem = extractSemesterNumber(item.targetValue);
      if (targetSem > 0 && params.studentSem > 0 && targetSem !== params.studentSem) return false;
    }
  }

  // 6. Batch check (if applicable)
  if (
    item.batch &&
    item.batch.trim().toUpperCase() !== 'ALL' &&
    params.studentBatch &&
    params.studentBatch.trim().toUpperCase() !== 'ALL'
  ) {
    if (item.batch.trim().toUpperCase() !== params.studentBatch.trim().toUpperCase()) {
      return false;
    }
  }

  // 7. Subject eligibility check if no explicit semester+section matched yet or to block wrong-subject legacy items
  const hasExplicitTarget = Boolean(rawSem && rawSec);
  if (!hasExplicitTarget && (params.eligibleSubjectIds.size > 0 || params.eligibleSubjectNames.size > 0)) {
    const sid = (item.subjectId || '').trim();
    const sname = (item.subjectName || '').trim().toLowerCase();
    const idOk = sid ? params.eligibleSubjectIds.has(sid) : false;
    const nameOk = sname ? params.eligibleSubjectNames.has(sname) : false;
    if (!idOk && !nameOk) return false;
  }

  return true;
}

/**
 * Resolves Student profile metadata cleanly from Students collection + User session.
 */
export function findMatchedStudentRecord(
  user: User | null | undefined,
  students: Student[]
): Student | null {
  if (!user || !students?.length) return null;
  const email = (user.email || '').trim().toLowerCase();
  const usn = (user.usn || '').trim().toUpperCase();
  return (
    students.find((s) => s.uid && user.uid && s.uid === user.uid) ||
    students.find((s) => email && (s.email || '').trim().toLowerCase() === email) ||
    students.find((s) => usn && (s.usn || '').trim().toUpperCase() === usn) ||
    null
  );
}
