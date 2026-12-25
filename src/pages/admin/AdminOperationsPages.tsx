import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  RefreshCw,
  Send,
  UserCheck,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import {
  detectAttendanceAnomalies,
  findAndRankSubstitutesForLeave,
  generateExamTimetable,
  generateIaTimetable,
  SubstituteCandidate,
} from '../../engine/academicEngines';
import {
  batchSaveDocuments,
  fetchCollection,
  saveDocument,
  updateDocument,
} from '../../services/firestoreService';
import {
  AttendanceRecord,
  ClassSession,
  Classroom,
  Exam,
  Faculty,
  IATimetableItem,
  LeaveRequest,
  NotificationItem,
  ProfileChangeRequest,
  Student,
  Subject,
  Timetable,
  User,
  UserRegistrationRequest,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';
import { exportAuditReportPdf } from '../../utils/timetablePdfExporter';
import { formatCollegeName } from '../../utils/collegeIdentity';
import {
  fetchProfileChangeRequestsForAdmin,
  fetchRegistrationRequestsForAdmin,
  formatDateTimeIst,
  reviewProfileChangeRequest,
  reviewRegistrationRequest,
} from '../../services/platformService';

export function AdminAttendanceAuditPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [filterDate, setFilterDate] = useState('');
  const [filterSec, setFilterSec] = useState('ALL');

  useEffect(() => {
    fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId).then(setRecords);
    fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId).then(setSessions);
  }, [collegeId]);

  const anomalies = detectAttendanceAnomalies(records);
  const filtered = records.filter((r) => {
    if (filterDate && r.date !== filterDate) return false;
    if (filterSec !== 'ALL' && (r.section || '').toUpperCase() !== filterSec) return false;
    return true;
  });
  const presentCount = filtered.filter((r) => r.present || r.status === 'PRESENT').length;

  return (
    <DashboardLayout title="Attendance Register & Audit" subtitle="Monitor live student attendance logs and anomaly alerts">
      <div className="space-y-5">
        <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-blue-950">
            Monitor student Medical Attendance Claims, Assigned Class Teachers &amp; verification remarks.
          </span>
          <Link
            to="/admin/medical-claims"
            className="px-3.5 py-2 rounded-xl bg-campus-700 text-white font-bold inline-flex items-center gap-1.5"
          >
            <ClipboardCheck size={14} /> Open Medical Attendance Claims
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Logged Entries (Filtered)</p>
            <p className="text-2xl font-extrabold text-campus-800">{filtered.length}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">Present Rate</p>
            <p className="text-2xl font-extrabold text-emerald-700">
              {filtered.length ? `${Math.round((presentCount * 100) / filtered.length)}%` : '0%'}
            </p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">AI Audit Anomalies</p>
            <p className={`text-2xl font-extrabold ${anomalies.length ? 'text-amber-600' : 'text-emerald-700'}`}>
              {anomalies.length}
            </p>
          </div>
        </div>

        {anomalies.length > 0 && (
          <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200 space-y-2">
            <h3 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle size={15} /> Detected Attendance Anomalies
            </h3>
            {anomalies.map((a, idx) => (
              <p key={idx} className="text-xs text-amber-800">
                • [{a.severity}] {a.anomalyType}: {a.description}
              </p>
            ))}
          </div>
        )}

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap gap-3 items-center">
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <select
            value={filterSec}
            onChange={(e) => setFilterSec(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Sections</option>
            {['A', 'B', 'C', 'D'].map((s) => (
              <option key={s} value={s}>Section {s}</option>
            ))}
          </select>
          <span className="text-xs text-slate-500 ml-auto">
            Active Scheduled Weekly Sessions: {sessions.length}
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-600">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Student & USN</th>
                <th className="p-3">Subject & Cohort</th>
                <th className="p-3">Marked By</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 100).map((r, idx) => (
                <tr key={r.id || idx}>
                  <td className="p-3 font-mono">{r.date}</td>
                  <td className="p-3 font-semibold">{r.studentName} ({r.usn || r.studentUsn || '—'})</td>
                  <td className="p-3">{r.subjectName} • Sec {r.section || 'A'}</td>
                  <td className="p-3 text-slate-500">{r.teacherName || r.teacherUid || 'Faculty'}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        r.present || r.status === 'PRESENT'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {r.present || r.status === 'PRESENT' ? 'PRESENT' : 'ABSENT'}
                    </span>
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

export function AdminSubstitutionPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRequest | null>(null);
  const [candidates, setCandidates] = useState<SubstituteCandidate[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  const load = () => {
    Promise.all([
      fetchCollection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS, collegeId),
      fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId),
      fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId),
    ]).then(([lr, fac, cs]) => {
      setLeaves(lr.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)));
      setFaculty(fac);
      setSessions(cs);
    });
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const inspectLeave = (lr: LeaveRequest) => {
    setSelectedLeave(lr);
    const affected = sessions.filter(
      (s) =>
        s.facultyId === lr.applicantId ||
        s.teacherUid === lr.applicantId ||
        (s.teacherName || '').toLowerCase() === (lr.applicantName || '').toLowerCase()
    );
    const ranked = findAndRankSubstitutesForLeave(
      lr,
      affected,
      faculty,
      sessions,
      leaves.filter((l) => l.status === 'APPROVED')
    );
    setCandidates(ranked);
  };

  const approveWithSubstitute = async (cand?: SubstituteCandidate) => {
    if (!selectedLeave) return;
    await updateDocument(COLLECTIONS.LEAVE_REQUESTS, selectedLeave.id, {
      status: 'APPROVED',
      substitutedFacultyId: cand?.facultyId || '',
      substitutedFacultyName: cand?.facultyName || 'Department Substitute',
    });

    if (cand) {
      const notifId = `NOTIF_SUB_${Date.now()}`;
      await saveDocument(COLLECTIONS.NOTIFICATIONS, notifId, {
        id: notifId,
        title: 'Leave Approved & Substitute Assigned',
        message: `${selectedLeave.applicantName} leave (${selectedLeave.startDate} to ${selectedLeave.endDate}) approved. Substitute: ${cand.facultyName}.`,
        type: 'SUBSTITUTION',
        collegeId,
        recipientRole: 'TEACHER',
        timestamp: String(Date.now()),
        createdAt: Date.now(),
      });
    }
    setStatusMsg(`Approved leave for ${selectedLeave.applicantName}${cand ? ` with substitute ${cand.facultyName}` : ''}.`);
    setSelectedLeave(null);
    load();
  };

  return (
    <DashboardLayout title="Leave Approvals & AI Teacher Substitution" subtitle="Rank qualified, conflict-free substitute faculty automatically">
      <div className="space-y-5">
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Leave Requests ({leaves.length})</h3>
            {leaves.length === 0 ? (
              <p className="text-xs text-slate-500">No leave requests found.</p>
            ) : (
              leaves.map((lr) => (
                <div
                  key={lr.id}
                  onClick={() => inspectLeave(lr)}
                  className={`p-3.5 rounded-xl border cursor-pointer ${
                    selectedLeave?.id === lr.id ? 'bg-campus-50 border-campus-700' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <span className="font-bold text-sm text-slate-900">{lr.applicantName}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        lr.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700'
                          : lr.status === 'REJECTED'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {lr.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {lr.startDate} to {lr.endDate} • {lr.reason}
                  </p>
                  {lr.substitutedFacultyName && (
                    <p className="text-[11px] font-semibold text-campus-700 mt-1">
                      Substitute: {lr.substitutedFacultyName}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <RefreshCw size={16} className="text-campus-700" /> AI Ranked Substitute Recommendations
            </h3>
            {!selectedLeave ? (
              <p className="text-xs text-slate-500">Select a leave request on the left to evaluate substitute candidates.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <button
                    onClick={() => approveWithSubstitute(candidates[0])}
                    className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                  >
                    Approve (Auto-Best Substitute)
                  </button>
                  <button
                    onClick={async () => {
                      await updateDocument(COLLECTIONS.LEAVE_REQUESTS, selectedLeave.id, { status: 'REJECTED' });
                      setSelectedLeave(null);
                      load();
                    }}
                    className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold"
                  >
                    Reject
                  </button>
                </div>

                {candidates.slice(0, 8).map((c) => (
                  <div key={c.facultyId} className="p-3 rounded-xl border border-slate-200 flex justify-between items-start gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">{c.facultyName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-campus-800 text-[10px] font-bold">
                          Score: {c.score.toFixed(0)}
                        </span>
                        {c.isSubjectMatch && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            Subject Match
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">{c.rationale}</p>
                      <p className="text-[10px] text-slate-500">{c.constraintsNotice}</p>
                    </div>
                    <button
                      onClick={() => approveWithSubstitute(c)}
                      className="px-2.5 py-1.5 rounded-lg bg-campus-700 text-white text-[11px] font-bold shrink-0"
                    >
                      Assign
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function AdminProfileChangeRequestsPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);
  const [selected, setSelected] = useState<ProfileChangeRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const load = () => {
    fetchProfileChangeRequestsForAdmin(collegeId).then(setRequests);
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleDecision = async (req: ProfileChangeRequest, decision: 'APPROVED' | 'REJECTED') => {
    if (!currentUser) return;
    setErrMsg('');
    setStatusMsg('');
    try {
      await reviewProfileChangeRequest({
        request: req,
        decision,
        reviewer: currentUser,
        rejectionReason: decision === 'REJECTED' ? rejectReason : undefined,
      });
      setStatusMsg(
        decision === 'APPROVED'
          ? `Approved and updated ${req.userName}'s Firestore profile (${req.fieldName} → "${req.requestedValue}").`
          : `Rejected request for ${req.userName} and sent notification.`
      );
      setSelected(null);
      setRejectReason('');
      load();
    } catch (err: any) {
      setErrMsg(err?.message || 'Unable to process request.');
    }
  };

  return (
    <DashboardLayout
      title="Profile Change Requests"
      subtitle="Verify and apply Teacher & Student profile updates in your college (College Admin requests route to Official Owner)"
    >
      <div className="space-y-4">
        {statusMsg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">{statusMsg}</div>}
        {errMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">{errMsg}</div>}
        {requests.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            No Student or Teacher profile change requests submitted for your college yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              {requests.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setSelected(r)}
                  className={`bg-white p-4 rounded-xl border cursor-pointer space-y-1.5 text-xs ${
                    selected?.id === r.id ? 'border-campus-700 ring-2 ring-campus-100' : 'border-slate-200 hover:border-campus-400'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserCheck size={15} className="text-campus-700" />
                      <span className="font-extrabold text-sm text-slate-900">{r.userName}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{r.userRole}</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      r.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : r.status === 'REJECTED' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                    }`}>
                      {r.status}
                    </span>
                  </div>
                  <p className="text-slate-600">{r.userEmail} • {r.collegeName || r.collegeId}</p>
                  <p className="text-slate-800">
                    <strong>{r.fieldName}:</strong> "{r.previousValue}" → <strong>"{r.requestedValue}"</strong>
                  </p>
                  <p className="text-[11px] text-slate-500">Explanation: {r.reason || 'None provided'}</p>
                  <p className="text-[10px] text-slate-400">Requested: {formatDateTimeIst(r.createdAt)}</p>
                </div>
              ))}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 h-fit space-y-3 text-xs">
              {!selected ? (
                <p className="text-slate-500 text-center py-8">Select any request card to inspect old vs requested values and approve or reject.</p>
              ) : (
                <>
                  <h4 className="text-sm font-extrabold text-slate-900">View Profile Request</h4>
                  <div className="space-y-1 text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <p><strong>Requester:</strong> {selected.userName}</p>
                    <p><strong>Email:</strong> {selected.userEmail || 'N/A'}</p>
                    <p><strong>Role:</strong> {selected.userRole}</p>
                    <p><strong>College:</strong> {selected.collegeName || selected.collegeId}</p>
                    <p><strong>Requested Field:</strong> {selected.fieldName}</p>
                    <p><strong>Existing Value:</strong> {selected.previousValue}</p>
                    <p><strong>Requested New Value:</strong> {selected.requestedValue}</p>
                    <p><strong>Explanation:</strong> {selected.reason || 'None'}</p>
                    <p><strong>Request Date:</strong> {formatDateTimeIst(selected.createdAt)}</p>
                    <p><strong>Status:</strong> {selected.status}</p>
                    {selected.rejectionReason && <p className="text-red-600"><strong>Rejection Reason:</strong> {selected.rejectionReason}</p>}
                  </div>
                  {selected.status === 'PENDING' && (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        placeholder="Rejection reason (required if rejecting)"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleDecision(selected, 'APPROVED')}
                          className="flex-1 py-2 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          Approve &amp; Apply
                        </button>
                        <button
                          onClick={() => handleDecision(selected, 'REJECTED')}
                          className="flex-1 py-2 rounded-lg bg-red-600 text-white font-bold"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export function ExamAndIASchedulingPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [iaItems, setIaItems] = useState<IATimetableItem[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rooms, setRooms] = useState<Classroom[]>([]);
  const [facultyUsers, setFacultyUsers] = useState<User[]>([]);
  const [form, setForm] = useState({ iaName: 'IA-1', subjectCode: '', date: '', timeSlot: '09:30 AM - 11:00 AM', roomNo: '101' });

  const load = () => {
    fetchCollection<IATimetableItem>(COLLECTIONS.IA_TIMETABLES, collegeId).then(setIaItems);
    fetchCollection<Exam>(COLLECTIONS.EXAMS, collegeId).then(setExams);
    fetchCollection<Subject>(COLLECTIONS.SUBJECTS, collegeId).then(setSubjects);
    fetchCollection<Classroom>(COLLECTIONS.CLASSROOMS, collegeId).then(setRooms);
    fetchCollection<User>(COLLECTIONS.USERS, collegeId).then((u) =>
      setFacultyUsers(u.filter((x) => x.role === 'TEACHER'))
    );
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleAddIa = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `IA_${Date.now()}`;
    const sub = subjects.find((s) => (s.code || s.subjectCode) === form.subjectCode);
    await saveDocument(COLLECTIONS.IA_TIMETABLES, id, {
      id,
      collegeId,
      departmentId: currentUser?.departmentId || 'DEP_1791378689578',
      semester: sub?.semester || 7,
      iaName: form.iaName,
      subjectCode: form.subjectCode.toUpperCase(),
      subjectName: sub?.name || sub?.subjectName || form.subjectCode,
      date: form.date,
      timeSlot: form.timeSlot,
      roomNo: form.roomNo,
    });
    setForm({ ...form, subjectCode: '', date: '' });
    load();
  };

  return (
    <DashboardLayout title="Exam & Internal Assessment Scheduling" subtitle="Manage IA-1/2/3 & SEE Schedules with AI Auto-Scheduling">
      <div className="space-y-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock size={16} className="text-campus-700" /> Internal Assessment (IA) Scheduler
            </h3>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  const gen = generateIaTimetable(collegeId, 'DEP_1791378689578', 7, 'IA-1', subjects);
                  await batchSaveDocuments(COLLECTIONS.IA_TIMETABLES, gen.map((g) => ({ id: g.id, data: g })));
                  load();
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold"
              >
                Auto-Generate IA-1 (Sem 7)
              </button>
              <button
                onClick={async () => {
                  const gen = generateExamTimetable(collegeId, subjects, rooms, facultyUsers, '2026-12-15');
                  await batchSaveDocuments(COLLECTIONS.EXAMS, gen.map((g) => ({ id: g.id, data: g })));
                  load();
                }}
                className="px-3 py-1.5 rounded-lg bg-campus-700 text-white text-xs font-bold"
              >
                Auto-Generate SEE Exams
              </button>
            </div>
          </div>

          <form onSubmit={handleAddIa} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <select
              value={form.iaName}
              onChange={(e) => setForm({ ...form, iaName: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="IA-1">IA-1</option>
              <option value="IA-2">IA-2</option>
              <option value="IA-3">IA-3</option>
            </select>
            <input
              type="text"
              placeholder="Subject Code *"
              value={form.subjectCode}
              onChange={(e) => setForm({ ...form, subjectCode: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
            <input
              type="text"
              placeholder="Time Slot"
              value={form.timeSlot}
              onChange={(e) => setForm({ ...form, timeSlot: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Room No"
              value={form.roomNo}
              onChange={(e) => setForm({ ...form, roomNo: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button type="submit" className="px-3 py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">
              + Schedule IA
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs">
            {iaItems.map((it) => (
              <div key={it.id} className="py-2.5 flex justify-between">
                <span>
                  <strong className="text-campus-800">{it.iaName}</strong> • {it.subjectName} ({it.subjectCode})
                </span>
                <span className="text-slate-600">{it.date} | {it.timeSlot} | Room {it.roomNo}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Published SEE / University Exams ({exams.length})</h3>
          <div className="divide-y divide-slate-100 text-xs">
            {exams.map((ex) => (
              <div key={ex.id} className="py-2.5 flex justify-between">
                <span>
                  <strong>{ex.subjectName}</strong> ({ex.subjectCode}) — Sem {ex.semester}
                </span>
                <span className="text-slate-600">
                  {ex.date} | {ex.startTime}-{ex.endTime} | Hall {ex.hallNumber}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function AdminReportsPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [raw, setRaw] = useState<{
    fac: Faculty[];
    stu: Student[];
    cr: Classroom[];
    lab: Classroom[];
    assign: any[];
    tt: Timetable[];
    att: AttendanceRecord[];
    depts: any[];
    sessions: ClassSession[];
  }>({ fac: [], stu: [], cr: [], lab: [], assign: [], tt: [], att: [], depts: [], sessions: [] });
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadReports = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [fac, stu, cr, lab, assign, tt, att, depts, sessions] = await Promise.all([
        fetchCollection<Faculty>(COLLECTIONS.FACULTY, collegeId),
        fetchCollection<Student>(COLLECTIONS.STUDENTS, collegeId),
        fetchCollection<Classroom>(COLLECTIONS.CLASSROOMS, collegeId),
        fetchCollection<Classroom>(COLLECTIONS.LABORATORIES, collegeId),
        fetchCollection<any>(COLLECTIONS.CLASS_ASSIGNMENTS, collegeId),
        fetchCollection<Timetable>(COLLECTIONS.TIMETABLES, collegeId),
        fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId),
        fetchCollection<any>(COLLECTIONS.DEPARTMENTS, collegeId),
        fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId),
      ]);
      setRaw({ fac, stu, cr, lab, assign, tt, att, depts, sessions });
      setLastUpdated(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load institutional report data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [collegeId]);

  const byDept = <T extends { departmentId?: string }>(list: T[]) =>
    deptFilter === 'ALL' ? list : list.filter((x) => !x.departmentId || x.departmentId === deptFilter);

  const attFiltered = raw.att.filter((a) => {
    if (deptFilter !== 'ALL' && a.departmentId && a.departmentId !== deptFilter) return false;
    const d = (a.date || '').slice(0, 10);
    if (startDate && d && d < startDate) return false;
    if (endDate && d && d > endDate) return false;
    return true;
  });

  const m = {
    fac: byDept(raw.fac).length,
    stu: byDept(raw.stu).length,
    cr: raw.cr.length,
    lab: raw.lab.length,
    assign: byDept(raw.assign).length,
    tt: byDept(raw.tt).length,
    att: attFiltered.length,
    sessions: byDept(raw.sessions).length,
  };

  const cName = formatCollegeName(currentUser?.collegeName);
  const lines = [
    `INSTITUTIONAL AUDIT & SCHEDULING REPORT`,
    `========================================`,
    `Institution: ${cName}`,
    `Tenant College ID: ${collegeId}`,
    `Department Filter: ${deptFilter === 'ALL' ? 'All Departments' : deptFilter}`,
    `Date Window: ${startDate || 'Start'} to ${endDate || 'Present'}`,
    `Refreshed At (IST): ${lastUpdated || 'Live'}`,
    ``,
    `1. FACULTY METRICS: ${m.fac} Registered Faculty Members`,
    `2. STUDENT ENROLLMENT: ${m.stu} Enrolled Students | ${m.att} Attendance Entries`,
    `3. PHYSICAL INFRASTRUCTURE: ${m.cr} Classrooms + ${m.lab} Laboratories = ${m.cr + m.lab} Venues`,
    `4. SCHEDULING & CURRICULUM: ${m.assign} Course Mappings | ${m.tt} Published Timetables | ${m.sessions} Timetable Sessions`,
  ];

  return (
    <DashboardLayout title="Institutional Reports & Analytics" subtitle="On-demand Firestore institutional audit summary with department/date filters & PDF export">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Institutional Audit Summary</h3>
            <p className="text-[11px] text-slate-500">
              {loading ? 'Refreshing metrics from Firestore...' : `Last refreshed: ${lastUpdated || 'Just now'} IST (Click Refresh after updates)`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={loadReports}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw size={14} /> Refresh Metrics
            </button>
            <button
              onClick={() => exportAuditReportPdf(lines, cName)}
              className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download size={14} /> Export Audit Report PDF
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">{errorMsg}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Department Filter</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            >
              <option value="ALL">All Departments</option>
              {raw.depts.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {d.name || d.departmentName || d.id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Attendance Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Attendance End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Faculty', val: m.fac, max: 50 },
            { label: 'Total Students', val: m.stu, max: 300 },
            { label: 'Learning Venues', val: m.cr + m.lab, max: 40 },
            { label: 'Course Mappings', val: m.assign, max: 40 },
            { label: 'Timetables', val: m.tt, max: 20 },
            { label: 'Class Sessions', val: m.sessions, max: 120 },
          ].map((b) => (
            <div key={b.label} className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs text-slate-500">{b.label}</div>
              <div className="text-2xl font-extrabold text-campus-800 mt-1">{b.val}</div>
              <div className="h-1.5 bg-slate-200 rounded-full mt-2 overflow-hidden">
                <div className="h-full bg-campus-700" style={{ width: `${Math.min(100, (b.val * 100) / b.max)}%` }} />
              </div>
            </div>
          ))}
        </div>

        <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono whitespace-pre-wrap">
          {lines.join('\n')}
        </pre>
      </div>
    </DashboardLayout>
  );
}

export function NotificationBroadcastPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [role, setRole] = useState('ALL');
  const [history, setHistory] = useState<NotificationItem[]>([]);

  const load = () => {
    fetchCollection<NotificationItem>(COLLECTIONS.NOTIFICATIONS, collegeId).then((l) =>
      setHistory(l.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)))
    );
  };
  useEffect(() => {
    load();
  }, [collegeId]);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `NOTIF_${Date.now()}`;
    await saveDocument(COLLECTIONS.NOTIFICATIONS, id, {
      id,
      collegeId,
      title: title.trim(),
      message: message.trim(),
      type: 'ANNOUNCEMENT',
      recipientRole: role,
      timestamp: String(Date.now()),
      createdAt: Date.now(),
    });
    setTitle('');
    setMessage('');
    load();
  };

  return (
    <DashboardLayout title="Notifications & Broadcasts" subtitle="Send institutional announcements synced to Android & Web">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleBroadcast} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Send size={15} className="text-campus-700" /> Dispatch Broadcast
          </h3>
          <input
            type="text"
            placeholder="Announcement Title *"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Campus Users</option>
            <option value="TEACHER">Faculty Only</option>
            <option value="STUDENT">Students Only</option>
          </select>
          <textarea
            rows={4}
            placeholder="Announcement details..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            required
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">
            Broadcast Now
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bell size={15} className="text-campus-700" /> Recent Broadcasts ({history.length})
          </h3>
          <div className="space-y-2.5">
            {history.map((n) => (
              <div key={n.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex justify-between">
                  <span className="font-bold text-xs text-slate-900">{n.title}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-blue-100 text-campus-800 font-bold">
                    {n.recipientRole || 'ALL'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function DataReconciliationPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [report, setReport] = useState<{ label: string; count: number; status: string }[]>([]);

  const verify = async () => {
    const cols = [
      { label: 'Faculty Master', col: COLLECTIONS.FACULTY },
      { label: 'Students Master', col: COLLECTIONS.STUDENTS },
      { label: 'Subjects', col: COLLECTIONS.SUBJECTS },
      { label: 'Class Assignments', col: COLLECTIONS.CLASS_ASSIGNMENTS },
      { label: 'Class Sessions', col: COLLECTIONS.CLASS_SESSIONS },
      { label: 'Published Timetables', col: COLLECTIONS.TIMETABLES },
      { label: 'Attendance Records', col: COLLECTIONS.ATTENDANCE },
      { label: 'Leave Requests', col: COLLECTIONS.LEAVE_REQUESTS },
    ];
    const res = await Promise.all(
      cols.map(async (c) => {
        const items = await fetchCollection(c.col, collegeId);
        return { label: c.label, count: items.length, status: items.length > 0 ? 'VERIFIED' : 'EMPTY' };
      })
    );
    setReport(res);
  };

  useEffect(() => {
    verify();
  }, [collegeId]);

  return (
    <DashboardLayout title="Master Data Verification & Integrity" subtitle={`Read-only audit for tenant ${collegeId}`}>
      <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Firestore Collection Integrity Report</h3>
          <button onClick={verify} className="px-3 py-1.5 rounded-lg bg-campus-700 text-white text-xs font-bold">
            Re-Verify Now
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {report.map((r) => (
            <div key={r.label} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">{r.label}</span>
              <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> {r.count} docs ({r.status})
              </span>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function AdminRegistrationRequestsPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || '';
  const [requests, setRequests] = useState<UserRegistrationRequest[]>([]);
  const [tab, setTab] = useState<'PENDING_TEACHERS' | 'PENDING_STUDENTS' | 'APPROVED' | 'REJECTED'>('PENDING_TEACHERS');
  const [selected, setSelected] = useState<UserRegistrationRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!collegeId) return;
    setLoading(true);
    try {
      const list = await fetchRegistrationRequestsForAdmin(collegeId);
      setRequests(list);
    } catch (err: any) {
      setErrMsg(err?.message || 'Unable to load registration requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [collegeId]);

  const pendingTeachers = requests.filter(
    (r) =>
      (r.status || '').toUpperCase() === 'PENDING' &&
      (r.requestedRole || r.role || '').toUpperCase() === 'TEACHER'
  );
  const pendingStudents = requests.filter(
    (r) =>
      (r.status || '').toUpperCase() === 'PENDING' &&
      (r.requestedRole || r.role || '').toUpperCase() === 'STUDENT'
  );
  const approvedUsers = requests.filter((r) => (r.status || '').toUpperCase() === 'APPROVED');
  const rejectedUsers = requests.filter((r) => (r.status || '').toUpperCase() === 'REJECTED');

  const visibleList =
    tab === 'PENDING_TEACHERS'
      ? pendingTeachers
      : tab === 'PENDING_STUDENTS'
      ? pendingStudents
      : tab === 'APPROVED'
      ? approvedUsers
      : rejectedUsers;

  const handleDecision = async (req: UserRegistrationRequest, decision: 'APPROVED' | 'REJECTED') => {
    if (!currentUser) return;
    setErrMsg('');
    setStatusMsg('');
    if (decision === 'REJECTED' && !rejectReason.trim()) {
      setErrMsg('Please enter a rejection reason before rejecting.');
      return;
    }
    setBusy(true);
    try {
      await reviewRegistrationRequest({
        request: req,
        decision,
        rejectionReason: rejectReason,
        adminUser: currentUser,
      });
      setStatusMsg(
        decision === 'APPROVED'
          ? `Approved ${req.fullName || req.name} (${req.requestedRole}). User notified and granted dashboard access.`
          : `Rejected registration for ${req.fullName || req.name}. User notified and kept blocked.`
      );
      setSelected(null);
      setRejectReason('');
      await load();
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to save registration decision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardLayout
      title="User Registration Requests"
      subtitle="Approve or reject Teacher and Student onboarding registrations within your college"
    >
      <div className="space-y-4">
        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
            {errMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'PENDING_TEACHERS', label: `Pending Teachers (${pendingTeachers.length})` },
              { key: 'PENDING_STUDENTS', label: `Pending Students (${pendingStudents.length})` },
              { key: 'APPROVED', label: `Approved Users (${approvedUsers.length})` },
              { key: 'REJECTED', label: `Rejected Users (${rejectedUsers.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setSelected(null);
                setRejectReason('');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                tab === t.key
                  ? 'bg-campus-700 text-white border-campus-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-campus-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            Loading college registration requests...
          </div>
        ) : visibleList.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            No registration requests in this tab right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              {visibleList.map((r) => {
                const roleLabel = (r.requestedRole || r.role || '').toUpperCase();
                const isPending = (r.status || '').toUpperCase() === 'PENDING';
                return (
                  <div
                    key={r.id}
                    onClick={() => setSelected(r)}
                    className={`bg-white p-4 rounded-xl border cursor-pointer space-y-1.5 text-xs transition-all ${
                      selected?.id === r.id
                        ? 'border-campus-700 ring-2 ring-campus-200'
                        : 'border-slate-200 hover:border-campus-400'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserCheck size={15} className="text-campus-700" />
                        <span className="font-extrabold text-sm text-slate-900">{r.fullName || r.name}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">
                          {roleLabel}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          r.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'REJECTED'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      {r.email} • {r.collegeName || r.collegeId} • Dept: {r.departmentName || r.departmentId}
                    </p>
                    <p className="text-slate-700">
                      {roleLabel === 'STUDENT'
                        ? `USN: ${r.usn || '—'} • ${r.semester || `Sem ${r.semesterNumber || 1}`} • Sec ${r.section || 'A'} (${r.batch || 'ALL'})`
                        : `Employee ID: ${r.employeeId || '—'} • Subject: ${r.subjectName || '—'} • ${r.designation || 'Faculty'}`}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-slate-400">
                        Registered: {formatDateTimeIst(r.createdAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(r);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]"
                        >
                          View Details
                        </button>
                        {isPending && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDecision(r, 'APPROVED');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px]"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 h-fit space-y-3 text-xs">
              {!selected ? (
                <p className="text-slate-500 text-center py-8">
                  Select any registration card or click View Details to inspect credentials and approve or reject.
                </p>
              ) : (
                <>
                  <h4 className="text-sm font-extrabold text-slate-900">Registration Details</h4>
                  <div className="space-y-1.5 text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <p><strong>Full Name:</strong> {selected.fullName || selected.name}</p>
                    <p><strong>Email:</strong> {selected.email}</p>
                    <p><strong>Phone:</strong> {selected.phone || 'Not provided'}</p>
                    <p><strong>Requested Role:</strong> {selected.requestedRole || selected.role}</p>
                    <p><strong>College:</strong> {selected.collegeName || selected.collegeId}</p>
                    <p><strong>Department:</strong> {selected.departmentName || selected.departmentId}</p>
                    {(selected.requestedRole || selected.role) === 'STUDENT' ? (
                      <>
                        <p><strong>USN / Student ID:</strong> {selected.usn || '—'}</p>
                        <p><strong>Semester &amp; Section:</strong> {selected.semester || `Semester ${selected.semesterNumber || 1}`} • Section {selected.section || 'A'}</p>
                        <p><strong>Lab Batch:</strong> {selected.batch || 'ALL'}</p>
                      </>
                    ) : (
                      <>
                        <p><strong>Employee ID:</strong> {selected.employeeId || '—'}</p>
                        <p><strong>Primary Subject:</strong> {selected.subjectName || '—'}</p>
                        <p><strong>Designation:</strong> {selected.designation || 'Faculty'}</p>
                        <p><strong>Qualification:</strong> {selected.qualification || '—'}</p>
                      </>
                    )}
                    <p><strong>Registration Date:</strong> {formatDateTimeIst(selected.createdAt)}</p>
                    <p><strong>Current Status:</strong> {selected.status}</p>
                    {selected.rejectionReason && (
                      <p className="text-red-600">
                        <strong>Rejection Reason:</strong> {selected.rejectionReason}
                      </p>
                    )}
                  </div>

                  {(selected.status || '').toUpperCase() === 'PENDING' && (
                    <div className="space-y-2.5 pt-1">
                      <input
                        type="text"
                        placeholder="Rejection reason (required if rejecting)"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(selected, 'APPROVED')}
                          className="flex-1 py-2 rounded-lg bg-emerald-600 text-white font-bold disabled:opacity-60"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecision(selected, 'REJECTED')}
                          className="flex-1 py-2 rounded-lg bg-red-600 text-white font-bold disabled:opacity-60"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
