import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Eye,
  LifeBuoy,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  escalateFeedbackToOwner,
  fetchFeedbackForCollegeAdmin,
  fetchFeedbackForOwner,
  fetchFeedbackResponses,
  fetchUserFeedbackHistory,
  formatDateTimeIst,
  markFeedbackRead,
  submitFeedbackRequest,
  updateFeedbackStatus,
} from '../../services/platformService';
import {
  FeedbackCategory,
  FeedbackRequest,
  FeedbackResponse,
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
  allowEscalateToOwner = false,
}: {
  title: string;
  subtitle: string;
  loadList: () => Promise<FeedbackRequest[]>;
  allowEscalateToOwner?: boolean;
}) {
  const { currentUser } = useAuth();
  const [items, setItems] = useState<FeedbackRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<FeedbackRequest | null>(null);
  const [responses, setResponses] = useState<FeedbackResponse[]>([]);
  const [nextStatus, setNextStatus] = useState<FeedbackStatus>('UNDER_REVIEW');
  const [responseText, setResponseText] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [showEscalate, setShowEscalate] = useState(false);
  const [escSubject, setEscSubject] = useState('');
  const [escDesc, setEscDesc] = useState('');

  const isReadByMe = (f: FeedbackRequest) =>
    Boolean(currentUser?.uid && Array.isArray(f.readByUids) && f.readByUids.includes(currentUser.uid));

  const load = async () => {
    setLoadingList(true);
    setErrMsg('');
    try {
      const res = await loadList();
      setItems(res);
      if (selected) {
        const updated = res.find((r) => r.id === selected.id);
        if (updated) setSelected(updated);
      }
    } catch (err: any) {
      setErrMsg(err?.message || 'Unable to load feedback tickets from Firestore.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    load();
  }, [currentUser?.collegeId, currentUser?.uid]);

  useEffect(() => {
    if (!selected) {
      setResponses([]);
      return;
    }
    fetchFeedbackResponses(selected.id)
      .then(setResponses)
      .catch(() => setResponses([]));
  }, [selected?.id]);

  const filtered = statusFilter === 'ALL' ? items : items.filter((i) => i.status === statusFilter);

  const handleMarkFeedbackRead = async (f: FeedbackRequest) => {
    if (!currentUser?.uid || isReadByMe(f)) return;
    setErrMsg('');
    try {
      await markFeedbackRead(f.id, currentUser.uid);
      const patch = (item: FeedbackRequest) =>
        item.id === f.id
          ? { ...item, readByUids: Array.from(new Set([...(item.readByUids || []), currentUser.uid])) }
          : item;
      setItems((prev) => prev.map(patch));
      setSelected((prev) => (prev ? patch(prev) : prev));
      setMsg(`Marked ticket ${f.id} as read (workflow status unchanged: ${f.status}).`);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to mark feedback as read.');
    }
  };

  const handleSaveResponse = async (targetStatus: FeedbackStatus) => {
    if (!selected || !currentUser) return;
    setErrMsg('');
    setMsg('');
    if (targetStatus === 'REJECTED' && !responseText.trim()) {
      setErrMsg('Please enter an explanation before rejecting feedback.');
      return;
    }
    setSaving(true);
    try {
      await updateFeedbackStatus({
        feedback: selected,
        status: targetStatus,
        responseText,
        reviewer: currentUser,
      });
      setMsg(`Feedback ${selected.id} updated to ${targetStatus} and only ${selected.userName} was notified.`);
      const refreshedResp = await fetchFeedbackResponses(selected.id).catch(() => []);
      setResponses(refreshedResp);
      setResponseText('');
      await load();
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to update feedback status in Firestore.');
    } finally {
      setSaving(false);
    }
  };

  const handleEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !currentUser) return;
    setErrMsg('');
    setMsg('');
    setSaving(true);
    try {
      const esc = await escalateFeedbackToOwner({
        originalFeedback: selected,
        summarySubject: escSubject,
        summaryDescription: escDesc,
        adminUser: currentUser,
      });
      setShowEscalate(false);
      setEscSubject('');
      setEscDesc('');
      setMsg(`Sanitized summary escalated to Official Owner (Ticket ${esc.id}) without exposing user PII.`);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to escalate summary to Official Owner.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title={title} subtitle={subtitle}>
      <div className="space-y-4">
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
            <span>{msg}</span>
            <button type="button" onClick={() => setMsg('')}><X size={14} /></button>
          </div>
        )}
        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center justify-between gap-2">
            <span>{errMsg}</span>
            <button type="button" onClick={() => setErrMsg('')}><X size={14} /></button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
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
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            {loadingList ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
                Loading feedback inbox...
              </div>
            ) : filtered.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
                No feedback items found for this filter.
              </div>
            ) : (
              filtered.map((f) => {
                const readDone = isReadByMe(f);
                return (
                  <div
                    key={f.id}
                    onClick={() => {
                      setSelected(f);
                      setNextStatus(f.status);
                      setResponseText(f.adminResponse || '');
                      setShowEscalate(false);
                      setMsg('');
                      setErrMsg('');
                    }}
                    className={`bg-white p-4 rounded-xl border cursor-pointer transition-all space-y-1.5 text-xs ${
                      selected?.id === f.id
                        ? 'border-campus-700 ring-2 ring-campus-100'
                        : readDone
                        ? 'border-slate-200 hover:border-campus-400'
                        : 'border-campus-300 bg-campus-50/40 hover:border-campus-500'
                    }`}
                  >
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div className="flex items-center gap-2">
                        {!readDone && <span className="w-2 h-2 rounded-full bg-campus-700 shrink-0" title="Unread" />}
                        <span className="font-extrabold text-sm text-slate-900">{f.subject}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{f.userRole}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{f.priority}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${readDone ? 'bg-slate-100 text-slate-600' : 'bg-blue-100 text-blue-800'}`}>
                          {readDone ? 'Read' : 'Unread'}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_BADGE[f.status] || 'bg-slate-100'}`}>
                          {f.status}
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-700">
                      <strong>{f.userName}</strong> {f.userEmail ? `(${f.userEmail})` : ''} • {categoryLabel(f.category)} • ID: {f.id}
                    </p>
                    <p className="text-slate-600 line-clamp-2 whitespace-pre-wrap">{f.description}</p>
                    <div className="flex items-center justify-between pt-1">
                      <p className="text-[10px] text-slate-400">Submitted: {formatDateTimeIst(f.createdAt)}</p>
                      {!readDone && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkFeedbackRead(f);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                        >
                          <Check size={10} /> Mark Read
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 h-fit space-y-3 text-xs">
            {!selected ? (
              <div className="text-center py-8 text-slate-500 space-y-2">
                <Eye size={24} className="mx-auto text-slate-300" />
                <p>Select any feedback ticket to inspect full message details, mark it read, respond, or update status.</p>
              </div>
            ) : (
              <>
                <div className="border-b border-slate-100 pb-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold text-campus-700">{selected.id}</p>
                    {isReadByMe(selected) ? (
                      <span className="text-[10px] font-bold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 size={12} /> Marked Read
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleMarkFeedbackRead(selected)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold"
                      >
                        <Check size={11} /> Mark as Read
                      </button>
                    )}
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-900">{selected.subject}</h4>
                  <p className="text-slate-500">
                    From: <strong>{selected.userName}</strong> ({selected.userRole})
                    {selected.userEmail ? ` • ${selected.userEmail}` : ''} • {selected.collegeName}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Category: {categoryLabel(selected.category)} • Priority: {selected.priority} • Workflow Status: <strong>{selected.status}</strong>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {selected.description || 'No additional description text was entered by the sender.'}
                </div>

                {selected.escalatedFromFeedbackId && (
                  <div className="p-2 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-800 font-semibold">
                    Escalated summary referencing college ticket: {selected.escalatedFromFeedbackId}
                  </div>
                )}

                {selected.attachmentDataUrl && (
                  <img
                    src={selected.attachmentDataUrl}
                    alt="User screenshot"
                    className="w-full max-h-52 object-contain rounded-lg border border-slate-200 bg-slate-50"
                  />
                )}

                {responses.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-bold text-slate-600">Response History ({responses.length})</p>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {responses.map((r) => (
                        <div key={r.id} className="p-2 rounded-lg bg-campus-50 border border-campus-100 text-[11px]">
                          <div className="flex justify-between font-bold text-campus-800">
                            <span>{r.responderName} ({r.status})</span>
                            <span className="text-[10px] font-normal text-slate-500">{formatDateTimeIst(r.createdAt)}</span>
                          </div>
                          <p className="text-slate-700 mt-0.5 whitespace-pre-wrap">{r.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Update Workflow Status</label>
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
                    placeholder="Add response or resolution notes (sent privately to requester)..."
                    value={responseText}
                    onChange={(e) => setResponseText(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveResponse(nextStatus)}
                    className="py-2 rounded-lg bg-campus-700 hover:bg-campus-800 text-white font-bold disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save & Notify'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveResponse('RESOLVED')}
                    className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                  >
                    Mark Resolved
                  </button>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveResponse('REJECTED')}
                  className="w-full py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-50"
                >
                  Reject with Explanation
                </button>

                {allowEscalateToOwner && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowEscalate((v) => !v);
                        if (!escSubject) {
                          setEscSubject(`[Escalated] ${selected.subject}`);
                          setEscDesc(`Department/Role: ${selected.userRole}\nSummary: ${selected.description}`);
                        }
                      }}
                      className="w-full py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold flex items-center justify-center gap-1.5"
                    >
                      <ArrowUpRight size={14} /> Escalate Summary to Official Owner
                    </button>
                    {showEscalate && (
                      <form onSubmit={handleEscalate} className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-[10px] text-slate-500">
                          Sends a sanitized summary referencing <code>{selected.id}</code> to Official Owner without exposing user PII.
                        </p>
                        <input
                          type="text"
                          value={escSubject}
                          onChange={(e) => setEscSubject(e.target.value)}
                          placeholder="Escalation summary title"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          required
                        />
                        <textarea
                          rows={3}
                          value={escDesc}
                          onChange={(e) => setEscDesc(e.target.value)}
                          placeholder="Summarize platform issue or requested change..."
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                          required
                        />
                        <button
                          type="submit"
                          disabled={saving}
                          className="w-full py-1.5 rounded-lg bg-indigo-700 text-white font-bold text-xs"
                        >
                          Submit Escalation to Owner
                        </button>
                      </form>
                    )}
                  </div>
                )}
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
      allowEscalateToOwner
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
