import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Hospital,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { DashboardLayout } from '../../components/Layout';
import { fetchCollection } from '../../services/firestoreService';
import {
  AssignedClassTeacherResolution,
  computeStudentAttendanceSummary,
  fetchAdminMedicalClaims,
  fetchClassTeacherMedicalClaims,
  fetchStudentMedicalClaims,
  LOW_ATTENDANCE_THRESHOLD,
  notifyAdminMissingClassTeacher,
  openPrivateMedicalAttachment,
  replyToClarificationMedicalClaim,
  resolveAssignedClassTeacher,
  reviewMedicalAttendanceClaim,
  uploadMedicalAttachmentsAndSubmit,
  validateMedicalClaimInput,
} from '../../services/medicalClaimService';
import { formatDateTimeIst } from '../../services/platformService';
import { extractSemesterNumber, normalizeSection } from '../../utils/timeUtils';
import {
  AttendanceRecord,
  Department,
  MedicalAttendanceClaim,
  MedicalClaimAttachment,
  MedicalClaimStatus,
  Student,
  Subject,
} from '../../types/models';

function statusBadge(status: MedicalClaimStatus | string) {
  const s = (status || '').toUpperCase();
  if (s === 'APPROVED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'REJECTED') return 'bg-red-50 text-red-700 border-red-200';
  if (s === 'CLARIFICATION_REQUESTED') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-blue-50 text-campus-800 border-blue-200';
}

function AttachmentViewerModal({
  att,
  onClose,
}: {
  att: MedicalClaimAttachment;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string>('');
  const [err, setErr] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let revokeFn: (() => void) | null = null;
    let cancelled = false;
    setLoading(true);
    setErr('');
    openPrivateMedicalAttachment(att)
      .then(({ objectUrl, revoke }) => {
        if (cancelled) {
          revoke();
          return;
        }
        revokeFn = revoke;
        setUrl(objectUrl);
      })
      .catch((e: any) => {
        if (!cancelled) setErr(e?.message || 'Unable to open medical document.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (revokeFn) revokeFn();
    };
  }, [att]);

  const isPdf =
    (att.mimeType || '').toLowerCase().includes('pdf') ||
    (att.fileName || '').toLowerCase().endsWith('.pdf');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h4 className="text-sm font-extrabold text-slate-900 truncate">{att.fileName}</h4>
            <p className="text-[11px] text-slate-500">
              {att.mimeType || 'Medical Document'} • {Math.max(1, Math.round((att.sizeBytes || 0) / 1024))} KB (Private Access Verified)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {url && (
              <a
                href={url}
                download={att.fileName}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-campus-700 text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <ExternalLink size={13} /> Open / Download
              </a>
            )}
            <button onClick={onClose} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="p-4 flex-1 overflow-auto bg-slate-100 flex items-center justify-center min-h-[340px]">
          {loading ? (
            <p className="text-xs font-semibold text-slate-600">Loading private medical attachment...</p>
          ) : err ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>
          ) : isPdf ? (
            <iframe title={att.fileName} src={url} className="w-full h-[65vh] rounded-lg bg-white border border-slate-200" />
          ) : (
            <img src={url} alt={att.fileName} className="max-h-[68vh] max-w-full object-contain rounded-lg shadow" />
          )}
        </div>
      </div>
    </div>
  );
}

export function StudentMedicalClaimPage() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlightClaimId = searchParams.get('claimId') || '';

  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [studentMeta, setStudentMeta] = useState<Student | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [classTeacher, setClassTeacher] = useState<AssignedClassTeacherResolution | null>(null);
  const [claims, setClaims] = useState<MedicalAttendanceClaim[]>([]);
  const [loading, setLoading] = useState(true);

  // Claim form state
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [hospitalized, setHospitalized] = useState(false);
  const [hospitalName, setHospitalName] = useState('');
  const [admissionDate, setAdmissionDate] = useState('');
  const [dischargeDate, setDischargeDate] = useState('');
  const [absenceStartDate, setAbsenceStartDate] = useState('');
  const [absenceEndDate, setAbsenceEndDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [additionalExplanation, setAdditionalExplanation] = useState('');
  const [files, setFiles] = useState<File[]>([]);

  const [formError, setFormError] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedClaim, setSubmittedClaim] = useState<MedicalAttendanceClaim | null>(null);
  const [viewingAtt, setViewingAtt] = useState<MedicalClaimAttachment | null>(null);

  // Clarification reply state
  const [replyingClaim, setReplyingClaim] = useState<MedicalAttendanceClaim | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [replyBusy, setReplyBusy] = useState(false);

  const resolvedSem =
    extractSemesterNumber(studentMeta?.semester ?? currentUser?.semester) || 7;
  const resolvedSec =
    normalizeSection(studentMeta?.sectionName || studentMeta?.section || currentUser?.sectionId) || 'A';
  const resolvedDeptId = studentMeta?.departmentId || currentUser?.departmentId || '';
  const resolvedUsn = studentMeta?.usn || currentUser?.usn || '';
  const resolvedDeptName =
    departments.find((d) => d.id === resolvedDeptId)?.name ||
    currentUser?.departmentName ||
    'Department';

  const summary = computeStudentAttendanceSummary(attendanceRecords, LOW_ATTENDANCE_THRESHOLD);
  const availableSubjectNames = Array.from(
    new Set([
      ...summary.subjects.map((s) => s.subjectName),
      ...subjects
        .filter(
          (s) =>
            (!s.semester || s.semester === resolvedSem) &&
            (!resolvedDeptId || !s.departmentId || s.departmentId === resolvedDeptId)
        )
        .map((s) => s.name),
    ])
  ).filter(Boolean);

  const loadAll = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const [stus, att, subs, depts, myClaims] = await Promise.all([
        fetchCollection<Student>(COLLECTIONS.STUDENTS, collegeId).catch(() => [] as Student[]),
        fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId).catch(() => [] as AttendanceRecord[]),
        fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId).catch(() => [] as Subject[]),
        fetchCollection<Department>(COLLECTIONS.DEPARTMENTS, collegeId).catch(() => [] as Department[]),
        fetchStudentMedicalClaims(collegeId, currentUser.uid).catch(() => [] as MedicalAttendanceClaim[]),
      ]);

      const uEmail = (currentUser.email || '').trim().toLowerCase();
      const matchedStu =
        stus.find(
          (s) =>
            s.uid === currentUser.uid ||
            (uEmail && (s.email || '').trim().toLowerCase() === uEmail) ||
            (currentUser.usn && (s.usn || '').trim().toLowerCase() === currentUser.usn.trim().toLowerCase())
        ) || null;
      setStudentMeta(matchedStu);

      const stuAtt = att.filter(
        (r) =>
          r.studentId === currentUser.uid ||
          (matchedStu?.usn && (r.usn === matchedStu.usn || r.studentUsn === matchedStu.usn)) ||
          (currentUser.usn && (r.usn === currentUser.usn || r.studentUsn === currentUser.usn))
      );
      setAttendanceRecords(stuAtt);
      setSubjects(subs);
      setDepartments(depts);
      setClaims(myClaims);

      const attSummary = computeStudentAttendanceSummary(stuAtt, LOW_ATTENDANCE_THRESHOLD);
      if (attSummary.lowSubjects.length > 0) {
        setSelectedSubjects((prev) =>
          prev.length > 0 ? prev : attSummary.lowSubjects.map((s) => s.subjectName)
        );
      }

      const sem = extractSemesterNumber(matchedStu?.semester ?? currentUser.semester) || 7;
      const sec = normalizeSection(matchedStu?.sectionName || matchedStu?.section || currentUser.sectionId) || 'A';
      const dept = matchedStu?.departmentId || currentUser.departmentId || '';
      const ct = await resolveAssignedClassTeacher({
        collegeId,
        departmentId: dept,
        semester: sem,
        section: sec,
      });
      setClassTeacher(ct);

      if (!ct.mapped) {
        notifyAdminMissingClassTeacher({
          collegeId,
          studentName: currentUser.name || 'Student',
          usn: matchedStu?.usn || currentUser.usn,
          departmentId: dept,
          semester: sem,
          section: sec,
        }).catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [collegeId, currentUser?.uid]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    setFiles((prev) => [...prev, ...picked].slice(0, 5));
    e.target.value = '';
  };

  const toggleSubject = (subName: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subName) ? prev.filter((x) => x !== subName) : [...prev, subName]
    );
  };

  const handlePreview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!classTeacher?.mapped) {
      setFormError(
        classTeacher?.reasonIfMissing ||
          'Assigned class teacher mapping is missing. Your College Admin has been notified.'
      );
      return;
    }
    const err = validateMedicalClaimInput({
      reason,
      hospitalized,
      hospitalName,
      admissionDate,
      dischargeDate,
      absenceStartDate,
      absenceEndDate,
      returnDate,
      files,
    });
    if (err) {
      setFormError(err);
      return;
    }
    setShowPreview(true);
  };

  const handleFinalSubmit = async () => {
    if (!currentUser || !classTeacher?.mapped) return;
    setSubmitting(true);
    setFormError('');
    try {
      const created = await uploadMedicalAttachmentsAndSubmit({
        student: currentUser,
        collegeId,
        collegeName: currentUser.collegeName || collegeId,
        departmentId: resolvedDeptId,
        departmentName: resolvedDeptName,
        semester: resolvedSem,
        section: resolvedSec,
        usn: resolvedUsn,
        overallAttendancePct: summary.overallPct,
        classTeacher,
        affectedSubjects: selectedSubjects,
        reason,
        hospitalized,
        hospitalName,
        admissionDate,
        dischargeDate,
        absenceStartDate,
        absenceEndDate,
        returnDate,
        additionalExplanation,
        files,
      });
      setSubmittedClaim(created);
      setShowPreview(false);
      setReason('');
      setHospitalized(false);
      setHospitalName('');
      setAdmissionDate('');
      setDischargeDate('');
      setAbsenceStartDate('');
      setAbsenceEndDate('');
      setReturnDate('');
      setAdditionalExplanation('');
      setFiles([]);
      await loadAll();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to submit medical claim.');
      setShowPreview(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClarificationReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !replyingClaim) return;
    setReplyBusy(true);
    try {
      await replyToClarificationMedicalClaim({
        claim: replyingClaim,
        explanation: replyText,
        newFiles: replyFiles,
        student: currentUser,
      });
      setReplyingClaim(null);
      setReplyText('');
      setReplyFiles([]);
      await loadAll();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to send clarification reply.');
    } finally {
      setReplyBusy(false);
    }
  };

  return (
    <DashboardLayout
      title="Medical Attendance Claim"
      subtitle={`Submit verified medical documentation directly to your Assigned Class Teacher • Sem ${resolvedSem} Sec ${resolvedSec}`}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/student/attendance')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-campus-700 hover:underline"
          >
            <ArrowLeft size={14} /> Back to Attendance Breakdown
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh Status
          </button>
        </div>

        {/* Attendance Status & Low Subjects Summary */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Your Current Attendance Eligibility</h3>
              <p className="text-xs text-slate-500">
                Overall: <strong className={summary.overallPct < 75 ? 'text-rose-700' : 'text-emerald-700'}>{summary.overallPct}%</strong> ({summary.attended}/{summary.totalClasses} classes) • Threshold: {LOW_ATTENDANCE_THRESHOLD}%
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border ${
                summary.hasAnyLowSubject
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {summary.lowSubjects.length > 0
                ? `${summary.lowSubjects.length} Subject(s) Below 75%`
                : summary.overallPct < 75 && summary.totalClasses > 0
                ? 'Overall Below 75%'
                : 'Attendance Eligible (Optional Medical Record)'}
            </span>
          </div>

          {summary.lowSubjects.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {summary.lowSubjects.map((s) => (
                <span
                  key={s.subjectName}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold"
                >
                  {s.subjectName}: {s.percentage}% ({s.present}/{s.total}) — Low Attendance
                </span>
              ))}
            </div>
          )}
        </div>

        {submittedClaim && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 space-y-1">
            <p className="font-extrabold flex items-center gap-1.5 text-sm">
              <CheckCircle2 size={16} className="text-emerald-700" /> Medical Attendance Claim Submitted!
            </p>
            <p>
              <strong>Claim ID:</strong> <code>{submittedClaim.id}</code> • <strong>Status:</strong>{' '}
              <span className="font-bold">{submittedClaim.status}</span> •{' '}
              <strong>Routed To Class Teacher:</strong> {submittedClaim.classTeacherName}
            </p>
          </div>
        )}

        {classTeacher && !classTeacher.mapped && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-xs text-red-900 flex items-start gap-2.5">
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-red-600" />
            <div>
              <p className="font-extrabold text-sm">Assigned Class Teacher Mapping Missing</p>
              <p className="mt-1">{classTeacher.reasonIfMissing}</p>
            </div>
          </div>
        )}

        {/* Submission Form */}
        <form onSubmit={handlePreview} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Hospital size={18} className="text-campus-700" /> Submit Medical Attendance Claim
              </h3>
              <p className="text-xs text-slate-500">
                Routed strictly to your Section Class Teacher only (never broadcast to subject teachers).
              </p>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
              {formError}
            </div>
          )}

          {/* Auto-filled Read-only Identity & Assigned Class Teacher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500">Student Name &amp; USN</span>
              <p className="font-bold text-slate-900 mt-0.5">
                {currentUser?.name} {resolvedUsn ? `(${resolvedUsn})` : ''}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500">College &amp; Department</span>
              <p className="font-bold text-slate-900 mt-0.5">
                {currentUser?.collegeName || collegeId} • {resolvedDeptName}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500">Semester &amp; Section</span>
              <p className="font-bold text-slate-900 mt-0.5">
                Semester {resolvedSem} • Section {resolvedSec}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500">Assigned Class Teacher (Locked)</span>
              <p className={`font-extrabold mt-0.5 ${classTeacher?.mapped ? 'text-campus-800' : 'text-red-600'}`}>
                {classTeacher?.mapped
                  ? `${classTeacher.classTeacherName} (${classTeacher.source})`
                  : 'Not Mapped — Admin Notified'}
              </p>
            </div>
          </div>

          {/* Affected Subjects */}
          {availableSubjectNames.length > 0 && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Affected Subjects (select low-attendance / missed subjects — submitted together in one claim)
              </label>
              <div className="flex flex-wrap gap-2">
                {availableSubjectNames.map((subName) => {
                  const subStat = summary.subjects.find((s) => s.subjectName === subName);
                  const checked = selectedSubjects.includes(subName);
                  return (
                    <button
                      type="button"
                      key={subName}
                      onClick={() => toggleSubject(subName)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                        checked
                          ? 'bg-campus-700 text-white border-campus-700'
                          : subStat?.isLow
                          ? 'bg-rose-50 text-rose-800 border-rose-300'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {checked ? '✓ ' : ''}
                      {subName}
                      {subStat ? ` (${subStat.percentage}%)` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Reason & Dates */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Reason for Absence / Illness Description *
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Describe the medical reason, diagnosis summary, or recovery advice..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">College Absence Start Date *</label>
              <input
                type="date"
                value={absenceStartDate}
                onChange={(e) => setAbsenceStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">College Absence End Date *</label>
              <input
                type="date"
                value={absenceEndDate}
                onChange={(e) => setAbsenceEndDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Returned / Expected Return Date *
              </label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                required
              />
            </div>
          </div>

          {/* Hospitalization details (optional unless hospitalized) */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={hospitalized}
                onChange={(e) => setHospitalized(e.target.checked)}
              />
              Student was hospitalized / admitted to a hospital or clinic
            </label>
            {hospitalized ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Hospital / Clinic Name *</label>
                  <input
                    type="text"
                    value={hospitalName}
                    onChange={(e) => setHospitalName(e.target.value)}
                    placeholder="Hospital or Clinic Name"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Admission Date *</label>
                  <input
                    type="date"
                    value={admissionDate}
                    onChange={(e) => setAdmissionDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Discharge Date *</label>
                  <input
                    type="date"
                    value={dischargeDate}
                    onChange={(e) => setDischargeDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    required
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Hospital / Clinic / Doctor Name (Optional for outpatient / non-hospitalized)
                </label>
                <input
                  type="text"
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  placeholder="Optional clinic or physician name"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Additional Explanation (Optional)
            </label>
            <textarea
              rows={2}
              value={additionalExplanation}
              onChange={(e) => setAdditionalExplanation(e.target.value)}
              placeholder="Any additional context for your Class Teacher..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
          </div>

          {/* File Upload (JPG, PNG, PDF) */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Medical Report / Discharge Summary / Prescription Attachments * (JPG, PNG, PDF — up to 5 files, max 5 MB each)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-campus-50 text-campus-800 border border-campus-200 text-xs font-bold cursor-pointer hover:bg-campus-100">
                <Upload size={14} /> Attach JPG / PNG / PDF
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-slate-500">
                Files are stored privately in Firebase Storage accessible only to you, your Class Teacher &amp; Admin.
              </span>
            </div>
            {files.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}_${idx}`}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <span className="font-semibold text-slate-800 flex items-center gap-2 truncate">
                      <Paperclip size={13} className="text-campus-700" />
                      {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-600 hover:underline text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!classTeacher?.mapped || submitting}
              className="px-5 py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Eye size={15} /> Preview Before Submission
            </button>
          </div>
        </form>

        {/* My Submitted Claims */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900">
            My Submitted Medical Attendance Claims ({claims.length})
          </h3>
          {claims.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No medical attendance claims submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {claims.map((c) => (
                <div
                  key={c.id}
                  className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                    highlightClaimId === c.id
                      ? 'border-campus-600 ring-2 ring-campus-200 bg-campus-50/40'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-campus-800">{c.id}</span>
                      <span className="text-slate-500 ml-2">
                        • Submitted {formatDateTimeIst(c.createdAt)} • Class Teacher:{' '}
                        <strong>{c.classTeacherName}</strong>
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge(c.status)}`}>
                      {c.status}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">{c.reason}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                    <span>Absence: {c.absenceStartDate} to {c.absenceEndDate}</span>
                    <span>Return Date: {c.returnDate}</span>
                    {c.hospitalized && (
                      <span>
                        Hospitalized: {c.hospitalName} ({c.admissionDate} to {c.dischargeDate})
                      </span>
                    )}
                    {c.affectedSubjects?.length > 0 && (
                      <span>Affected Subjects: {c.affectedSubjects.join(', ')}</span>
                    )}
                  </div>
                  {c.teacherRemarks && (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                      <span className="font-bold text-slate-800">
                        Class Teacher Remarks ({c.reviewedByName || c.classTeacherName}):
                      </span>{' '}
                      {c.teacherRemarks}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {(c.attachments || []).map((att, idx) => (
                      <button
                        type="button"
                        key={idx}
                        onClick={() => setViewingAtt(att)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-campus-800 inline-flex items-center gap-1 hover:bg-campus-50"
                      >
                        <FileText size={12} /> {att.fileName}
                      </button>
                    ))}
                    {c.status === 'CLARIFICATION_REQUESTED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingClaim(c);
                          setReplyText('');
                          setReplyFiles([]);
                        }}
                        className="ml-auto px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Send size={12} /> Reply to Clarification Request
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Confirm Medical Attendance Claim</h3>
              <button onClick={() => setShowPreview(false)} className="p-1 text-slate-400">
                <X size={16} />
              </button>
            </div>
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5">
              <p><strong>Student:</strong> {currentUser?.name} ({resolvedUsn || 'USN'})</p>
              <p><strong>Cohort:</strong> Sem {resolvedSem} Sec {resolvedSec} • {resolvedDeptName}</p>
              <p><strong>Routed Exclusively To:</strong> {classTeacher?.classTeacherName}</p>
              <p><strong>Affected Subjects:</strong> {selectedSubjects.length ? selectedSubjects.join(', ') : 'General Medical Absence'}</p>
              <p><strong>Absence Period:</strong> {absenceStartDate} to {absenceEndDate} (Return: {returnDate})</p>
              {hospitalized && <p><strong>Hospital:</strong> {hospitalName} ({admissionDate} to {dischargeDate})</p>}
              <p><strong>Reason:</strong> {reason}</p>
              <p><strong>Attachments:</strong> {files.map((f) => f.name).join(', ')}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
              >
                Edit Details
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
              >
                <Send size={14} /> {submitting ? 'Uploading & Submitting...' : 'Confirm & Submit Claim'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clarification Reply Modal */}
      {replyingClaim && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleClarificationReply} className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-amber-200 p-6 space-y-4 text-xs">
            <h3 className="text-base font-extrabold text-slate-900">Respond to Class Teacher Clarification</h3>
            <p className="text-amber-900 bg-amber-50 p-3 rounded-xl border border-amber-200">
              <strong>Class Teacher Prompt:</strong> {replyingClaim.teacherRemarks}
            </p>
            <textarea
              rows={3}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Provide clarification details..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              required
            />
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              multiple
              onChange={(e) => setReplyFiles(Array.from(e.target.files || []).slice(0, 3))}
              className="text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReplyingClaim(null)} className="px-4 py-2 rounded-lg border border-slate-300 font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={replyBusy} className="px-4 py-2 rounded-lg bg-campus-700 text-white font-bold">
                {replyBusy ? 'Sending...' : 'Submit Clarification'}
              </button>
            </div>
          </form>
        </div>
      )}

      {viewingAtt && <AttachmentViewerModal att={viewingAtt} onClose={() => setViewingAtt(null)} />}
    </DashboardLayout>
  );
}

export function TeacherMedicalClaimsPage() {
  const { currentUser } = useAuth();
  const [searchParams] = useSearchParams();
  const highlightClaimId = searchParams.get('claimId') || '';

  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [claims, setClaims] = useState<MedicalAttendanceClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<MedicalAttendanceClaim | null>(null);
  const [remarks, setRemarks] = useState('');
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewingAtt, setViewingAtt] = useState<MedicalClaimAttachment | null>(null);

  const load = async () => {
    if (!currentUser) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchClassTeacherMedicalClaims(collegeId, currentUser.uid);
      setClaims(list);
      if (highlightClaimId) {
        const match = list.find((c) => c.id === highlightClaimId);
        if (match) setSelected(match);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load assigned medical claims.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

  const handleDecision = async (decision: 'APPROVED' | 'REJECTED' | 'CLARIFICATION_REQUESTED') => {
    if (!currentUser || !selected) return;
    setBusy(true);
    setErrorMsg('');
    setBanner('');
    try {
      await reviewMedicalAttendanceClaim({
        claim: selected,
        decision,
        remarks,
        reviewer: currentUser,
      });
      setBanner(`Claim ${selected.id} marked as ${decision}. Submitting student (${selected.studentName}) notified.`);
      setRemarks('');
      setSelected(null);
      await load();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Review update failed.');
    } finally {
      setBusy(false);
    }
  };

  const filtered = claims.filter((c) => statusFilter === 'ALL' || c.status === statusFilter);

  return (
    <DashboardLayout
      title="Medical Attendance Claims (Class Teacher Verification)"
      subtitle="Verify medical claims submitted specifically by students in your assigned class section"
    >
      <div className="space-y-5">
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
          <ShieldCheck size={16} className="shrink-0 mt-0.5 text-campus-700" />
          <span>
            Only claims routed to you as the <strong>Assigned Class Teacher</strong> appear here. Approving a medical claim records medical verification without altering marked attendance records automatically.
          </span>
        </div>

        {banner && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">{banner}</div>}
        {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">{errorMsg}</div>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {['ALL', 'SUBMITTED', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  statusFilter === st ? 'bg-campus-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <button onClick={load} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold inline-flex items-center gap-1">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            {loading ? (
              <p className="text-xs text-slate-500">Loading assigned claims...</p>
            ) : filtered.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
                No medical attendance claims assigned to you in this filter.
              </div>
            ) : (
              filtered.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className={`bg-white p-4 rounded-xl border cursor-pointer space-y-1.5 text-xs ${
                    selected?.id === c.id ? 'border-campus-700 ring-2 ring-campus-100' : 'border-slate-200 hover:border-campus-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-sm text-slate-900">
                      {c.studentName} {c.usn ? `(${c.usn})` : ''}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge(c.status)}`}>
                      {c.status}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    Sem {c.semester} Sec {c.section} • Absence: {c.absenceStartDate} to {c.absenceEndDate} • Return: {c.returnDate}
                  </p>
                  <p className="text-slate-800 line-clamp-2">{c.reason}</p>
                  <p className="text-[10px] text-slate-400">
                    {c.id} • {formatDateTimeIst(c.createdAt)} • {(c.attachments || []).length} attachment(s)
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 h-fit space-y-4 text-xs">
            {!selected ? (
              <p className="text-slate-500 text-center py-8">Select a medical claim to inspect attachments and verify.</p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] text-campus-700 font-bold">{selected.id}</span>
                    <h4 className="text-sm font-extrabold text-slate-900 mt-0.5">{selected.studentName}</h4>
                    <p className="text-slate-500">{selected.usn} • Sem {selected.semester} Sec {selected.section}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge(selected.status)}`}>
                    {selected.status}
                  </span>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <p><strong>Attendance %:</strong> {selected.overallAttendancePct ?? 0}%</p>
                  <p><strong>Affected Subjects:</strong> {selected.affectedSubjects?.length ? selected.affectedSubjects.join(', ') : 'General'}</p>
                  <p><strong>Absence Dates:</strong> {selected.absenceStartDate} to {selected.absenceEndDate}</p>
                  <p><strong>Return Date:</strong> {selected.returnDate}</p>
                  {selected.hospitalized && (
                    <p><strong>Hospital:</strong> {selected.hospitalName} ({selected.admissionDate} to {selected.dischargeDate})</p>
                  )}
                  <p><strong>Reason:</strong> {selected.reason}</p>
                  {selected.additionalExplanation && <p><strong>Notes:</strong> {selected.additionalExplanation}</p>}
                </div>

                <div className="space-y-1.5">
                  <p className="font-bold text-slate-700">Medical Attachments</p>
                  {(selected.attachments || []).map((att, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => setViewingAtt(att)}
                      className="w-full px-3 py-2 rounded-lg bg-campus-50 border border-campus-200 text-campus-800 font-bold flex items-center justify-between"
                    >
                      <span className="truncate flex items-center gap-1.5"><FileText size={13} /> {att.fileName}</span>
                      <span className="text-[10px]">View</span>
                    </button>
                  ))}
                </div>

                {selected.history?.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-bold text-slate-700">Audit &amp; Review History</p>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {selected.history.map((h, i) => (
                        <div key={i} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                          <strong>{h.action}</strong> by {h.actorName} • {formatDateTimeIst(h.timestamp)}
                          {h.remarks && <p className="text-slate-600">{h.remarks}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Class Teacher remarks / rejection reason / clarification question..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('APPROVED')}
                      className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 size={14} /> Approve Medical Claim
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('CLARIFICATION_REQUESTED')}
                      className="py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <HelpCircle size={14} /> Request Clarification
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('REJECTED')}
                      className="py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <XCircle size={14} /> Reject Claim
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {viewingAtt && <AttachmentViewerModal att={viewingAtt} onClose={() => setViewingAtt(null)} />}
    </DashboardLayout>
  );
}

export function AdminMedicalClaimsPage() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';

  const [claims, setClaims] = useState<MedicalAttendanceClaim[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [semFilter, setSemFilter] = useState('ALL');
  const [secFilter, setSecFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [viewingAtt, setViewingAtt] = useState<MedicalClaimAttachment | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [list, depts] = await Promise.all([
        fetchAdminMedicalClaims(collegeId),
        fetchCollection<Department>(COLLECTIONS.DEPARTMENTS, collegeId).catch(() => [] as Department[]),
      ]);
      setClaims(list);
      setDepartments(depts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [collegeId]);

  const filtered = claims.filter((c) => {
    if (deptFilter !== 'ALL' && c.departmentId !== deptFilter) return false;
    if (semFilter !== 'ALL' && String(c.semester) !== semFilter) return false;
    if (secFilter !== 'ALL' && normalizeSection(c.section) !== secFilter) return false;
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (
      q &&
      !(c.studentName || '').toLowerCase().includes(q) &&
      !(c.usn || '').toLowerCase().includes(q) &&
      !(c.classTeacherName || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <DashboardLayout
      title="Medical Attendance Claims Monitor"
      subtitle="College-scoped monitoring of Student Medical Claims, Assigned Class Teachers & Verification Status"
    >
      <div className="space-y-5">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            Each claim is verified exclusively by the student&apos;s <strong>Assigned Class Teacher</strong>. To fix or assign a section&apos;s Class Teacher, open Departments, Semesters &amp; Sections.
          </span>
          <button
            type="button"
            onClick={() => navigate('/admin/structure')}
            className="px-3 py-1.5 rounded-lg bg-campus-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
          >
            <UserCheck size={13} /> Manage Section Class Teachers
          </button>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student, USN, or Class Teacher..."
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name || d.departmentName}</option>
            ))}
          </select>
          <select value={semFilter} onChange={(e) => setSemFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={String(s)}>Semester {s}</option>
            ))}
          </select>
          <select value={secFilter} onChange={(e) => setSecFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Sections</option>
            {['A', 'B', 'C', 'D'].map((s) => (
              <option key={s} value={s}>Section {s}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Statuses</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="CLARIFICATION_REQUESTED">Clarification Requested</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-600">
              <tr>
                <th className="p-3">Student &amp; Cohort</th>
                <th className="p-3">Assigned Class Teacher</th>
                <th className="p-3">Absence &amp; Subjects</th>
                <th className="p-3">Verification Status &amp; Remarks</th>
                <th className="p-3 text-right">Medical Proof</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">Loading medical claims...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No medical claims match the selected filters.</td></tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{c.studentName} ({c.usn || '—'})</div>
                      <div className="text-[11px] text-slate-500">
                        Sem {c.semester} • Sec {c.section} • Att: {c.overallAttendancePct ?? 0}%
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-campus-800">{c.classTeacherName}</div>
                      <div className="text-[11px] text-slate-500">{c.classTeacherEmail || c.classTeacherUid}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">
                        <Calendar size={11} className="inline mr-1" />
                        {c.absenceStartDate} → {c.absenceEndDate}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.affectedSubjects?.length ? c.affectedSubjects.join(', ') : c.reason}
                      </div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge(c.status)}`}>
                        {c.status}
                      </span>
                      {c.teacherRemarks && <p className="text-[11px] text-slate-600 mt-1">{c.teacherRemarks}</p>}
                    </td>
                    <td className="p-3 text-right space-x-1">
                      {(c.attachments || []).map((att, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setViewingAtt(att)}
                          className="px-2 py-1 rounded bg-campus-50 text-campus-800 border border-campus-200 text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <ClipboardCheck size={11} /> {att.fileName}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {viewingAtt && <AttachmentViewerModal att={viewingAtt} onClose={() => setViewingAtt(null)} />}
    </DashboardLayout>
  );
}
