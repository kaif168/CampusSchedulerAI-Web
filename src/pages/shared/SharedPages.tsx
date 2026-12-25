import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  MessageSquare,
  Monitor,
  Moon,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { COLLECTIONS } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { ThemeMode, useTheme } from '../../context/ThemeContext';
import { answerChatbotQuery } from '../../engine/academicEngines';
import { fetchCollection, fetchCollectionWhere, saveDocument } from '../../services/firestoreService';
import {
  fetchUserNotifications,
  formatDateTimeIst,
  HydratedNotification,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeUserNotifications,
  submitProfileChangeRequest,
} from '../../services/platformService';
import {
  AttendanceRecord,
  ClassSession,
  DiscussionPost,
  Exam,
  LeaveRequest,
  ProfileChangeRequest,
  ReminderItem,
  Section,
  Semester,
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
  const navigate = useNavigate();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const [notifs, setNotifs] = useState<HydratedNotification[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'IMPORTANT'>('ALL');
  const [selectedNotif, setSelectedNotif] = useState<HydratedNotification | null>(null);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [notifSuccess, setNotifSuccess] = useState('');

  const load = async () => {
    if (!currentUser) return;
    setLoading(true);
    setNotifError('');
    try {
      const [nList, remList] = await Promise.all([
        fetchUserNotifications(currentUser),
        fetchCollectionWhere<ReminderItem>(COLLECTIONS.REMINDERS, 'userUid', currentUser.uid).catch(
          () => [] as ReminderItem[]
        ),
      ]);
      setNotifs(nList);
      setReminders(remList.filter((x) => x.userUid === currentUser.uid));
    } catch (err: any) {
      setNotifError(err?.message || 'Unable to load notifications from Firestore.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser) return;
    setLoading(true);
    setNotifError('');
    const unsub = subscribeUserNotifications(
      currentUser,
      (list) => {
        setNotifs(list);
        setLoading(false);
      },
      (err) => {
        setNotifError(err?.message || 'Failed to sync notifications from Firestore.');
        setLoading(false);
      }
    );
    fetchCollectionWhere<ReminderItem>(COLLECTIONS.REMINDERS, 'userUid', currentUser.uid)
      .then((remList) => setReminders(remList.filter((x) => x.userUid === currentUser.uid)))
      .catch(() => {});
    return () => unsub();
  }, [collegeId, currentUser?.uid]);

  const persistSingleRead = async (item: HydratedNotification) => {
    if (!currentUser || item.isRead) return;
    setNotifError('');
    setNotifSuccess('');
    setMarkingId(item.id);
    try {
      await markNotificationRead(currentUser.uid, item);
      setNotifs((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setSelectedNotif((prev) => (prev && prev.id === item.id ? { ...prev, isRead: true } : prev));
      setNotifSuccess('Marked as Read and persisted to Firestore.');
    } catch (err: any) {
      setNotifError(err?.message || 'Could not persist read state. Please retry.');
    } finally {
      setMarkingId(null);
    }
  };

  const openAnnouncement = async (item: HydratedNotification) => {
    setSelectedNotif(item);
    if (!item.isRead) {
      await persistSingleRead(item);
    }
  };

  const handleMarkAllRead = async () => {
    if (!currentUser) return;
    setNotifError('');
    setNotifSuccess('');
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(currentUser.uid, notifs);
      setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setSelectedNotif((prev) => (prev ? { ...prev, isRead: true } : prev));
      setNotifSuccess('All unread notifications marked as Read.');
    } catch (err: any) {
      setNotifError(err?.message || 'Could not mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const resolveDestinationRoute = (item: HydratedNotification): string | null => {
    if (item.targetRoute) return item.targetRoute;
    const t = `${item.type || ''} ${item.title || ''}`.toLowerCase();
    const role = (currentUser?.role || '').toUpperCase();
    if (t.includes('profile')) {
      if (role === 'OFFICIAL_OWNER') return '/owner/profile-requests';
      if ((t.includes('request:') || t.includes('submitted')) && (role === 'COLLEGE_ADMIN' || role === 'ADMIN' || role === 'HOD')) {
        return '/admin/profile-requests';
      }
      return '/settings';
    }
    if (t.includes('feedback')) {
      if (role === 'OFFICIAL_OWNER') return '/owner/feedback';
      if ((t.includes('new ') || t.includes('escalated')) && (role === 'COLLEGE_ADMIN' || role === 'ADMIN' || role === 'HOD')) {
        return '/admin/feedback';
      }
      return '/feedback';
    }
    if (t.includes('registration') && (role === 'COLLEGE_ADMIN' || role === 'ADMIN' || role === 'HOD')) {
      return '/admin/registrations';
    }
    return null;
  };

  const unreadCount = notifs.filter((n) => !n.isRead).length;
  const filteredNotifs = notifs.filter((n) => {
    if (filter === 'UNREAD') return !n.isRead;
    if (filter === 'IMPORTANT') {
      const cat = (n.category || n.type || '').toUpperCase();
      return cat === 'IMPORTANT' || cat === 'URGENT' || cat === 'CRITICAL';
    }
    return true;
  });

  const badgeStyle = (cat?: string) => {
    const c = (cat || '').toUpperCase();
    if (c === 'URGENT' || c === 'CRITICAL') {
      return 'bg-red-100 text-red-800 border-red-200';
    }
    if (c === 'IMPORTANT' || c === 'WARNING') {
      return 'bg-amber-100 text-amber-800 border-amber-200';
    }
    return 'bg-blue-50 text-campus-800 border-blue-200';
  };

  return (
    <DashboardLayout
      title="Notifications & Announcements"
      subtitle={`${unreadCount} unread • Synchronized across Website & Android (${notifs.length} total)`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Bell size={16} className="text-campus-700" /> Announcement &amp; Alert Inbox
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">
                  {unreadCount} Unread
                </span>
              )}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {(['ALL', 'UNREAD', 'IMPORTANT'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    filter === tab
                      ? 'bg-campus-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab === 'ALL' ? 'All History' : tab === 'UNREAD' ? `Unread (${unreadCount})` : 'Important & Urgent'}
                </button>
              ))}
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <CheckCheck size={13} /> {markingAll ? 'Saving...' : 'Mark All Read'}
                </button>
              )}
              <button
                type="button"
                onClick={load}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
          </div>

          {notifError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center justify-between gap-2">
              <span>{notifError}</span>
              <button type="button" onClick={() => setNotifError('')} className="text-red-500 hover:text-red-800">
                <X size={14} />
              </button>
            </div>
          )}
          {notifSuccess && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 flex items-center justify-between gap-2">
              <span>{notifSuccess}</span>
              <button type="button" onClick={() => setNotifSuccess('')} className="text-emerald-600 hover:text-emerald-800">
                <X size={13} />
              </button>
            </div>
          )}

          {loading ? (
            <p className="text-xs text-slate-500 py-8 text-center">Loading notification history...</p>
          ) : filteredNotifs.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
              No notifications match this filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredNotifs.map((n) => {
                const cat = (n.category || n.type || 'GENERAL').toUpperCase();
                return (
                  <div
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openAnnouncement(n)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openAnnouncement(n);
                      }
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer ${
                      n.isRead
                        ? 'border-slate-200 bg-white hover:bg-slate-50'
                        : 'border-campus-300 bg-campus-50/70 hover:bg-campus-50 shadow-sm'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {!n.isRead && (
                          <span className="w-2.5 h-2.5 rounded-full bg-campus-700 shrink-0" title="Unread" />
                        )}
                        <span className="font-bold text-xs sm:text-sm text-slate-900">{n.title}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${badgeStyle(cat)}`}>
                          {cat === 'URGENT' && <AlertTriangle size={10} className="inline mr-1" />}
                          {cat}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {formatDateTimeIst(n.resolvedCreatedAt)}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5 line-clamp-2 whitespace-pre-wrap">
                      {n.message}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>
                        From: {n.senderName || n.senderRole || 'Institution'} • Target: {n.recipientRole || 'ALL'}
                      </span>
                      <div className="flex items-center gap-2">
                        {!n.isRead ? (
                          <button
                            type="button"
                            disabled={markingId === n.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              persistSingleRead(n);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] disabled:opacity-50"
                          >
                            <Check size={11} />
                            {markingId === n.id ? 'Saving...' : 'Mark as Read'}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 size={12} /> Read
                          </span>
                        )}
                        <span className="text-campus-700 font-semibold">Open Details →</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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

      {/* Complete Announcement Reader Modal */}
      {selectedNotif && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-block text-[10px] px-2.5 py-0.5 rounded-full border font-bold ${badgeStyle(
                    selectedNotif.category || selectedNotif.type
                  )}`}
                >
                  {(selectedNotif.category || selectedNotif.type || 'ANNOUNCEMENT').toUpperCase()}
                </span>
                <h3 className="text-lg font-extrabold text-slate-900 mt-1.5">
                  {selectedNotif.title}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Published {formatDateTimeIst(selectedNotif.resolvedCreatedAt)} by{' '}
                  {selectedNotif.senderName || selectedNotif.senderRole || 'Administration'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotif(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[55vh] overflow-y-auto">
              {selectedNotif.message}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {selectedNotif.isRead ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 size={14} /> Read (Saved in Firestore)
                </span>
              ) : (
                <button
                  type="button"
                  disabled={markingId === selectedNotif.id}
                  onClick={() => persistSingleRead(selectedNotif)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check size={13} /> {markingId === selectedNotif.id ? 'Saving...' : 'Mark as Read'}
                </button>
              )}
              <div className="flex items-center gap-2">
                {resolveDestinationRoute(selectedNotif) && (
                  <button
                    type="button"
                    onClick={() => {
                      const dest = resolveDestinationRoute(selectedNotif);
                      setSelectedNotif(null);
                      if (dest) navigate(dest);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-campus-700 text-white text-xs font-bold hover:bg-campus-800"
                  >
                    <ExternalLink size={13} /> Open Module
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedNotif(null)}
                  className="px-4 py-2 rounded-xl bg-campus-700 text-white text-xs font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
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
  const { themeMode, resolvedTheme, systemTheme, setThemeMode } = useTheme();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  const userRole = (currentUser?.role || 'STUDENT').toUpperCase();
  const isStudent = userRole === 'STUDENT';
  const isAdmin = userRole === 'COLLEGE_ADMIN' || userRole === 'ADMIN' || userRole === 'HOD';

  const [requests, setRequests] = useState<ProfileChangeRequest[]>([]);
  const [semestersList, setSemestersList] = useState<Semester[]>([]);
  const [sectionsList, setSectionsList] = useState<Section[]>([]);
  const [fieldKey, setFieldKey] = useState<'NAME' | 'PHONE' | 'SEMESTER' | 'SECTION'>('NAME');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newSemester, setNewSemester] = useState('');
  const [newSection, setNewSection] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const [pcr, sems, secs] = await Promise.all([
      fetchCollection<ProfileChangeRequest>(COLLECTIONS.PROFILE_CHANGE_REQUESTS, collegeId),
      fetchCollection<Semester>(COLLECTIONS.SEMESTERS, collegeId),
      fetchCollection<Section>(COLLECTIONS.SECTIONS, collegeId),
    ]);
    setRequests(
      pcr
        .filter((r) => r.userUid === currentUser?.uid)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    );
    setSemestersList(sems);
    setSectionsList(secs);
  };

  useEffect(() => {
    load();
  }, [collegeId, currentUser?.uid]);

  const studentDeptId = (currentUser?.departmentId || '').trim();
  const currentSemNum = Number(String(currentUser?.semester || '').replace(/[^0-9]/g, '')) || 0;

  const validSemesters = Array.from(
    new Set(
      [
        ...semestersList
          .filter((s) => !studentDeptId || !s.departmentId || s.departmentId === studentDeptId)
          .map((s) => s.semesterNumber),
        1, 2, 3, 4, 5, 6, 7, 8,
      ].filter((n) => n >= 1 && n <= 8)
    )
  ).sort((a, b) => a - b);

  const validSections = sectionsList.filter((sec) => {
    if (studentDeptId && sec.departmentId && sec.departmentId !== studentDeptId) return false;
    const sSem = sec.semester || sec.semesterNumber || 0;
    if (currentSemNum > 0 && sSem > 0 && sSem !== currentSemNum) return false;
    return true;
  });

  const fieldMeta: Record<'NAME' | 'PHONE' | 'SEMESTER' | 'SECTION', { label: string; prev: string; val: string }> = {
    NAME: { label: 'Display Name', prev: currentUser?.name || 'Not set', val: newName },
    PHONE: { label: 'Phone Number', prev: currentUser?.phone || 'Not set', val: newPhone },
    SEMESTER: {
      label: 'Progression / Semester',
      prev: currentUser?.semester ? `Semester ${currentUser.semester}` : 'Not set',
      val: newSemester ? `Semester ${newSemester}` : '',
    },
    SECTION: {
      label: 'Section',
      prev: currentUser?.sectionId || 'Not set',
      val: newSection,
    },
  };

  const submitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setErrMsg('');
    setMsg('');
    const meta = fieldMeta[fieldKey];
    setSubmitting(true);
    try {
      await submitProfileChangeRequest(currentUser, {
        fieldKey,
        fieldName: meta.label,
        previousValue: meta.prev,
        requestedValue: meta.val,
        reason,
      });
      setNewName('');
      setNewPhone('');
      setNewSemester('');
      setNewSection('');
      setReason('');
      setMsg(
        isAdmin
          ? 'Profile change request sent to the Official Owner for approval.'
          : 'Profile change request sent to your College Administrator for approval.'
      );
      await load();
    } catch (err: any) {
      setErrMsg(err?.message || 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="Profile, Requests & Settings" subtitle="Manage your account security and field-specific profile change requests">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Settings size={16} className="text-campus-700" /> Authenticated Account Identity
          </h3>
          <div className="text-xs space-y-1.5 text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <p><strong>Name:</strong> {currentUser?.name}</p>
            <p><strong>Email:</strong> {currentUser?.email}</p>
            <p><strong>Phone:</strong> {currentUser?.phone || 'Not set'}</p>
            <p><strong>Firebase UID:</strong> <code className="bg-white px-1 rounded">{currentUser?.uid}</code></p>
            <p><strong>Role:</strong> {currentUser?.role}</p>
            <p><strong>College:</strong> {currentUser?.collegeName} ({currentUser?.collegeId})</p>
            {isStudent && (
              <p><strong>Academic Placement:</strong> Semester {currentUser?.semester || '—'} • Section {currentUser?.sectionId || '—'}</p>
            )}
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
          {errMsg && <p className="text-xs text-red-700 font-semibold">{errMsg}</p>}

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">Appearance &amp; Theme Settings</h4>
              <span className="text-[11px] font-semibold text-campus-700">
                Active: {themeMode === 'dark' ? 'Dark' : themeMode === 'light' ? 'White / Light' : `System (${systemTheme})`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Choose Dark Theme, White / Light Theme, or System Default. Explicit preferences are saved to your account &amp; browser.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { mode: 'light' as ThemeMode, label: 'White / Light', desc: 'Crisp light workspace', icon: <Sun size={16} /> },
                  { mode: 'dark' as ThemeMode, label: 'Dark Theme', desc: 'Low-glare dark interface', icon: <Moon size={16} /> },
                  { mode: 'system' as ThemeMode, label: 'System Default', desc: `Follows OS (${systemTheme})`, icon: <Monitor size={16} /> },
                ] as const
              ).map((opt) => {
                const active = themeMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => setThemeMode(opt.mode, currentUser?.uid)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-campus-700 bg-campus-50 ring-2 ring-campus-200'
                        : 'border-slate-200 hover:border-campus-400'
                    }`}
                  >
                    <div className={`flex items-center gap-2 text-xs font-bold ${active ? 'text-campus-700' : 'text-slate-800'}`}>
                      {opt.icon}
                      <span>{opt.label}</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {opt.desc} {opt.mode === 'system' ? `• Currently ${resolvedTheme}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UserCheck size={16} className="text-campus-700" /> Request Profile Change
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isAdmin
                ? 'College Admin requests are routed securely to the Official Owner.'
                : 'Requests are routed directly to your College Administrator.'}
            </p>
          </div>

          <form onSubmit={submitChangeRequest} className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                What information would you like to update?
              </label>
              <select
                value={fieldKey}
                onChange={(e) => setFieldKey(e.target.value as any)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="NAME">Display Name</option>
                <option value="PHONE">Phone Number</option>
                {isStudent && <option value="SEMESTER">Progression / Semester</option>}
                {isStudent && <option value="SECTION">Section</option>}
              </select>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Current {fieldMeta[fieldKey].label}: <strong className="text-slate-900">{fieldMeta[fieldKey].prev}</strong>
            </div>

            {fieldKey === 'NAME' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Enter your new name *</label>
                <input
                  type="text"
                  placeholder="Enter your new full name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
              </div>
            )}

            {fieldKey === 'PHONE' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Enter your new phone number *</label>
                <input
                  type="tel"
                  placeholder="Enter 10-digit mobile number"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
              </div>
            )}

            {fieldKey === 'SEMESTER' && isStudent && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Select your requested semester *</label>
                <select
                  value={newSemester}
                  onChange={(e) => setNewSemester(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  required
                >
                  <option value="">Select semester...</option>
                  {validSemesters.map((n) => (
                    <option key={n} value={String(n)}>
                      Semester {n}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {fieldKey === 'SECTION' && isStudent && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Enter or select your requested section *
                </label>
                {validSections.length > 0 ? (
                  <select
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    required
                  >
                    <option value="">Select valid section in your department...</option>
                    {Array.from(new Set(validSections.map((s) => s.sectionName))).map((secName) => (
                      <option key={secName} value={secName}>
                        Section {secName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="Enter section letter (e.g. A, B, C)"
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value.toUpperCase())}
                    maxLength={4}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    required
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Additional explanation (optional)
              </label>
              <input
                type="text"
                placeholder="Additional explanation (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold disabled:opacity-60"
            >
              {submitting ? 'Submitting Request...' : 'Submit Request'}
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs pt-2">
            {requests.map((r) => (
              <div key={r.id} className="py-2.5 space-y-0.5">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-800">
                    {r.fieldName}: "{r.previousValue}" → "{r.requestedValue}"
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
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
                {r.rejectionReason && (
                  <p className="text-[11px] text-red-600">Reason: {r.rejectionReason}</p>
                )}
                <p className="text-[10px] text-slate-400">
                  Routed to: {r.approverTarget === 'OFFICIAL_OWNER' ? 'Official Owner' : 'College Admin'} • {formatDateTimeIst(r.createdAt)}
                </p>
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
