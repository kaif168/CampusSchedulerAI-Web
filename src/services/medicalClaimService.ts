import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  getBlob,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { COLLECTIONS, db, storage } from '../config/firebase';
import {
  AttendanceRecord,
  Faculty,
  MedicalAttendanceClaim,
  MedicalClaimAttachment,
  MedicalClaimHistoryEntry,
  MedicalClaimStatus,
  Section,
  Timetable,
  User,
} from '../types/models';
import { fetchCollection } from './firestoreService';
import { normalizeRole } from './platformService';
import { extractSemesterNumber, normalizeSection } from '../utils/timeUtils';

export const LOW_ATTENDANCE_THRESHOLD = 75;
export const MAX_MEDICAL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MEDICAL_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
]);

export interface SubjectAttendanceSummary {
  subjectName: string;
  present: number;
  absent: number;
  total: number;
  percentage: number;
  isLow: boolean;
}

export interface StudentAttendanceStatusSummary {
  overallPct: number;
  totalClasses: number;
  attended: number;
  absent: number;
  hasAnyLowSubject: boolean;
  lowSubjects: SubjectAttendanceSummary[];
  subjects: SubjectAttendanceSummary[];
}

export interface AssignedClassTeacherResolution {
  mapped: boolean;
  classTeacherUid: string;
  classTeacherFacultyId?: string;
  classTeacherName: string;
  classTeacherEmail?: string;
  source: 'SECTION' | 'TIMETABLE' | 'NONE';
  reasonIfMissing?: string;
}

export function computeStudentAttendanceSummary(
  records: AttendanceRecord[],
  threshold = LOW_ATTENDANCE_THRESHOLD
): StudentAttendanceStatusSummary {
  const bySubject = new Map<string, { present: number; absent: number; total: number }>();
  for (const r of records) {
    const sub = (r.subjectName || 'Course').trim();
    const cur = bySubject.get(sub) || { present: 0, absent: 0, total: 0 };
    cur.total++;
    if (r.present || r.status === 'PRESENT') cur.present++;
    else cur.absent++;
    bySubject.set(sub, cur);
  }

  const subjects: SubjectAttendanceSummary[] = Array.from(bySubject.entries())
    .map(([subjectName, v]) => {
      const percentage = v.total > 0 ? Math.round((v.present * 100) / v.total) : 0;
      return {
        subjectName,
        present: v.present,
        absent: v.absent,
        total: v.total,
        percentage,
        isLow: v.total > 0 && percentage < threshold,
      };
    })
    .sort((a, b) => a.percentage - b.percentage || a.subjectName.localeCompare(b.subjectName));

  const attended = records.filter((r) => r.present || r.status === 'PRESENT').length;
  const absent = records.length - attended;
  const overallPct = records.length > 0 ? Math.round((attended * 100) / records.length) : 0;
  const lowSubjects = subjects.filter((s) => s.isLow);
  const hasAnyLowSubject = lowSubjects.length > 0 || (records.length > 0 && overallPct < threshold);

  return {
    overallPct,
    totalClasses: records.length,
    attended,
    absent,
    hasAnyLowSubject,
    lowSubjects,
    subjects,
  };
}

function cleanTeacherName(raw?: string): string {
  return (raw || '')
    .replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '')
    .trim()
    .toLowerCase();
}

export async function resolveAssignedClassTeacher(params: {
  collegeId: string;
  departmentId?: string;
  semester: number;
  section: string;
}): Promise<AssignedClassTeacherResolution> {
  const collegeId = (params.collegeId || '').trim();
  const targetDept = (params.departmentId || '').trim();
  const targetSem = Number(params.semester || 0);
  const targetSec = normalizeSection(params.section);

  if (!collegeId || targetSem <= 0 || !targetSec) {
    return {
      mapped: false,
      classTeacherUid: '',
      classTeacherName: '',
      source: 'NONE',
      reasonIfMissing: 'Student cohort information (college, semester, or section) is incomplete.',
    };
  }

  const [sections, timetables, faculty, users] = await Promise.all([
    fetchCollection<Section>(COLLECTIONS.SECTIONS, collegeId).catch(() => [] as Section[]),
    fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId).catch(() => [] as Timetable[]),
    fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId).catch(() => [] as Faculty[]),
    getDocs(query(collection(db, COLLECTIONS.USERS), where('collegeId', '==', collegeId)))
      .then((s) => s.docs.map((d) => ({ uid: d.id, ...(d.data() as any) } as User)))
      .catch(() => [] as User[]),
  ]);

  const matchFacultyUser = (
    rawUidOrId?: string,
    rawName?: string
  ): { uid: string; facultyId?: string; name: string; email?: string } | null => {
    const idVal = (rawUidOrId || '').trim();
    const nameClean = cleanTeacherName(rawName);

    const userTeachers = users.filter((u) => {
      const r = normalizeRole(u.role);
      return r === 'TEACHER' && u.active !== false && u.deleted !== true;
    });

    // 1. Direct Auth UID match in users
    if (idVal) {
      const uDirect = userTeachers.find((u) => u.uid === idVal || (u as any).id === idVal || u.facultyId === idVal);
      const facDirect = faculty.find((f) => f.id === idVal || f.uid === idVal);
      if (uDirect) {
        return {
          uid: uDirect.uid,
          facultyId: facDirect?.id || uDirect.facultyId,
          name: uDirect.name || rawName || 'Assigned Class Teacher',
          email: uDirect.email,
        };
      }
      if (facDirect) {
        const facEmail = (facDirect.email || '').trim().toLowerCase();
        const linkedUser = userTeachers.find(
          (u) =>
            (facDirect.uid && u.uid === facDirect.uid) ||
            (facEmail && (u.email || '').trim().toLowerCase() === facEmail)
        );
        if (linkedUser) {
          return {
            uid: linkedUser.uid,
            facultyId: facDirect.id,
            name: linkedUser.name || facDirect.name || rawName || 'Assigned Class Teacher',
            email: linkedUser.email || facDirect.email,
          };
        }
        if (facDirect.uid) {
          return {
            uid: facDirect.uid,
            facultyId: facDirect.id,
            name: facDirect.name || rawName || 'Assigned Class Teacher',
            email: facDirect.email,
          };
        }
      }
    }

    // 2. Exact name match ONLY when classTeacherName was stored (never generic fallback!)
    if (nameClean) {
      const facByName = faculty.find((f) => cleanTeacherName(f.name) === nameClean);
      const facEmail = (facByName?.email || '').trim().toLowerCase();
      const userByName = userTeachers.find(
        (u) =>
          (facByName?.uid && u.uid === facByName.uid) ||
          (facEmail && (u.email || '').trim().toLowerCase() === facEmail) ||
          cleanTeacherName(u.name) === nameClean
      );
      if (userByName) {
        return {
          uid: userByName.uid,
          facultyId: facByName?.id || userByName.facultyId,
          name: userByName.name || facByName?.name || rawName || 'Assigned Class Teacher',
          email: userByName.email || facByName?.email,
        };
      }
    }

    return null;
  };

  // Priority 1: Explicit mapping on Section matching department (or unassigned dept), semester, section
  const matchingSections = sections.filter((sec) => {
    const sSem = extractSemesterNumber(sec.semester || sec.semesterNumber || sec.semesterId);
    const sSec = normalizeSection(sec.sectionName);
    const deptOk = !targetDept || !sec.departmentId || sec.departmentId === targetDept;
    return sSem === targetSem && sSec === targetSec && deptOk;
  });

  for (const sec of matchingSections) {
    if (sec.classTeacherUid || sec.classTeacherId || sec.classTeacherName) {
      const resolved = matchFacultyUser(sec.classTeacherUid || sec.classTeacherId, sec.classTeacherName);
      if (resolved?.uid) {
        return {
          mapped: true,
          classTeacherUid: resolved.uid,
          classTeacherFacultyId: resolved.facultyId,
          classTeacherName: resolved.name,
          classTeacherEmail: resolved.email,
          source: 'SECTION',
        };
      }
    }
  }

  // Priority 2: Published Timetable mapping for college + department + semester + section
  const matchingTimetables = timetables
    .filter((tt) => {
      const tSem = extractSemesterNumber(tt.semester);
      const tSec = normalizeSection(tt.section);
      const deptOk = !targetDept || !tt.departmentId || tt.departmentId === targetDept;
      return tSem === targetSem && tSec === targetSec && deptOk;
    })
    .sort((a, b) => Number(b.publishedAt || b.createdAt || 0) - Number(a.publishedAt || a.createdAt || 0));

  for (const tt of matchingTimetables) {
    if (tt.classTeacherId || tt.classTeacherName) {
      const resolved = matchFacultyUser(tt.classTeacherId, tt.classTeacherName);
      if (resolved?.uid) {
        return {
          mapped: true,
          classTeacherUid: resolved.uid,
          classTeacherFacultyId: resolved.facultyId,
          classTeacherName: resolved.name,
          classTeacherEmail: resolved.email,
          source: 'TIMETABLE',
        };
      }
    }
  }

  return {
    mapped: false,
    classTeacherUid: '',
    classTeacherName: '',
    source: 'NONE',
    reasonIfMissing: `No active class teacher with a linked Firebase account is assigned for Semester ${targetSem} Section ${targetSec}. Your College Administrator has been notified to configure the Class Teacher mapping.`,
  };
}

export async function notifyAdminMissingClassTeacher(params: {
  collegeId: string;
  studentName: string;
  usn?: string;
  departmentId?: string;
  semester: number;
  section: string;
}): Promise<void> {
  const now = Date.now();
  const dayStamp = new Date(now).toISOString().slice(0, 10);
  const safeSec = normalizeSection(params.section) || 'A';
  const notifId = `NOTIF_CT_MISS_${params.collegeId}_S${params.semester}_${safeSec}_${dayStamp}`.slice(0, 120);

  await setDoc(
    doc(db, COLLECTIONS.NOTIFICATIONS, notifId),
    {
      id: notifId,
      collegeId: params.collegeId,
      targetCollegeIds: [params.collegeId],
      departmentId: params.departmentId || '',
      title: `Class Teacher Mapping Missing (Sem ${params.semester} Sec ${safeSec})`,
      message: `${params.studentName}${
        params.usn ? ` (${params.usn})` : ''
      } attempted to submit a Medical Attendance Claim for Semester ${params.semester} Section ${safeSec}, but no Class Teacher is assigned with an active UID. Open Departments, Semesters & Sections to map the Class Teacher.`,
      type: 'IMPORTANT',
      category: 'IMPORTANT',
      recipientRole: 'COLLEGE_ADMIN',
      targetRoles: ['COLLEGE_ADMIN'],
      targetType: 'CLASS_TEACHER_MAPPING',
      targetRoute: '/admin/structure',
      senderRole: 'STUDENT',
      senderName: params.studentName,
      timestamp: String(now),
      createdAt: now,
    },
    { merge: true }
  );
}

export interface MedicalClaimValidationInput {
  reason: string;
  hospitalized: boolean;
  hospitalName: string;
  admissionDate: string;
  dischargeDate: string;
  absenceStartDate: string;
  absenceEndDate: string;
  returnDate: string;
  files: File[];
  existingAttachments?: MedicalClaimAttachment[];
}

export function validateMedicalClaimInput(input: MedicalClaimValidationInput): string | null {
  if (!input.reason.trim()) {
    return 'Please enter the reason for absence / illness description.';
  }
  if (!input.absenceStartDate || !input.absenceEndDate) {
    return 'College absence start date and end date are required.';
  }
  if (input.absenceEndDate < input.absenceStartDate) {
    return 'College absence end date cannot be earlier than the absence start date.';
  }
  if (!input.returnDate) {
    return 'Please provide the date you returned or expect to return to college.';
  }
  if (input.returnDate < input.absenceEndDate) {
    return 'College return date cannot be earlier than the absence end date.';
  }
  if (input.hospitalized) {
    if (!input.hospitalName.trim()) {
      return 'Hospital or clinic name is required when hospitalized is selected.';
    }
    if (!input.admissionDate || !input.dischargeDate) {
      return 'Hospital admission date and discharge date are required for hospitalized cases.';
    }
    if (input.dischargeDate < input.admissionDate) {
      return 'Hospital discharge date cannot be earlier than admission date.';
    }
  }
  const totalCount = input.files.length + (input.existingAttachments?.length || 0);
  if (totalCount === 0) {
    return 'Please attach at least one medical report (JPG, PNG, or PDF).';
  }
  if (totalCount > 5) {
    return 'You can attach up to 5 medical report files per claim.';
  }
  for (const f of input.files) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    const mimeOk =
      ALLOWED_MEDICAL_MIME_TYPES.has((f.type || '').toLowerCase()) ||
      ['jpg', 'jpeg', 'png', 'pdf'].includes(ext);
    if (!mimeOk) {
      return `Unsupported file type "${f.name}". Only JPG, PNG, and PDF files are allowed.`;
    }
    if (f.size > MAX_MEDICAL_FILE_BYTES) {
      return `File "${f.name}" exceeds the 5 MB per-file limit.`;
    }
  }
  return null;
}

export async function uploadMedicalAttachmentsAndSubmit(params: {
  student: User;
  collegeId: string;
  collegeName: string;
  departmentId: string;
  departmentName: string;
  semester: number;
  section: string;
  usn: string;
  overallAttendancePct: number;
  classTeacher: AssignedClassTeacherResolution;
  affectedSubjects: string[];
  reason: string;
  hospitalized: boolean;
  hospitalName?: string;
  admissionDate?: string;
  dischargeDate?: string;
  absenceStartDate: string;
  absenceEndDate: string;
  returnDate: string;
  additionalExplanation?: string;
  files: File[];
}): Promise<MedicalAttendanceClaim> {
  if (!params.classTeacher.mapped || !params.classTeacher.classTeacherUid) {
    throw new Error(
      params.classTeacher.reasonIfMissing ||
        'Assigned Class Teacher mapping is missing. Cannot submit claim.'
    );
  }

  const now = Date.now();
  const claimId = `MED_${now}_${params.student.uid.slice(0, 6)}`;
  const uploaded: MedicalClaimAttachment[] = [];

  for (const file of params.files) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `medical_claims/${params.collegeId}/${params.student.uid}/${claimId}/${now}_${safeName}`;
    const storageRef = ref(storage, storagePath);
    let snap;
    try {
      snap = await uploadBytes(storageRef, file, {
        contentType: file.type || (safeName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      });
    } catch (uploadErr: any) {
      const code = String(uploadErr?.code || '');
      const rawMsg = String(uploadErr?.message || uploadErr || '');
      if (
        code.includes('storage/unknown') ||
        code.includes('storage/bucket-not-found') ||
        rawMsg.toLowerCase().includes('not been set up') ||
        rawMsg.toLowerCase().includes('404')
      ) {
        throw new Error(
          'Firebase Storage is not initialized or reachable for medical report uploads yet. Please ask your Platform Owner to enable Firebase Storage for campusschedulerai-pro and deploy storage.rules.'
        );
      }
      throw new Error(rawMsg || `Failed to upload attachment "${file.name}".`);
    }
    const downloadUrl = await getDownloadURL(snap.ref).catch(() => '');
    uploaded.push({
      fileName: file.name,
      mimeType: file.type || (safeName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      sizeBytes: file.size,
      storagePath,
      downloadUrl,
    });
  }

  const historyEntry: MedicalClaimHistoryEntry = {
    action: 'SUBMITTED',
    actorUid: params.student.uid,
    actorName: params.student.name || 'Student',
    actorRole: 'STUDENT',
    status: 'SUBMITTED',
    remarks: 'Medical attendance claim submitted for Class Teacher verification.',
    timestamp: now,
  };

  const claim: MedicalAttendanceClaim = {
    id: claimId,
    collegeId: params.collegeId,
    collegeName: params.collegeName,
    studentUid: params.student.uid,
    studentName: params.student.name || 'Student',
    studentEmail: params.student.email || '',
    usn: params.usn || '',
    departmentId: params.departmentId || '',
    departmentName: params.departmentName || '',
    semester: params.semester,
    semesterLabel: `Semester ${params.semester}`,
    section: normalizeSection(params.section) || 'A',
    classTeacherUid: params.classTeacher.classTeacherUid,
    classTeacherFacultyId: params.classTeacher.classTeacherFacultyId || '',
    classTeacherName: params.classTeacher.classTeacherName,
    classTeacherEmail: params.classTeacher.classTeacherEmail || '',
    overallAttendancePct: params.overallAttendancePct,
    lowAttendanceThreshold: LOW_ATTENDANCE_THRESHOLD,
    affectedSubjects: params.affectedSubjects,
    reason: params.reason.trim(),
    hospitalized: params.hospitalized,
    hospitalName: params.hospitalized ? (params.hospitalName || '').trim() : '',
    admissionDate: params.hospitalized ? params.admissionDate || '' : '',
    dischargeDate: params.hospitalized ? params.dischargeDate || '' : '',
    absenceStartDate: params.absenceStartDate,
    absenceEndDate: params.absenceEndDate,
    returnDate: params.returnDate,
    additionalExplanation: (params.additionalExplanation || '').trim(),
    attachments: uploaded,
    status: 'SUBMITTED',
    history: [historyEntry],
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, COLLECTIONS.MEDICAL_ATTENDANCE_CLAIMS, claimId), claim);

  // Targeted notification ONLY to the assigned Class Teacher (no medical details/attachments leaked)
  const notifId = `NOTIF_MED_SUB_${claimId}`.slice(0, 120);
  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: params.collegeId,
    targetCollegeIds: [params.collegeId],
    title: 'New Medical Attendance Claim for Verification',
    message: `${claim.studentName} (${claim.usn || 'Student'}, Sem ${claim.semester} Sec ${claim.section}) submitted a medical attendance claim (${claim.absenceStartDate} to ${claim.absenceEndDate}). Open Medical Attendance Claims to review.`,
    type: 'MEDICAL_CLAIM',
    category: 'IMPORTANT',
    recipientRole: 'TEACHER',
    targetRoles: ['TEACHER'],
    targetUserUid: claim.classTeacherUid,
    targetType: 'MEDICAL_CLAIM',
    targetId: claimId,
    targetRoute: `/teacher/medical-claims?claimId=${claimId}`,
    senderName: claim.studentName,
    senderRole: 'STUDENT',
    timestamp: String(now),
    createdAt: now,
  });

  return claim;
}

export async function fetchStudentMedicalClaims(
  collegeId: string,
  studentUid: string
): Promise<MedicalAttendanceClaim[]> {
  if (!collegeId || !studentUid) return [];
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.MEDICAL_ATTENDANCE_CLAIMS),
      where('collegeId', '==', collegeId),
      where('studentUid', '==', studentUid)
    )
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) } as MedicalAttendanceClaim))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function fetchClassTeacherMedicalClaims(
  collegeId: string,
  classTeacherUid: string
): Promise<MedicalAttendanceClaim[]> {
  if (!collegeId || !classTeacherUid) return [];
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.MEDICAL_ATTENDANCE_CLAIMS),
      where('collegeId', '==', collegeId),
      where('classTeacherUid', '==', classTeacherUid)
    )
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) } as MedicalAttendanceClaim))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function fetchAdminMedicalClaims(collegeId: string): Promise<MedicalAttendanceClaim[]> {
  if (!collegeId) return [];
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.MEDICAL_ATTENDANCE_CLAIMS), where('collegeId', '==', collegeId))
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) } as MedicalAttendanceClaim))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function reviewMedicalAttendanceClaim(params: {
  claim: MedicalAttendanceClaim;
  decision: 'APPROVED' | 'REJECTED' | 'CLARIFICATION_REQUESTED';
  remarks: string;
  reviewer: User;
}): Promise<void> {
  const { claim, decision, remarks, reviewer } = params;
  if (claim.classTeacherUid !== reviewer.uid) {
    throw new Error('Only the assigned Class Teacher for this student section may verify this medical claim.');
  }
  const cleanRemarks = remarks.trim();
  if ((decision === 'REJECTED' || decision === 'CLARIFICATION_REQUESTED') && !cleanRemarks) {
    throw new Error(
      decision === 'REJECTED'
        ? 'Please enter a rejection reason before rejecting the claim.'
        : 'Please specify what clarification is required from the student.'
    );
  }

  const now = Date.now();
  const historyEntry: MedicalClaimHistoryEntry = {
    action: decision,
    actorUid: reviewer.uid,
    actorName: reviewer.name || 'Class Teacher',
    actorRole: 'TEACHER',
    status: decision,
    remarks: cleanRemarks || 'Medical claim verified and approved by assigned Class Teacher.',
    timestamp: now,
  };

  const nextHistory = [...(claim.history || []), historyEntry];
  await setDoc(
    doc(db, COLLECTIONS.MEDICAL_ATTENDANCE_CLAIMS, claim.id),
    {
      status: decision,
      reviewedByUid: reviewer.uid,
      reviewedByName: reviewer.name || 'Class Teacher',
      reviewedAt: now,
      teacherRemarks: cleanRemarks || historyEntry.remarks,
      rejectionReason: decision === 'REJECTED' ? cleanRemarks : '',
      history: nextHistory,
      updatedAt: now,
    },
    { merge: true }
  );

  // Targeted notification ONLY to the submitting student (do NOT broadcast or modify attendance records)
  const statusLabel =
    decision === 'APPROVED'
      ? 'Approved'
      : decision === 'REJECTED'
      ? 'Rejected'
      : 'Clarification Requested';
  const notifId = `NOTIF_MED_REV_${claim.id}_${now}`.slice(0, 120);
  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: claim.collegeId,
    targetCollegeIds: [claim.collegeId],
    title: `Medical Attendance Claim ${statusLabel}`,
    message: `Your assigned Class Teacher (${reviewer.name || claim.classTeacherName}) updated your medical attendance claim (${claim.id}) to ${statusLabel}.${
      cleanRemarks ? ` Remarks: ${cleanRemarks}` : ''
    }`,
    type: 'MEDICAL_CLAIM',
    category: 'IMPORTANT',
    recipientRole: 'STUDENT',
    targetRoles: ['STUDENT'],
    targetUserUid: claim.studentUid,
    targetType: 'MEDICAL_CLAIM',
    targetId: claim.id,
    targetRoute: `/student/medical-claims?claimId=${claim.id}`,
    senderName: reviewer.name || claim.classTeacherName || 'Class Teacher',
    senderRole: 'TEACHER',
    timestamp: String(now),
    createdAt: now,
  });
}

export async function replyToClarificationMedicalClaim(params: {
  claim: MedicalAttendanceClaim;
  explanation: string;
  newFiles: File[];
  student: User;
}): Promise<void> {
  const { claim, explanation, newFiles, student } = params;
  if (claim.studentUid !== student.uid) {
    throw new Error('You can only update your own medical claim.');
  }
  const cleanText = explanation.trim();
  if (!cleanText && newFiles.length === 0) {
    throw new Error('Please enter your clarification response or attach an updated document.');
  }

  const now = Date.now();
  const extraAttachments: MedicalClaimAttachment[] = [];
  for (const file of newFiles) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mimeOk =
      ALLOWED_MEDICAL_MIME_TYPES.has((file.type || '').toLowerCase()) ||
      ['jpg', 'jpeg', 'png', 'pdf'].includes(ext);
    if (!mimeOk) throw new Error(`Unsupported file "${file.name}".`);
    if (file.size > MAX_MEDICAL_FILE_BYTES) throw new Error(`File "${file.name}" exceeds 5 MB.`);

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `medical_claims/${claim.collegeId}/${student.uid}/${claim.id}/${now}_${safeName}`;
    const snap = await uploadBytes(ref(storage, storagePath), file, {
      contentType: file.type || (safeName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
    });
    const downloadUrl = await getDownloadURL(snap.ref).catch(() => '');
    extraAttachments.push({
      fileName: file.name,
      mimeType: file.type || (safeName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      sizeBytes: file.size,
      storagePath,
      downloadUrl,
    });
  }

  const nextAttachments = [...(claim.attachments || []), ...extraAttachments];
  const histEntry: MedicalClaimHistoryEntry = {
    action: 'CLARIFICATION_REPLIED',
    actorUid: student.uid,
    actorName: student.name || 'Student',
    actorRole: 'STUDENT',
    status: 'SUBMITTED',
    remarks: cleanText || 'Additional medical documentation uploaded.',
    timestamp: now,
  };

  await setDoc(
    doc(db, COLLECTIONS.MEDICAL_ATTENDANCE_CLAIMS, claim.id),
    {
      status: 'SUBMITTED',
      additionalExplanation: cleanText
        ? `${claim.additionalExplanation ? `${claim.additionalExplanation}\n\n` : ''}[Clarification ${new Date(
            now
          ).toLocaleDateString()}]: ${cleanText}`
        : claim.additionalExplanation || '',
      attachments: nextAttachments,
      history: [...(claim.history || []), histEntry],
      updatedAt: now,
    },
    { merge: true }
  );

  const notifId = `NOTIF_MED_CLR_${claim.id}_${now}`.slice(0, 120);
  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: claim.collegeId,
    targetCollegeIds: [claim.collegeId],
    title: 'Student Responded to Medical Claim Clarification',
    message: `${claim.studentName} (${claim.usn || 'Student'}) replied to your clarification request on claim ${claim.id}.`,
    type: 'MEDICAL_CLAIM',
    category: 'IMPORTANT',
    recipientRole: 'TEACHER',
    targetRoles: ['TEACHER'],
    targetUserUid: claim.classTeacherUid,
    targetType: 'MEDICAL_CLAIM',
    targetId: claim.id,
    targetRoute: `/teacher/medical-claims?claimId=${claim.id}`,
    senderName: claim.studentName,
    senderRole: 'STUDENT',
    timestamp: String(now),
    createdAt: now,
  });
}

export async function openPrivateMedicalAttachment(
  att: MedicalClaimAttachment
): Promise<{ objectUrl: string; revoke: () => void }> {
  if (att.storagePath) {
    try {
      const blob = await getBlob(ref(storage, att.storagePath));
      const typedBlob =
        blob.type || !att.mimeType ? blob : new Blob([blob], { type: att.mimeType });
      const objectUrl = URL.createObjectURL(typedBlob);
      return { objectUrl, revoke: () => URL.revokeObjectURL(objectUrl) };
    } catch {
      // Fallback to authenticated downloadUrl if CORS on Storage bucket restricts fetch/getBlob
      if (att.downloadUrl) {
        return { objectUrl: att.downloadUrl, revoke: () => {} };
      }
      throw new Error('Access denied or medical file could not be loaded from Firebase Storage.');
    }
  }
  if (att.downloadUrl) {
    return { objectUrl: att.downloadUrl, revoke: () => {} };
  }
  throw new Error('Medical attachment path is missing.');
}
