import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  LifeBuoy,
  MessageSquarePlus,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  fetchFeedbackForCollegeAdmin,
  fetchFeedbackForOwner,
  fetchUserFeedbackHistory,
  formatDateTimeIst,
  submitFeedbackRequest,
  updateFeedbackStatus,
} from '../../services/platformService';
import {
  FeedbackCategory,
  FeedbackRequest,
  FeedbackStatus,
} from '../../types/models';
import { compressImageFileToDataUrl } from '../../utils/imageUtils';
import { DashboardLayout } from '../../components/Layout';

const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: 'SUGGEST_FEATURE', label: 'Suggest a New Feature' },
  { value: 'SUGGEST_IMPROVEMENT', label: 'Suggest an Improvement' },
  { value: 'REPORT_PROBLEM', label: 'Report a Problem / Bug' },
  { value: 'TECH_SUPPORT', label: 'Request Technical Support' },
  { value: 'OTHER', label: 'Other Feedback' },
];

const STATUS_BADGE: Record<string, string> = {
  SUBMITTED: 'bg-blue-50 text-campus-800 border-blue-200',
  UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
};

function categoryLabel(cat: string): string {
  return CATEGORIES.find((c) => c.value === cat)?.label || cat;
}

export function FeedbackSupportPage() {
  const { currentUser } = useAuth();
  const [category, setCategory] = useState<FeedbackCategory>('REPORT_PROBLEM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [history, setHistory] = useState<FeedbackRequest[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [okMsg, setOkMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const load = async () => {
    if (!currentUser?.uid) return;
    const list = await fetchUserFeedbackHistory(currentUser.uid);
    setHistory(list);
  };

  useEffect(() => {
    load();
  }, [currentUser?.uid]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrMsg('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 960, 0.78);
      setAttachmentDataUrl(dataUrl);
      setAttachmentName(file.name);
    } catch {
      setErrMsg('Could not process the selected screenshot image. Try PNG or JPEG under 5MB.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setErrMsg('');
    setOkMsg('');
    if (subject.trim().length < 3 || description.trim().length < 8) {
      setErrMsg('Please provide a clear subject and detailed description.');
      return;
    }
    setSubmitting(true);
    try {
      const saved = await submitFeedbackRequest(currentUser, {
        category,
        subject,
        description,
        priority,
        attachmentDataUrl: attachmentDataUrl || undefined,
      });
      setOkMsg(
        `Feedback "${saved.subject}" (ID: ${saved.id}) submitted cleanly and routed to ${
          saved.approverTarget === 'OFFICIAL_OWNER' ? 'Platform Support' : 'your College Administrator'
        }.`
      );
      setSubject('');
      setDescription('');
      setPriority('MEDIUM');
      setAttachmentDataUrl('');
      setAttachmentName('');
      await load();
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const normRole = (currentUser?.role || '').toUpperCase();
  const routedLabel =
    normRole === 'COLLEGE_ADMIN' || normRole === 'ADMIN' || normRole === 'HOD'
      ? 'Platform Support (Official Owner)'
      : `College Admin (${currentUser?.collegeName || currentUser?.collegeId})`;

  return (
    <DashboardLayout
      title="Feedback & Support"
      subtitle={`Report bugs, suggest improvements or request technical assistance • Routed to: ${routedLabel}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSubmit} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MessageSquarePlus size={16} className="text-campus-700" /> Submit Feedback or Support Request
          </h3>

          {okMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-start gap-2">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" /> <span>{okMsg}</span>
            </div>
          )}
          {errMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {errMsg}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Feedback Category *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Subject / Title *</label>
            <input
              type="text"
              placeholder="e.g. Attendance page not loading"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Priority *</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Detailed Description *</label>
            <textarea
              rows={4}
              placeholder="Explain what happened, steps to reproduce, or feature details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Optional Screenshot / Attachment
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 text-xs text-slate-600 cursor-pointer hover:border-campus-600">
              <Upload size={14} className="text-campus-700" />
              <span>{attachmentName || 'Attach screenshot image (optional)'}</span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
            {attachmentDataUrl && (
              <div className="mt-2 relative w-fit">
                <img src={attachmentDataUrl} alt="Preview" className="h-20 rounded-lg border border-slate-200" />
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentDataUrl('');
                    setAttachmentName('');
                  }}
                  className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-slate-800 text-white"
                >
                  <X size={12} />
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-campus-700 hover:bg-campus-800 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Send size={14} /> {submitting ? 'Submitting...' : 'Submit Feedback'}
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <LifeBuoy size={16} className="text-campus-700" /> My Feedback &amp; Support Tracker ({history.length})
          </h3>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No feedback submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {history.map((f) => (
                <div key={f.id} className="p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-900">{f.subject}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{categoryLabel(f.category)}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">Priority: {f.priority}</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_BADGE[f.status] || 'bg-slate-100'}`}>
                      {f.status}
                    </span>
                  </div>
                  <p className="text-slate-600 whitespace-pre-wrap">{f.description}</p>
                  {f.attachmentDataUrl && (
                    <img src={f.attachmentDataUrl} alt="Feedback attachment" className="h-24 rounded-lg border border-slate-200" />
                  )}
                  <p className="text-[10px] text-slate-400">
                    ID: {f.id} • Submitted: {formatDateTimeIst(f.createdAt)}
                  </p>
                  {f.adminResponse && (
                    <div className="p-2.5 rounded-lg bg-campus-50 border border-campus-100 text-slate-800">
                      <span className="font-bold text-campus-800">Response ({f.reviewedByName || 'Administrator'}): </span>
                      {f.adminResponse}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

function FeedbackReviewBoard({
  title,
  subtitle,
  loadList,
}: {
  title: string;
  subtitle: string;
  loadList: () => Promise<FeedbackRequest[]>;
}) {
  const { currentUser } = useAuth();
  const [items, setItems] = useState<FeedbackRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<FeedbackRequest | null>(null);
  const [nextStatus, setNextStatus] = useState<FeedbackStatus>('UNDER_REVIEW');
  const [responseText, setResponseText] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const res = await loadList();
    setItems(res);
  };

  useEffect(() => {
    load();
  }, [currentUser?.collegeId, currentUser?.uid]);

  const filtered = statusFilter === 'ALL' ? items : items.filter((i) => i.status === statusFilter);

  const handleSaveResponse = async (targetStatus: FeedbackStatus) => {
    if (!selected || !currentUser) return;
    if (targetStatus === 'REJECTED' && !responseText.trim()) {
      setMsg('Please enter an explanation before rejecting feedback.');
      return;
    }
    await updateFeedbackStatus({
      feedback: selected,
      status: targetStatus,
      responseText,
      reviewer: currentUser,
    });
    setMsg(`Feedback ${selected.id} updated to ${targetStatus} and submitter notified.`);
    setSelected(null);
    setResponseText('');
    await load();
  };

  return (
    <DashboardLayout title={title} subtitle={subtitle}>
      <div className="space-y-4">
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
            {msg}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {['ALL', 'SUBMITTED', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                statusFilter === st
                  ? 'bg-campus-700 text-white border-campus-700'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            {filtered.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
                No feedback items found for this filter.
              </div>
            ) : (
              filtered.map((f) => (
                <div
                  key={f.id}
                  onClick={() => {
                    setSelected(f);
                    setNextStatus(f.status);
                    setResponseText(f.adminResponse || '');
                    setMsg('');
                  }}
                  className={`bg-white p-4 rounded-xl border cursor-pointer transition-all space-y-1.5 text-xs ${
                    selected?.id === f.id ? 'border-campus-700 ring-2 ring-campus-100' : 'border-slate-200 hover:border-campus-400'
                  }`}
                >
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-900">{f.subject}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{f.userRole}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{f.priority}</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_BADGE[f.status] || 'bg-slate-100'}`}>
                      {f.status}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    <strong>{f.userName}</strong> ({f.userEmail}) • {categoryLabel(f.category)} • ID: {f.id}
                  </p>
                  <p className="text-slate-500 line-clamp-2">{f.description}</p>
                  <p className="text-[10px] text-slate-400">Submitted: {formatDateTimeIst(f.createdAt)}</p>
                </div>
              ))
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 h-fit space-y-3 text-xs">
            {!selected ? (
              <div className="text-center py-8 text-slate-500 space-y-2">
                <Eye size={24} className="mx-auto text-slate-300" />
                <p>Select any feedback ticket to inspect details, change status, and respond.</p>
              </div>
            ) : (
              <>
                <div className="border-b border-slate-100 pb-2">
                  <p className="text-[10px] font-bold text-campus-700">{selected.id}</p>
                  <h4 className="text-sm font-extrabold text-slate-900 mt-0.5">{selected.subject}</h4>
                  <p className="text-slate-500 mt-0.5">
                    From: {selected.userName} ({selected.userRole}) • {selected.collegeName}
                  </p>
                </div>
                <p className="text-slate-700 whitespace-pre-wrap">{selected.description}</p>
                {selected.attachmentDataUrl && (
                  <img
                    src={selected.attachmentDataUrl}
                    alt="User screenshot"
                    className="w-full max-h-52 object-contain rounded-lg border border-slate-200 bg-slate-50"
                  />
                )}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Update Status</label>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as FeedbackStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="SUBMITTED">SUBMITTED</option>
                    <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Official Response / Explanation</label>
                  <textarea
                    rows={3}
                    placeholder="Add response or resolution notes for the user..."
                    value={responseText}
                    onChange={(e) => setResponseText(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveResponse(nextStatus)}
                    className="py-2 rounded-lg bg-campus-700 text-white font-bold"
                  >
                    Save &amp; Notify
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveResponse('RESOLVED')}
                    className="py-2 rounded-lg bg-emerald-600 text-white font-bold"
                  >
                    Mark Resolved
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveResponse('REJECTED')}
                  className="w-full py-2 rounded-lg bg-red-600 text-white font-bold"
                >
                  Reject with Explanation
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export function AdminFeedbackManagementPage() {
  const { currentUser } = useAuth();
  const collegeId = currentUser?.collegeId || 'COLLEGE_1789406176044';
  return (
    <FeedbackReviewBoard
      title="College Feedback & Support"
      subtitle={`Review feedback and support requests submitted by Teachers and Students in ${currentUser?.collegeName || collegeId}`}
      loadList={() => fetchFeedbackForCollegeAdmin(collegeId)}
    />
  );
}

export function OwnerFeedbackSupportPage() {
  return (
    <FeedbackReviewBoard
      title="Admin Support & Escalated Feedback"
      subtitle="Manage technical support tickets submitted by College Administrators"
      loadList={() => fetchFeedbackForOwner()}
    />
  );
}
