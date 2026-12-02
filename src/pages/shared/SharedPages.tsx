import React, { useEffect, useState } from 'react';
import { Bell, HelpCircle, MessageSquare, Send, Settings, Sparkles, UserCheck } from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { answerChatbotQuery } from '../../engine/academicEngines';
import { fetchCollection, saveDocument } from '../../services/firestoreService';
import {
  AttendanceRecord,
  ClassSession,
  DiscussionPost,
  Exam,
  LeaveRequest,
  NotificationItem,
  ProfileChangeRequest,
  ReminderItem,
  Student,
} from '../../types/models';
import { DashboardLayout } from '../../components/Layout';

export function AiAssistantPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<{ sender: 'USER' | 'AI'; text: string }[]>([
    {
      sender: 'AI',
      text: `Hello ${currentUser?.name || 'User'}! Ask me "What is my next class?", "What is my timetable today?", "What is my teaching workload?", or "Check my leave status".`,
    },
  ]);

  const [ctxData, setCtxData] = useState<{
    sessions: ClassSession[];
    leaves: LeaveRequest[];
    students: Student[];
    exams: Exam[];
    attendance: AttendanceRecord[];
  }>({ sessions: [], leaves: [], students: [], exams: [], attendance: [] });

  useEffect(() => {
    Promise.all([
      fetchCollection<ClassSession>(COLLECTIONS.CLASS_SESSIONS, collegeId),
      fetchCollection<LeaveRequest>(COLLECTIONS.LEAVE_REQUESTS, collegeId),
      fetchCollection<Student>(COLLECTIONS.STUDENTS, collegeId),
      fetchCollection<Exam>(COLLECTIONS.EXAMS, collegeId),
      fetchCollection<AttendanceRecord>(COLLECTIONS.ATTENDANCE, collegeId),
    ]).then(([sessions, leaves, students, exams, attendance]) =>
      setCtxData({ sessions, leaves, students, exams, attendance })
    );
  }, [collegeId]);

  const ask = (qText: string) => {
    if (!qText.trim() || !currentUser) return;
    const reply = answerChatbotQuery(
      qText,
      currentUser,
      ctxData.sessions,
      ctxData.leaves,
      ctxData.students,
      ctxData.exams,
      ctxData.attendance
    );
    setMessages((m) => [...m, { sender: 'USER', text: qText }, { sender: 'AI', text: reply }]);
    setInput('');
  };

  return (
    <DashboardLayout title="AI Academic Assistant" subtitle="Real-time schedule, next-class, workload, and leave query engine">
      <div className="bg-white rounded-2xl border border-slate-200 flex flex-col h-[70vh]">
        <div className="p-3 border-b border-slate-200 flex flex-wrap gap-2">
          {[
            'What is my next class?',
            'What is my timetable today?',
            'What is my teaching workload?',
            'Am I on approved leave?',
          ].map((preset) => (
            <button
              key={preset}
              onClick={() => ask(preset)}
              className="px-3 py-1 rounded-full bg-campus-50 text-campus-800 text-xs font-semibold hover:bg-campus-100"
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.sender === 'USER' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-xl rounded-2xl px-4 py-2.5 text-xs whitespace-pre-wrap ${
                  m.sender === 'USER'
                    ? 'bg-campus-700 text-white'
                    : 'bg-slate-100 text-slate-900 border border-slate-200'
                }`}
              >
                {m.sender === 'AI' && (
                  <div className="flex items-center gap-1 font-bold text-campus-800 mb-1">
                    <Sparkles size={12} /> CampusSchedulerAI Assistant
                  </div>
                )}
                {m.text}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="p-3 border-t border-slate-200 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about your next class, schedule, workload, or exams..."
            className="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-xl outline-none"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold flex items-center gap-1">
            <Send size={14} /> Ask
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}

export function NotificationsPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('');

  const load = () => {
    fetchCollection<NotificationItem>(COLLECTIONS.NOTIFICATIONS, collegeId).then((l) =>
      setNotifs(l.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)))
    );
    fetchCollection<ReminderItem>(COLLECTIONS.REMINDERS).then((r) =>
      setReminders(r.filter((x) => x.userUid === currentUser?.uid))
    );
  };
  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

  return (
    <DashboardLayout title="Notifications & Personal Reminders" subtitle="Institutional announcements & personal task reminders">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Bell size={16} className="text-campus-700" /> Announcements ({notifs.length})
          </h3>
          {notifs.map((n) => (
            <div key={n.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex justify-between">
                <span className="font-bold text-xs text-slate-900">{n.title}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-campus-800 font-bold">{n.type}</span>
              </div>
              <p className="text-xs text-slate-600 mt-1">{n.message}</p>
            </div>
          ))}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900">Personal Reminders</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!currentUser) return;
              const id = `REM_${Date.now()}`;
              await saveDocument(COLLECTIONS.REMINDERS, id, {
                id,
                collegeId,
                userUid: currentUser.uid,
                title: remTitle.trim(),
                dateTime: remTime,
                completed: false,
              });
              setRemTitle('');
              setRemTime('');
              load();
            }}
            className="space-y-2"
          >
            <input type="text" placeholder="Reminder title" value={remTitle} onChange={(e) => setRemTitle(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
            <input type="datetime-local" value={remTime} onChange={(e) => setRemTime(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
            <button type="submit" className="w-full py-2 rounded-lg bg-campus-700 text-white text-xs font-bold">Add Reminder</button>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {reminders.map((r) => (
              <div key={r.id} className="py-2">
                <p className="font-bold">{r.title}</p>
                <p className="text-[11px] text-slate-500">{r.dateTime}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function DiscussionForumPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [posts, setPosts] = useState<DiscussionPost[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const load = () => fetchCollection<DiscussionPost>(COLLECTIONS.DISCUSSION_POSTS, collegeId).then(setPosts);
  useEffect(() => {
    load();
  }, [collegeId]);

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const id = `POST_${Date.now()}`;
    await saveDocument(COLLECTIONS.DISCUSSION_POSTS, id, {
      id,
      postId: id,
      collegeId,
      authorUid: currentUser.uid,
      authorName: currentUser.name,
      authorRole: currentUser.role,
      title: title.trim(),
      content: content.trim(),
      createdAt: Date.now(),
    });
    setTitle('');
    setContent('');
    load();
  };

  return (
    <DashboardLayout title="Campus Discussion Forum" subtitle="Academic Q&A across Faculty and Students">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handlePost} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <MessageSquare size={15} className="text-campus-700" /> Start Topic
          </h3>
          <input type="text" placeholder="Topic Title *" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <textarea rows={4} placeholder="Question or discussion..." value={content} onChange={(e) => setContent(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">Publish Topic</button>
        </form>

        <div className="lg:col-span-2 space-y-3">
          {posts.map((p, i) => (
            <div key={p.id || i} className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex justify-between">
                <h4 className="font-bold text-sm text-slate-900">{p.title}</h4>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 font-bold">{p.authorName} ({p.authorRole})</span>
              </div>
              <p className="text-xs text-slate-600 mt-1.5">{p.content}</p>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function SettingsAndProfilePage() {
  const { currentUser, sendResetEmail } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);
  const [fieldName, setFieldName] = useState('Display Name');
  const [requestedValue, setRequestedValue] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    fetchCollection<ProfileChangeRequest>(COLLECTIONS.PROFILE_CHANGE_REQUESTS, collegeId).then((l) =>
      setRequests(l.filter((r) => r.userUid === currentUser?.uid))
    );
  };
  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

  const submitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const id = `PCR_${Date.now()}`;
    await saveDocument(COLLECTIONS.PROFILE_CHANGE_REQUESTS, id, {
      id,
      collegeId,
      userUid: currentUser.uid,
      userName: currentUser.name,
      userRole: currentUser.role,
      fieldName,
      previousValue:
        fieldName === 'Display Name'
          ? currentUser.name
          : fieldName === 'Contact Phone Number'
          ? currentUser.phone || 'N/A'
          : `${currentUser.semester || ''} ${currentUser.sectionId || ''}`,
      requestedValue: requestedValue.trim(),
      reason: reason.trim(),
      status: 'PENDING',
      createdAt: Date.now(),
    });
    setRequestedValue('');
    setReason('');
    setMsg('Profile change request submitted for Admin approval.');
    load();
  };

  return (
    <DashboardLayout title="Profile, Requests & Settings" subtitle="Manage your account security and profile change requests">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Settings size={16} className="text-campus-700" /> Authenticated Account Identity
          </h3>
          <div className="text-xs space-y-1.5 text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <p><strong>Name:</strong> {currentUser?.name}</p>
            <p><strong>Email:</strong> {currentUser?.email}</p>
            <p><strong>Firebase UID:</strong> <code className="bg-white px-1 rounded">{currentUser?.uid}</code></p>
            <p><strong>Role:</strong> {currentUser?.role}</p>
            <p><strong>College:</strong> {currentUser?.collegeName} ({currentUser?.collegeId})</p>
            {currentUser?.usn && <p><strong>USN:</strong> {currentUser.usn}</p>}
            {currentUser?.designation && <p><strong>Designation:</strong> {currentUser.designation}</p>}
          </div>
          <button
            onClick={async () => {
              if (currentUser?.email) {
                await sendResetEmail(currentUser.email);
                setMsg(`Password reset email sent to ${currentUser.email}.`);
              }
            }}
            className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold"
          >
            Send Password Reset Link
          </button>
          {msg && <p className="text-xs text-emerald-700 font-semibold">{msg}</p>}
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserCheck size={16} className="text-campus-700" /> Request Profile / Academic Update
          </h3>
          <form onSubmit={submitChangeRequest} className="space-y-2.5">
            <select value={fieldName} onChange={(e) => setFieldName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
              <option value="Display Name">Display Name</option>
              <option value="Contact Phone Number">Contact Phone Number</option>
              <option value="Academic Progression (Semester & Section)">Academic Progression (Semester & Section)</option>
              <option value="Profile Photo Link">Profile Photo Link</option>
            </select>
            <input type="text" placeholder="Requested New Value *" value={requestedValue} onChange={(e) => setRequestedValue(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
            <input type="text" placeholder="Reason for change *" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" required />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-campus-700 text-white text-xs font-bold">Submit Change Request</button>
          </form>

          <div className="divide-y divide-slate-100 text-xs">
            {requests.map((r) => (
              <div key={r.id} className="py-2 flex justify-between">
                <span>{r.fieldName}: {r.requestedValue}</span>
                <span className="font-bold text-campus-700">{r.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function HelpCenterPage() {
  return (
    <DashboardLayout title="Help Center & System Documentation" subtitle="CampusSchedulerAI Unified Android + Web ERP Guide">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4 text-xs text-slate-700 leading-relaxed">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <HelpCircle size={16} className="text-campus-700" /> Platform Synchronization & Guidelines
        </h3>
        <p>
          <strong>1. Unified Login & Firebase Auth:</strong> Both CampusSchedulerAI Android App and Website authenticate against the same Firebase project (<code>campusschedulerai-pro</code>). Sign in with your registered email and password on either platform.
        </p>
        <p>
          <strong>2. Genetic Timetable Rules:</strong> Theory periods run Monday–Friday (8 periods, 08:20 AM – 04:10 PM) with optional Saturday half-day (Periods 1–5). Two-hour laboratories occupy continuous non-break-crossing pairs (P2-P3, P4-P5, P6-P7, P7-P8) and support parallel B1/B2 batch rotation.
        </p>
        <p>
          <strong>3. Official Exports:</strong> All timetable screens support A4 Landscape PDF downloads with verified VTU/AICTE institutional headers and 2-sheet Excel (<code>.xlsx</code>) workbooks.
        </p>
      </div>
    </DashboardLayout>
  );
}
