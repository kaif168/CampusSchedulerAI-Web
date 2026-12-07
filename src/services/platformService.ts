import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { COLLECTIONS, db } from '../config/firebase';
import {
  Announcement,
  College,
  CollegePayment,
  CollegeRegistration,
  FeedbackCategory,
  FeedbackRequest,
  FeedbackResponse,
  FeedbackStatus,
  NotificationItem,
  OwnerAuditLog,
  PaymentSettings,
  PlatformUpdate,
  ProfileChangeRequest,
  SubscriptionPlan,
  SubscriptionRecord,
  User,
  UserNotificationState,
  UserRegistrationRequest,
} from '../types/models';
import { fetchAllCollection, fetchCollection, getRecordDocId, saveDocument } from './firestoreService';

export const OFFICIAL_UPI_ID = '6363351710@ybl';
export const OFFICIAL_CONTACT_PHONE = '6363351710';
export const DEFAULT_QR_ASSET_PATH = '/assets/official_payment_qr.jpg';

export function normalizeRole(role?: string | null): string {
  const r = (role || '').trim().toUpperCase();
  if (r === 'ADMIN' || r === 'HOD') return 'COLLEGE_ADMIN';
  if (r === 'FACULTY') return 'TEACHER';
  if (r === 'OWNER') return 'OFFICIAL_OWNER';
  return r;
}

export function parseTimestampMs(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    if (/^\d+$/.test(raw.trim())) return Number(raw.trim());
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === 'object') {
    if (typeof raw.toMillis === 'function') return raw.toMillis();
    if (typeof raw.seconds === 'number') return raw.seconds * 1000;
  }
  return 0;
}

export function formatDateTimeIst(raw: any): string {
  const ms = parseTimestampMs(raw);
  if (!ms) return 'Recent';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

export async function logOwnerAudit(entry: Omit<OwnerAuditLog, 'id' | 'createdAt'>): Promise<void> {
  const id = `AUDIT_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const payload: OwnerAuditLog = {
    id,
    ...entry,
    createdAt: Date.now(),
  };
  await setDoc(doc(db, COLLECTIONS.OWNER_AUDIT_LOGS, id), payload);
}

// =====================================================================
// PART 1: OWNER GLOBAL ANNOUNCEMENTS & IN-APP NOTIFICATIONS
// =====================================================================

export interface PublishAnnouncementInput {
  title: string;
  message: string;
  category: 'GENERAL' | 'IMPORTANT' | 'URGENT' | 'FEATURE' | 'MAINTENANCE';
  audienceScope: 'ALL_COLLEGES' | 'SPECIFIC_COLLEGE';
  targetCollegeId?: string;
  targetCollegeName?: string;
  audiencePreset:
    | 'ALL_USERS'
    | 'ALL_ADMINS'
    | 'ALL_TEACHERS'
    | 'ALL_STUDENTS'
    | 'ADMINS_AND_TEACHERS'
    | 'TEACHERS_AND_STUDENTS'
    | 'CUSTOM';
  targetRoles: string[];
  customEmails?: string[];
  version?: string;
  alsoPublishChangelog?: boolean;
  ownerUser: User;
}

export async function publishOwnerAnnouncement(input: PublishAnnouncementInput): Promise<{
  announcementId: string;
  deliveredCollegeCount: number;
}> {
  const now = Date.now();
  const annId = `ANN_${now}`;
  const cleanTitle = input.title.trim();
  const cleanMsg = input.message.trim();
  const cleanCustomEmails = (input.customEmails || [])
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'));

  const targetRoles =
    input.targetRoles.length > 0 ? input.targetRoles : ['COLLEGE_ADMIN', 'TEACHER', 'STUDENT'];

  const annDoc: Announcement = {
    id: annId,
    title: cleanTitle,
    message: cleanMsg,
    category: input.category,
    audienceScope: input.audienceScope,
    targetCollegeId: input.audienceScope === 'SPECIFIC_COLLEGE' ? input.targetCollegeId : 'ALL_COLLEGES',
    targetCollegeName:
      input.audienceScope === 'SPECIFIC_COLLEGE'
        ? input.targetCollegeName || input.targetCollegeId
        : 'All Registered Colleges',
    targetRoles,
    audiencePreset: input.audiencePreset,
    customEmails: cleanCustomEmails,
    publishedByUid: input.ownerUser.uid,
    publishedByEmail: input.ownerUser.email,
    publishedByName: input.ownerUser.name || 'Official Owner',
    createdAt: now,
    active: true,
  };

  await saveDocument(COLLECTIONS.ANNOUNCEMENTS, annId, annDoc);

  // Mirror into platformUpdates so Android PlatformUpdatesActivity stays synchronized
  if (input.alsoPublishChangelog !== false) {
    const updateDoc: PlatformUpdate = {
      id: `UPDATE_${now}`,
      title: cleanTitle,
      version: (input.version || '2.1').trim(),
      releaseNotes: cleanMsg,
      updateType:
        input.category === 'URGENT'
          ? 'Critical Notice'
          : input.category === 'IMPORTANT'
          ? 'Important Announcement'
          : input.category === 'FEATURE'
          ? 'New Feature'
          : input.category === 'MAINTENANCE'
          ? 'Maintenance'
          : 'Announcement',
      updateTypeCode: input.category,
      audience:
        input.audienceScope === 'SPECIFIC_COLLEGE'
          ? `${input.targetCollegeName || input.targetCollegeId} (${input.audiencePreset})`
          : `All Colleges (${input.audiencePreset})`,
      audienceCode: input.audienceScope === 'ALL_COLLEGES' ? 'ALL_COLLEGES' : 'SPECIFIC_COLLEGE',
      targetCollegeId: annDoc.targetCollegeId,
      targetCollegeName: annDoc.targetCollegeName,
      targetRoles,
      publishedByUid: input.ownerUser.uid,
      publishedByEmail: input.ownerUser.email,
      publishedByRole: 'OFFICIAL_OWNER',
      published: true,
      active: true,
      createdAt: now,
      timestamp: now,
    };
    await saveDocument(COLLECTIONS.PLATFORM_UPDATES, updateDoc.id, updateDoc);
  }

  // Fan out deterministic college notifications so both Web and existing Android listeners receive them
  const allColleges = await fetchAllCollection<College>(COLLECTIONS.COLLEGES);
  const targetColleges =
    input.audienceScope === 'SPECIFIC_COLLEGE' && input.targetCollegeId
      ? allColleges.filter((c) => c.id === input.targetCollegeId)
      : allColleges.filter((c) => c.active !== false);

  const recipientRoleLegacy =
    targetRoles.length >= 3
      ? 'ALL'
      : targetRoles.length === 1
      ? targetRoles[0]
      : targetRoles.join(',');

  const batch = writeBatch(db);
  for (const col of targetColleges) {
    const notifId = `NOTIF_${annId}_${col.id}`;
    const notifDoc: NotificationItem = {
      id: notifId,
      announcementId: annId,
      title: cleanTitle,
      message: cleanMsg,
      type: input.category,
      category: input.category,
      collegeId: col.id,
      recipientRole: recipientRoleLegacy,
      targetRoles,
      customUserEmails: cleanCustomEmails,
      senderRole: 'OFFICIAL_OWNER',
      senderName: input.ownerUser.name || 'Official Owner',
      timestamp: String(now),
      createdAt: now,
    };
    batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), notifDoc);
  }

  // Also store a global fallback notification when All Colleges is selected
  if (input.audienceScope === 'ALL_COLLEGES') {
    const globalNotifId = `NOTIF_${annId}_GLOBAL`;
    const globalNotif: NotificationItem = {
      id: globalNotifId,
      announcementId: annId,
      title: cleanTitle,
      message: cleanMsg,
      type: input.category,
      category: input.category,
      collegeId: 'ALL_COLLEGES',
      targetCollegeIds: targetColleges.map((c) => c.id),
      recipientRole: recipientRoleLegacy,
      targetRoles,
      customUserEmails: cleanCustomEmails,
      senderRole: 'OFFICIAL_OWNER',
      senderName: input.ownerUser.name || 'Official Owner',
      timestamp: String(now),
      createdAt: now,
    };
    batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, globalNotifId), globalNotif);
  }

  await batch.commit();

  await logOwnerAudit({
    action: 'PUBLISH_ANNOUNCEMENT',
    actorUid: input.ownerUser.uid,
    actorEmail: input.ownerUser.email,
    targetType: 'ANNOUNCEMENT',
    targetId: annId,
    targetLabel: cleanTitle,
    details: `Broadcast (${input.category}) to ${targetColleges.length} college(s), roles: ${targetRoles.join(', ')}`,
  });

  return { announcementId: annId, deliveredCollegeCount: targetColleges.length };
}

export function doesNotificationMatchUser(item: NotificationItem, user: User): boolean {
  const userRole = (user.role || 'STUDENT').toUpperCase();
  const userCollegeId = (user.collegeId || '').trim();
  const userEmail = (user.email || '').trim().toLowerCase();

  // Direct targetUserUid privacy guard (profile request decisions, feedback status alerts)
  const targetUid = ((item as any).targetUserUid || '').trim();
  if (targetUid) {
    return targetUid === user.uid;
  }

  // Owners see all platform announcements/notifications in audit/feed
  if (userRole === 'OFFICIAL_OWNER') return true;

  // Custom email targeting check
  if (item.customUserEmails && item.customUserEmails.length > 0) {
    return item.customUserEmails.map((e) => e.toLowerCase()).includes(userEmail);
  }

  // College isolation check
  const cId = (item.collegeId || '').trim();
  const matchesCollege =
    !cId ||
    cId === 'ALL_COLLEGES' ||
    cId === 'GLOBAL' ||
    (!!userCollegeId && cId === userCollegeId) ||
    (Array.isArray(item.targetCollegeIds) && item.targetCollegeIds.includes(userCollegeId));

  if (!matchesCollege) return false;

  // Role check
  const normalizedTargetRoles = (item.targetRoles || []).map((r) => r.toUpperCase());
  if (normalizedTargetRoles.length > 0) {
    if (normalizedTargetRoles.includes('ALL') || normalizedTargetRoles.includes('ALL_USERS')) {
      return true;
    }
    if (userRole === 'ADMIN' || userRole === 'HOD' || userRole === 'COLLEGE_ADMIN') {
      return (
        normalizedTargetRoles.includes('COLLEGE_ADMIN') ||
        normalizedTargetRoles.includes('ADMIN') ||
        normalizedTargetRoles.includes('HOD')
      );
    }
    return normalizedTargetRoles.includes(userRole);
  }

  const rRole = (item.recipientRole || 'ALL').trim().toUpperCase();
  if (!rRole || rRole === 'ALL' || rRole === 'ALL_USERS') return true;
  const parts = rRole.split(',').map((p) => p.trim());
  if (parts.includes('ALL')) return true;
  if (userRole === 'COLLEGE_ADMIN' || userRole === 'ADMIN' || userRole === 'HOD') {
    return parts.some((p) => ['COLLEGE_ADMIN', 'ADMIN', 'HOD'].includes(p));
  }
  if (userRole === 'TEACHER') {
    return parts.some((p) => ['TEACHER', 'FACULTY'].includes(p));
  }
  return parts.includes(userRole);
}

export interface HydratedNotification extends NotificationItem {
  isRead: boolean;
  resolvedCreatedAt: number;
}

const NOTIF_CACHE_PREFIX = 'campus_notif_history_v1_';

export async function fetchUserNotifications(user: User): Promise<HydratedNotification[]> {
  try {
    const [notifsSnap, annsSnap, updatesSnap, statesSnap] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.NOTIFICATIONS)),
      getDocs(collection(db, COLLECTIONS.ANNOUNCEMENTS)),
      getDocs(collection(db, COLLECTIONS.PLATFORM_UPDATES)),
      getDocs(query(collection(db, COLLECTIONS.USER_NOTIFICATIONS), where('userUid', '==', user.uid))),
    ]);

    const stateMap = new Map<string, UserNotificationState>();
    statesSnap.docs.forEach((d) => {
      const s = d.data() as UserNotificationState;
      stateMap.set(s.notificationId, s);
    });

    const dedup = new Map<string, NotificationItem>();

    // 1. Notifications collection
    notifsSnap.docs.forEach((d) => {
      const item = { ...(d.data() as NotificationItem), id: (d.data() as any).id || d.id };
      if (!doesNotificationMatchUser(item, user)) return;
      const key = item.announcementId || item.id;
      // Prefer college-specific doc over global doc if both exist
      if (!dedup.has(key) || (item.collegeId && item.collegeId !== 'ALL_COLLEGES')) {
        dedup.set(key, item);
      }
    });

    // 2. Canonical Announcements collection (covers offline or missed fan-outs)
    annsSnap.docs.forEach((d) => {
      const a = { ...(d.data() as Announcement), id: (d.data() as any).id || d.id };
      if (a.active === false) return;
      const synthetic: NotificationItem = {
        id: a.id,
        announcementId: a.id,
        title: a.title,
        message: a.message,
        type: a.category || 'ANNOUNCEMENT',
        category: a.category,
        collegeId: a.audienceScope === 'SPECIFIC_COLLEGE' ? a.targetCollegeId || '' : 'ALL_COLLEGES',
        targetRoles: a.targetRoles,
        customUserEmails: a.customEmails,
        senderRole: 'OFFICIAL_OWNER',
        senderName: a.publishedByName || 'Official Owner',
        timestamp: String(a.createdAt || Date.now()),
        createdAt: a.createdAt,
      };
      if (!doesNotificationMatchUser(synthetic, user)) return;
      if (!dedup.has(a.id)) dedup.set(a.id, synthetic);
    });

    // 3. Android & Owner platformUpdates collection (e.g. UPDATE_1796402868447)
    updatesSnap.docs.forEach((d) => {
      const u = { ...(d.data() as PlatformUpdate), id: (d.data() as any).id || d.id };
      if (u.active === false || u.published === false) return;
      const createdMs = parseTimestampMs(u.createdAt || u.timestamp);
      const audCode = (u.audienceCode || '').toUpperCase();
      const synthetic: NotificationItem = {
        id: u.id,
        announcementId: u.id,
        title: u.title,
        message: u.releaseNotes,
        type: u.updateType || 'PLATFORM_UPDATE',
        category: (u.updateTypeCode as any) || 'FEATURE',
        collegeId:
          audCode === 'SPECIFIC_COLLEGE' && u.targetCollegeId ? u.targetCollegeId : 'ALL_COLLEGES',
        targetRoles: u.targetRoles && u.targetRoles.length > 0 ? u.targetRoles : ['ALL'],
        senderRole: 'OFFICIAL_OWNER',
        senderName: u.publishedByEmail || 'Platform Owner',
        timestamp: String(createdMs || Date.now()),
        createdAt: createdMs,
      };
      if (!doesNotificationMatchUser(synthetic, user)) return;
      if (!dedup.has(u.id)) dedup.set(u.id, synthetic);
    });

    const list: HydratedNotification[] = Array.from(dedup.values())
      .map((n) => {
        const key = n.announcementId || n.id;
        const st = stateMap.get(key) || stateMap.get(n.id);
        return {
          ...n,
          isRead: Boolean(st?.read),
          resolvedCreatedAt: parseTimestampMs(n.createdAt || n.timestamp),
        };
      })
      .sort((a, b) => b.resolvedCreatedAt - a.resolvedCreatedAt);

    try {
      localStorage.setItem(`${NOTIF_CACHE_PREFIX}${user.uid}`, JSON.stringify(list.slice(0, 100)));
    } catch {
      // Ignore storage quota errors
    }
    return list;
  } catch {
    // Offline fallback cache
    try {
      const cached = localStorage.getItem(`${NOTIF_CACHE_PREFIX}${user.uid}`);
      if (cached) return JSON.parse(cached) as HydratedNotification[];
    } catch {
      // Ignore parse errors
    }
    return [];
  }
}

export async function markNotificationRead(userUid: string, notif: NotificationItem): Promise<void> {
  const key = notif.announcementId || notif.id;
  const stateId = `${userUid}_${key}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const stateDoc: UserNotificationState = {
    id: stateId,
    userUid,
    notificationId: key,
    read: true,
    readAt: Date.now(),
  };
  await setDoc(doc(db, COLLECTIONS.USER_NOTIFICATIONS, stateId), stateDoc, { merge: true });
}

export async function markAllNotificationsRead(
  userUid: string,
  notifs: HydratedNotification[]
): Promise<void> {
  const unread = notifs.filter((n) => !n.isRead);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  const now = Date.now();
  for (const n of unread) {
    const key = n.announcementId || n.id;
    const stateId = `${userUid}_${key}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    batch.set(
      doc(db, COLLECTIONS.USER_NOTIFICATIONS, stateId),
      { id: stateId, userUid, notificationId: key, read: true, readAt: now },
      { merge: true }
    );
  }
  await batch.commit();
}

export function subscribeUserUnreadCount(user: User, onCount: (unread: number) => void): Unsubscribe {
  let active = true;
  const refresh = () => {
    fetchUserNotifications(user).then((list) => {
      if (active) onCount(list.filter((n) => !n.isRead).length);
    });
  };
  refresh();

  const unsub1 = onSnapshot(collection(db, COLLECTIONS.NOTIFICATIONS), () => refresh(), () => {});
  const unsub2 = onSnapshot(collection(db, COLLECTIONS.ANNOUNCEMENTS), () => refresh(), () => {});
  const unsub3 = onSnapshot(
    query(collection(db, COLLECTIONS.USER_NOTIFICATIONS), where('userUid', '==', user.uid)),
    () => refresh(),
    () => {}
  );
  return () => {
    active = false;
    unsub1();
    unsub2();
    unsub3();
  };
}

// =====================================================================
// PART 3: OWNER USER MANAGEMENT (EDIT, DEACTIVATE, REACTIVATE, SAFE DELETE)
// =====================================================================

export async function updateManagedUserProfile(
  colName: string,
  record: { id?: string; uid?: string; name?: string; email?: string; [k: string]: any },
  updates: Record<string, any>,
  ownerUser: User
): Promise<void> {
  const docId = getRecordDocId(record) || record.uid || record.id || '';
  if (!docId) throw new Error('Unable to resolve Firestore document ID.');
  await setDoc(doc(db, colName, docId), updates, { merge: true });

  // Synchronize users/{uid} if we updated a faculty/student doc that also has a users doc
  if (colName !== COLLECTIONS.USERS && record.uid && !record.uid.startsWith('UID_')) {
    const uSnap = await getDoc(doc(db, COLLECTIONS.USERS, record.uid));
    if (uSnap.exists()) {
      await setDoc(doc(db, COLLECTIONS.USERS, record.uid), updates, { merge: true });
    }
  }

  await logOwnerAudit({
    action: 'EDIT_USER_PROFILE',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: colName,
    targetId: docId,
    targetLabel: updates.name || record.name || record.email || docId,
    details: `Updated fields: ${Object.keys(updates).join(', ')}`,
  });
}

export async function setAccountActiveStatus(
  colName: string,
  record: { id?: string; uid?: string; name?: string; email?: string },
  active: boolean,
  ownerUser: User
): Promise<void> {
  const docId = getRecordDocId(record) || record.uid || record.id || '';
  if (!docId) throw new Error('Unable to resolve user record document ID.');

  const statusUpdates: Record<string, any> = {
    active,
    accountStatus: active ? 'ACTIVE' : 'DEACTIVATED',
    status: active ? 'ACTIVE' : 'DEACTIVATED',
    updatedAt: Date.now(),
    ...(active ? { reactivatedAt: Date.now() } : { deactivatedAt: Date.now() }),
  };

  await setDoc(doc(db, colName, docId), statusUpdates, { merge: true });

  // Also mirror status to matching users doc (by uid and email) so access control takes effect immediately
  const email = (record.email || '').trim().toLowerCase();
  if (record.uid && !record.uid.startsWith('UID_')) {
    const uRef = doc(db, COLLECTIONS.USERS, record.uid);
    const uSnap = await getDoc(uRef);
    if (uSnap.exists()) await setDoc(uRef, statusUpdates, { merge: true });
  }
  if (email) {
    const uMatches = await getDocs(query(collection(db, COLLECTIONS.USERS), where('email', '==', email)));
    for (const uDoc of uMatches.docs) {
      await setDoc(uDoc.ref, statusUpdates, { merge: true });
    }
  }

  await logOwnerAudit({
    action: active ? 'REACTIVATE_USER' : 'DEACTIVATE_USER',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: colName,
    targetId: docId,
    targetLabel: record.name || email || docId,
    details: active
      ? 'Restored account access according to existing role and subscription.'
      : 'Deactivated account access while preserving all academic history.',
  });
}

export async function safeArchiveAccount(
  colName: string,
  record: { id?: string; uid?: string; name?: string; email?: string },
  ownerUser: User
): Promise<string> {
  const docId = getRecordDocId(record) || record.uid || record.id || '';
  if (!docId) throw new Error('Unable to resolve user document ID.');

  // Safe archival preserves all linked attendance, timetables, exams, and sessions
  const archivePayload = {
    active: false,
    deleted: true,
    accountStatus: 'ARCHIVED',
    status: 'ARCHIVED',
    archivedAt: Date.now(),
    archivedByEmail: ownerUser.email,
  };

  await setDoc(doc(db, colName, docId), archivePayload, { merge: true });

  const email = (record.email || '').trim().toLowerCase();
  if (record.uid && !record.uid.startsWith('UID_')) {
    const uRef = doc(db, COLLECTIONS.USERS, record.uid);
    const uSnap = await getDoc(uRef);
    if (uSnap.exists()) await setDoc(uRef, archivePayload, { merge: true });
  }
  if (email) {
    const uMatches = await getDocs(query(collection(db, COLLECTIONS.USERS), where('email', '==', email)));
    for (const uDoc of uMatches.docs) {
      await setDoc(uDoc.ref, archivePayload, { merge: true });
    }
  }

  await logOwnerAudit({
    action: 'SAFE_ARCHIVE_USER',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: colName,
    targetId: docId,
    targetLabel: record.name || email || docId,
    details:
      'Safely archived Firestore user profile & disabled portal access. Historical academic records preserved.',
  });

  return 'Account safely archived and portal access disabled (academic history preserved; Firebase Auth deletion requires server-side Admin SDK).';
}

// =====================================================================
// PART 4-7: PAYMENT SETTINGS, SUBSCRIPTION PLANS & VERIFICATION
// =====================================================================

export async function fetchPaymentSettings(): Promise<PaymentSettings> {
  const snap = await getDoc(doc(db, COLLECTIONS.PLATFORM_CONFIG, 'paymentSettings'));
  if (snap.exists()) {
    const data = snap.data() as PaymentSettings;
    return {
      ...data,
      id: 'paymentSettings',
      upiId: data.upiId || OFFICIAL_UPI_ID,
      upiPayeeName: data.upiPayeeName || 'CampusSchedulerAI',
      qrImageUrl: data.qrImageDataUrl || data.qrImageUrl || DEFAULT_QR_ASSET_PATH,
    };
  }
  return {
    id: 'paymentSettings',
    upiId: OFFICIAL_UPI_ID,
    upiPayeeName: 'CampusSchedulerAI',
    qrImageUrl: DEFAULT_QR_ASSET_PATH,
    defaultAmountInr: null,
    cardPaymentsEnabled: false,
  };
}

export async function savePaymentSettings(
  settings: Partial<PaymentSettings>,
  ownerUser: User
): Promise<void> {
  const payload: Partial<PaymentSettings> = {
    ...settings,
    id: 'paymentSettings',
    upiId: (settings.upiId || OFFICIAL_UPI_ID).trim(),
    updatedAt: Date.now(),
    updatedByEmail: ownerUser.email,
  };
  await setDoc(doc(db, COLLECTIONS.PLATFORM_CONFIG, 'paymentSettings'), payload, { merge: true });
  await logOwnerAudit({
    action: 'UPDATE_PAYMENT_SETTINGS',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: COLLECTIONS.PLATFORM_CONFIG,
    targetId: 'paymentSettings',
    targetLabel: 'Platform Subscription & Payment Settings',
    details: `Updated payment configuration (UPI: ${payload.upiId}, Default Price: ${
      payload.defaultAmountInr ?? 'Not set'
    })`,
  });
}

export async function fetchSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const list = await fetchAllCollection<SubscriptionPlan>(COLLECTIONS.SUBSCRIPTION_PLANS);
  return list.sort((a, b) => Number(a.amountInr || 0) - Number(b.amountInr || 0));
}

export async function saveSubscriptionPlan(plan: SubscriptionPlan, ownerUser: User): Promise<void> {
  await saveDocument(COLLECTIONS.SUBSCRIPTION_PLANS, plan.id, plan);
  await logOwnerAudit({
    action: 'SAVE_SUBSCRIPTION_PLAN',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: COLLECTIONS.SUBSCRIPTION_PLANS,
    targetId: plan.id,
    targetLabel: plan.name,
    details: `Saved plan ${plan.name} (INR ${plan.amountInr} / ${plan.billingCycle})`,
  });
}

export async function verifyAndActivateCollegePayment(
  payment: CollegePayment,
  ownerUser: User
): Promise<void> {
  const now = Date.now();
  const batch = writeBatch(db);

  // 1. Mark Payment Verified
  batch.set(
    doc(db, COLLECTIONS.COLLEGE_PAYMENTS, payment.id),
    {
      paymentStatus: 'PAYMENT_VERIFIED',
      subscriptionStatus: 'COLLEGE_ACTIVE',
      verifiedAt: now,
      verifiedByUid: ownerUser.uid,
      verifiedByEmail: ownerUser.email,
    },
    { merge: true }
  );

  // 2. Mark Registration Approved & Active
  if (payment.registrationId) {
    batch.set(
      doc(db, COLLECTIONS.COLLEGE_REGISTRATIONS, payment.registrationId),
      {
        paymentStatus: 'PAYMENT_VERIFIED',
        subscriptionStatus: 'COLLEGE_ACTIVE',
        verifiedAt: now,
        verifiedByEmail: ownerUser.email,
      },
      { merge: true }
    );
  }

  // 3. Activate College Tenant
  batch.set(
    doc(db, COLLECTIONS.COLLEGES, payment.collegeId),
    {
      active: true,
      subscriptionStatus: 'COLLEGE_ACTIVE',
      subscriptionPlanId: payment.planId || '',
      subscriptionPlanName: payment.planName || 'College Subscription',
      activatedAt: now,
      activatedByEmail: ownerUser.email,
    },
    { merge: true }
  );

  // 4. Create Subscription Record
  const subId = `SUB_${payment.collegeId}_${now}`;
  const subRecord: SubscriptionRecord = {
    id: subId,
    collegeId: payment.collegeId,
    collegeName: payment.collegeName,
    paymentId: payment.id,
    planId: payment.planId,
    planName: payment.planName || 'Institutional Access',
    amountInr: payment.amountInr,
    status: 'COLLEGE_ACTIVE',
    activatedAt: now,
    activatedByUid: ownerUser.uid,
    activatedByEmail: ownerUser.email,
  };
  batch.set(doc(db, COLLECTIONS.SUBSCRIPTION_RECORDS, subId), subRecord);

  // 5. Activate the associated Admin User(s)
  const adminMatches = await getDocs(
    query(collection(db, COLLECTIONS.USERS), where('email', '==', payment.adminEmail.toLowerCase()))
  );
  for (const aDoc of adminMatches.docs) {
    batch.set(
      aDoc.ref,
      {
        active: true,
        accountStatus: 'ACTIVE',
        approvalStatus: 'approved',
        approvedByUid: ownerUser.uid,
        approvedAt: now,
        subscriptionStatus: 'COLLEGE_ACTIVE',
        collegeId: payment.collegeId,
        collegeName: payment.collegeName,
      },
      { merge: true }
    );
  }

  // 6. Send Confirmation Notification to the College Admin
  const notifId = `NOTIF_ACTIVATION_${payment.collegeId}_${now}`;
  batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: payment.collegeId,
    title: 'College Subscription Verified & Activated',
    message: `Payment verified (Ref: ${
      payment.transactionRef || payment.gatewayPaymentId || payment.id
    }). ${payment.collegeName} is now active on CampusSchedulerAI.`,
    type: 'IMPORTANT',
    category: 'IMPORTANT',
    recipientRole: 'COLLEGE_ADMIN',
    targetRoles: ['COLLEGE_ADMIN'],
    senderRole: 'OFFICIAL_OWNER',
    senderName: ownerUser.name || 'Official Owner',
    timestamp: String(now),
    createdAt: now,
  });

  await batch.commit();

  await logOwnerAudit({
    action: 'VERIFY_PAYMENT_AND_ACTIVATE_COLLEGE',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: COLLECTIONS.COLLEGE_PAYMENTS,
    targetId: payment.id,
    targetLabel: payment.collegeName,
    details: `Verified INR ${payment.amountInr} (${payment.paymentMethod}, Ref: ${
      payment.transactionRef || payment.id
    }) and activated college ${payment.collegeId} + Admin ${payment.adminEmail}`,
  });
}

export async function rejectCollegePayment(
  payment: CollegePayment,
  reason: string,
  ownerUser: User
): Promise<void> {
  const now = Date.now();
  const cleanReason = reason.trim() || 'Payment verification failed or reference invalid.';
  const batch = writeBatch(db);

  batch.set(
    doc(db, COLLECTIONS.COLLEGE_PAYMENTS, payment.id),
    {
      paymentStatus: 'REJECTED',
      subscriptionStatus: 'REJECTED',
      rejectionReason: cleanReason,
      verifiedAt: now,
      verifiedByUid: ownerUser.uid,
      verifiedByEmail: ownerUser.email,
    },
    { merge: true }
  );

  if (payment.registrationId) {
    batch.set(
      doc(db, COLLECTIONS.COLLEGE_REGISTRATIONS, payment.registrationId),
      {
        paymentStatus: 'REJECTED',
        subscriptionStatus: 'REJECTED',
        rejectionReason: cleanReason,
      },
      { merge: true }
    );
  }

  batch.set(
    doc(db, COLLECTIONS.COLLEGES, payment.collegeId),
    {
      active: false,
      subscriptionStatus: 'REJECTED',
    },
    { merge: true }
  );

  if (payment.adminEmail) {
    const adminMatches = await getDocs(
      query(collection(db, COLLECTIONS.USERS), where('email', '==', payment.adminEmail.toLowerCase()))
    );
    for (const aDoc of adminMatches.docs) {
      batch.set(
        aDoc.ref,
        {
          active: false,
          accountStatus: 'REJECTED',
          approvalStatus: 'rejected',
          rejectionReason: cleanReason,
          subscriptionStatus: 'REJECTED',
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  const notifId = `NOTIF_REJ_COL_${now}`;
  batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: payment.collegeId,
    targetCollegeIds: [payment.collegeId],
    title: `College Registration Rejected: ${payment.collegeName}`,
    message: `Your college registration & payment verification was rejected. Reason: ${cleanReason}`,
    type: 'IMPORTANT',
    category: 'IMPORTANT',
    recipientRole: 'COLLEGE_ADMIN',
    targetRoles: ['COLLEGE_ADMIN'],
    customUserEmails: payment.adminEmail ? [payment.adminEmail.toLowerCase()] : [],
    senderRole: 'OFFICIAL_OWNER',
    senderName: ownerUser.name || 'Official Owner',
    timestamp: String(now),
    createdAt: now,
  });

  await batch.commit();

  await logOwnerAudit({
    action: 'REJECT_COLLEGE_PAYMENT',
    actorUid: ownerUser.uid,
    actorEmail: ownerUser.email,
    targetType: COLLECTIONS.COLLEGE_PAYMENTS,
    targetId: payment.id,
    targetLabel: payment.collegeName,
    details: `Rejected payment INR ${payment.amountInr}. Reason: ${cleanReason}`,
  });
}

export async function getLatestCollegeRegistrationForEmail(
  email: string
): Promise<CollegeRegistration | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.COLLEGE_REGISTRATIONS), where('adminEmail', '==', clean))
  );
  if (snap.empty) return null;
  const sorted = snap.docs
    .map((d) => d.data() as CollegeRegistration)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  return sorted[0];
}

// =====================================================================
// PART 4-8: PROFILE CHANGE REQUESTS (ROUTING, VALIDATION & AUTO-APPLY)
// =====================================================================

export function getProfileApproverTargetForRole(role?: string): 'COLLEGE_ADMIN' | 'OFFICIAL_OWNER' {
  const r = normalizeRole(role);
  if (r === 'COLLEGE_ADMIN') return 'OFFICIAL_OWNER';
  return 'COLLEGE_ADMIN';
}

export async function submitProfileChangeRequest(
  user: User,
  payload: {
    fieldKey: 'NAME' | 'PHONE' | 'SEMESTER' | 'SECTION';
    fieldName: string;
    previousValue: string;
    requestedValue: string;
    reason?: string;
  }
): Promise<ProfileChangeRequest> {
  const cleanNewVal = payload.requestedValue.trim();
  if (!cleanNewVal) throw new Error('Please enter or select the new value you want to update.');
  if (cleanNewVal === (payload.previousValue || '').trim()) {
    throw new Error('Requested new value matches your current profile value.');
  }
  if (payload.fieldKey === 'PHONE') {
    const digits = cleanNewVal.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      throw new Error('Enter a valid phone number (10-15 digits).');
    }
  }

  const now = Date.now();
  const id = `PCR_${now}_${Math.floor(Math.random() * 900 + 100)}`;
  const approverTarget = getProfileApproverTargetForRole(user.role);
  const collegeId = user.collegeId || 'COLLEGE_1789406176044';
  const collegeName = user.collegeName || collegeId;

  const docData: ProfileChangeRequest = {
    id,
    collegeId,
    collegeName,
    userUid: user.uid,
    userName: user.name || 'User',
    userEmail: user.email || '',
    userRole: normalizeRole(user.role),
    approverTarget,
    fieldKey: payload.fieldKey,
    fieldName: payload.fieldName,
    previousValue: payload.previousValue || 'Not set',
    requestedValue: cleanNewVal,
    reason: (payload.reason || '').trim(),
    status: 'PENDING',
    createdAt: now,
  };

  await setDoc(doc(db, COLLECTIONS.PROFILE_CHANGE_REQUESTS, id), docData);

  // Dispatch targeted alert to Admin OR Owner (never send Student/Teacher requests to Owner)
  const notifId = `NOTIF_PCR_${now}`;
  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: approverTarget === 'OFFICIAL_OWNER' ? 'ALL' : collegeId,
    targetCollegeIds: [collegeId],
    title: `Profile Change Request: ${user.name}`,
    message: `${user.name} (${normalizeRole(user.role)}) requested updating ${payload.fieldName} to "${cleanNewVal}".`,
    type: 'PROFILE_REQUEST',
    category: 'IMPORTANT',
    recipientRole: approverTarget,
    targetRoles: [approverTarget],
    senderName: user.name || 'User',
    senderRole: normalizeRole(user.role),
    timestamp: String(now),
    createdAt: now,
  });

  return docData;
}

export async function fetchProfileChangeRequestsForAdmin(collegeId: string): Promise<ProfileChangeRequest[]> {
  const all = await fetchAllCollection<ProfileChangeRequest>(COLLECTIONS.PROFILE_CHANGE_REQUESTS);
  return all
    .filter((r) => {
      if (r.collegeId !== collegeId) return false;
      const role = normalizeRole(r.userRole);
      const target = (r.approverTarget || '').toUpperCase();
      // Never show College Admin requests to College Admin; those belong solely to Official Owner
      if (role === 'COLLEGE_ADMIN' || target === 'OFFICIAL_OWNER') return false;
      return true;
    })
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function fetchProfileChangeRequestsForOwner(): Promise<ProfileChangeRequest[]> {
  const all = await fetchAllCollection<ProfileChangeRequest>(COLLECTIONS.PROFILE_CHANGE_REQUESTS);
  return all
    .filter((r) => {
      const role = normalizeRole(r.userRole);
      const target = (r.approverTarget || '').toUpperCase();
      // Never show Student or Teacher requests to Official Owner
      return role === 'COLLEGE_ADMIN' || target === 'OFFICIAL_OWNER';
    })
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

async function applyUserUpdatesAcrossCollections(
  req: ProfileChangeRequest,
  userUpdates: Record<string, any>,
  facultyUpdates: Record<string, any>,
  studentUpdates: Record<string, any>,
  collegeUpdates: Record<string, any>
) {
  const cleanEmail = (req.userEmail || '').trim().toLowerCase();
  const role = normalizeRole(req.userRole);

  // 1. Update users/{uid} (and any duplicate user doc matched by email)
  if (req.userUid) {
    await setDoc(doc(db, COLLECTIONS.USERS, req.userUid), userUpdates, { merge: true });
  }
  if (cleanEmail) {
    const emailMatches = await getDocs(query(collection(db, COLLECTIONS.USERS), where('email', '==', cleanEmail)));
    for (const d of emailMatches.docs) {
      await setDoc(d.ref, userUpdates, { merge: true });
    }
  }

  // 2. Propagate to Faculty collection for Teachers
  if (role === 'TEACHER' && Object.keys(facultyUpdates).length > 0) {
    const facSnap = await getDocs(
      query(collection(db, COLLECTIONS.FACULTY), where('collegeId', '==', req.collegeId))
    );
    for (const d of facSnap.docs) {
      const data = d.data();
      const sameUid = data.uid && data.uid === req.userUid;
      const sameEmail = cleanEmail && (data.email || '').trim().toLowerCase() === cleanEmail;
      if (sameUid || sameEmail) {
        await setDoc(d.ref, facultyUpdates, { merge: true });
      }
    }
  }

  // 3. Propagate to Students collection for Students
  if (role === 'STUDENT' && Object.keys(studentUpdates).length > 0) {
    const stuSnap = await getDocs(
      query(collection(db, COLLECTIONS.STUDENTS), where('collegeId', '==', req.collegeId))
    );
    for (const d of stuSnap.docs) {
      const data = d.data();
      const sameUid = data.uid && data.uid === req.userUid;
      const sameEmail = cleanEmail && (data.email || '').trim().toLowerCase() === cleanEmail;
      if (sameUid || sameEmail) {
        await setDoc(d.ref, studentUpdates, { merge: true });
      }
    }
  }

  // 4. Propagate to College record if College Admin name or phone updated
  if (role === 'COLLEGE_ADMIN' && req.collegeId && Object.keys(collegeUpdates).length > 0) {
    const colRef = doc(db, COLLECTIONS.COLLEGES, req.collegeId);
    const colSnap = await getDoc(colRef);
    if (colSnap.exists()) {
      await setDoc(colRef, collegeUpdates, { merge: true });
    }
  }
}

export async function reviewProfileChangeRequest(params: {
  request: ProfileChangeRequest;
  decision: 'APPROVED' | 'REJECTED';
  reviewer: User;
  rejectionReason?: string;
}): Promise<void> {
  const { request: req, decision, reviewer, rejectionReason } = params;
  const reviewerRole = normalizeRole(reviewer.role);
  const reqRole = normalizeRole(req.userRole);

  // Strict authorization boundary check
  if (reqRole === 'COLLEGE_ADMIN' && reviewerRole !== 'OFFICIAL_OWNER') {
    throw new Error('Only the Official Owner can approve or reject College Admin profile requests.');
  }
  if (reqRole !== 'COLLEGE_ADMIN' && reviewerRole !== 'COLLEGE_ADMIN') {
    throw new Error('Only the college administrator of the user’s institution can review Student/Teacher requests.');
  }
  if (reviewerRole === 'COLLEGE_ADMIN' && reviewer.collegeId && req.collegeId !== reviewer.collegeId) {
    throw new Error('Cross-college profile modification is prohibited.');
  }

  const now = Date.now();
  const fieldKey = (req.fieldKey || '').toUpperCase();
  const fNameLower = (req.fieldName || '').toLowerCase();

  if (decision === 'APPROVED') {
    const userUpdates: Record<string, any> = { updatedAt: now };
    const facultyUpdates: Record<string, any> = {};
    const studentUpdates: Record<string, any> = {};
    const collegeUpdates: Record<string, any> = {};

    if (fieldKey === 'NAME' || fNameLower.includes('name')) {
      userUpdates.name = req.requestedValue;
      facultyUpdates.name = req.requestedValue;
      studentUpdates.name = req.requestedValue;
      collegeUpdates.adminName = req.requestedValue;
    } else if (fieldKey === 'PHONE' || fNameLower.includes('phone')) {
      userUpdates.phone = req.requestedValue;
      facultyUpdates.phone = req.requestedValue;
      studentUpdates.phone = req.requestedValue;
      collegeUpdates.contactPhone = req.requestedValue;
    } else if (fieldKey === 'SEMESTER' || fNameLower.includes('semester')) {
      const digits = req.requestedValue.replace(/[^0-9]/g, '');
      const semNum = digits ? Number(digits) : 1;
      userUpdates.semester = String(semNum);
      studentUpdates.semester = semNum;
    } else if (fieldKey === 'SECTION' || fNameLower.includes('section')) {
      const cleanSec = req.requestedValue.replace(/^section\s*/i, '').trim().toUpperCase();
      userUpdates.sectionId = cleanSec;
      studentUpdates.section = cleanSec;
      studentUpdates.sectionName = cleanSec;
    } else if (fNameLower.includes('photo')) {
      userUpdates.photoUrl = req.requestedValue;
    }

    await applyUserUpdatesAcrossCollections(
      req,
      userUpdates,
      facultyUpdates,
      studentUpdates,
      collegeUpdates
    );
  }

  const reqUpdates: Record<string, any> = {
    status: decision,
    reviewedByUid: reviewer.uid,
    reviewedByName: reviewer.name || reviewerRole,
    reviewedAt: now,
  };
  if (decision === 'REJECTED') {
    reqUpdates.rejectionReason = (rejectionReason || 'Request declined by reviewer.').trim();
    reqUpdates.adminDecisionNotes = reqUpdates.rejectionReason;
  }

  await setDoc(doc(db, COLLECTIONS.PROFILE_CHANGE_REQUESTS, req.id), reqUpdates, { merge: true });

  // Dispatch targeted notification to the original requester
  const notifId = `NOTIF_PCR_RES_${now}`;
  const notifTitle =
    decision === 'APPROVED'
      ? `Profile Update Approved (${req.fieldName})`
      : `Profile Update Rejected (${req.fieldName})`;
  const notifMsg =
    decision === 'APPROVED'
      ? `Your request to update ${req.fieldName} to "${req.requestedValue}" was approved and applied to your profile.`
      : `Your request to update ${req.fieldName} was rejected. Reason: ${reqUpdates.rejectionReason}`;

  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: req.collegeId || 'ALL',
    targetCollegeIds: req.collegeId ? [req.collegeId] : ['ALL'],
    title: notifTitle,
    message: notifMsg,
    type: decision === 'APPROVED' ? 'GENERAL' : 'IMPORTANT',
    category: decision === 'APPROVED' ? 'GENERAL' : 'IMPORTANT',
    recipientRole: reqRole,
    targetRoles: [reqRole],
    customUserEmails: req.userEmail ? [req.userEmail.trim().toLowerCase()] : [],
    targetUserUid: req.userUid,
    senderRole: reviewerRole,
    senderName: reviewer.name || reviewerRole,
    timestamp: String(now),
    createdAt: now,
  });

  if (reviewerRole === 'OFFICIAL_OWNER') {
    await logOwnerAudit({
      action: decision === 'APPROVED' ? 'APPROVE_ADMIN_PROFILE_REQUEST' : 'REJECT_ADMIN_PROFILE_REQUEST',
      actorUid: reviewer.uid,
      actorEmail: reviewer.email,
      targetType: COLLECTIONS.PROFILE_CHANGE_REQUESTS,
      targetId: req.id,
      targetLabel: req.userEmail || req.userName,
      details: `${decision} ${req.fieldName}: "${req.previousValue}" -> "${req.requestedValue}"`,
    });
  }
}

// =====================================================================
// PART 10-11: FEEDBACK & SUPPORT MODULE
// =====================================================================

export async function submitFeedbackRequest(
  user: User,
  payload: {
    category: FeedbackCategory;
    subject: string;
    description: string;
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
    attachmentDataUrl?: string;
  }
): Promise<FeedbackRequest> {
  const now = Date.now();
  const id = `FB_${now}_${Math.floor(Math.random() * 900 + 100)}`;
  const normRole = normalizeRole(user.role);
  const approverTarget = normRole === 'COLLEGE_ADMIN' ? 'OFFICIAL_OWNER' : 'COLLEGE_ADMIN';
  const collegeId = user.collegeId || 'COLLEGE_1789406176044';

  const fb: FeedbackRequest = {
    id,
    userUid: user.uid,
    userName: user.name || 'User',
    userEmail: (user.email || '').trim().toLowerCase(),
    userRole: normRole,
    collegeId,
    collegeName: user.collegeName || collegeId,
    approverTarget,
    category: payload.category,
    subject: payload.subject.trim(),
    description: payload.description.trim(),
    priority: payload.priority,
    attachmentDataUrl: payload.attachmentDataUrl || undefined,
    status: 'SUBMITTED',
    createdAt: now,
    updatedAt: now,
  };

  // Strip undefined properties before writing
  const cleanDoc = JSON.parse(JSON.stringify(fb));
  await setDoc(doc(db, COLLECTIONS.FEEDBACK_REQUESTS, id), cleanDoc);

  // Notify College Admin (for Student/Teacher) or Official Owner (for College Admin)
  const notifId = `NOTIF_FB_${now}`;
  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: approverTarget === 'OFFICIAL_OWNER' ? 'ALL' : collegeId,
    targetCollegeIds: [collegeId],
    title: `New ${payload.priority} Priority Feedback: ${fb.subject}`,
    message: `${fb.userName} (${normRole}) submitted "${fb.subject}" (${payload.category}).`,
    type: payload.priority === 'HIGH' ? 'IMPORTANT' : 'GENERAL',
    category: payload.priority === 'HIGH' ? 'IMPORTANT' : 'GENERAL',
    recipientRole: approverTarget,
    targetRoles: [approverTarget],
    senderRole: normRole,
    senderName: fb.userName,
    timestamp: String(now),
    createdAt: now,
  });

  return fb;
}

export async function fetchUserFeedbackHistory(userUid: string): Promise<FeedbackRequest[]> {
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.FEEDBACK_REQUESTS), where('userUid', '==', userUid))
  );
  return snap.docs
    .map((d) => ({ ...(d.data() as FeedbackRequest), id: (d.data() as any).id || d.id }))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function fetchFeedbackForCollegeAdmin(collegeId: string): Promise<FeedbackRequest[]> {
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.FEEDBACK_REQUESTS), where('collegeId', '==', collegeId))
  );
  return snap.docs
    .map((d) => ({ ...(d.data() as FeedbackRequest), id: (d.data() as any).id || d.id }))
    .filter((f) => normalizeRole(f.userRole) !== 'COLLEGE_ADMIN' && f.approverTarget !== 'OFFICIAL_OWNER')
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function fetchFeedbackForOwner(): Promise<FeedbackRequest[]> {
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.FEEDBACK_REQUESTS), where('approverTarget', '==', 'OFFICIAL_OWNER'))
  );
  return snap.docs
    .map((d) => ({ ...(d.data() as FeedbackRequest), id: (d.data() as any).id || d.id }))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function updateFeedbackStatus(params: {
  feedback: FeedbackRequest;
  status: FeedbackStatus;
  responseText: string;
  reviewer: User;
}): Promise<void> {
  const { feedback, status, responseText, reviewer } = params;
  const reviewerRole = normalizeRole(reviewer.role);
  if (reviewerRole === 'COLLEGE_ADMIN' && reviewer.collegeId && feedback.collegeId !== reviewer.collegeId) {
    throw new Error('Cannot manage feedback outside your own college.');
  }
  const now = Date.now();
  const cleanResp = responseText.trim();

  await setDoc(
    doc(db, COLLECTIONS.FEEDBACK_REQUESTS, feedback.id),
    {
      status,
      adminResponse: cleanResp || feedback.adminResponse || '',
      rejectionReason: status === 'REJECTED' ? cleanResp || 'Declined by administrator.' : '',
      reviewedByUid: reviewer.uid,
      reviewedByName: reviewer.name || reviewerRole,
      updatedAt: now,
    },
    { merge: true }
  );

  if (cleanResp) {
    const respId = `FBR_${now}_${Math.floor(Math.random() * 900 + 100)}`;
    const respDoc: FeedbackResponse = {
      id: respId,
      feedbackId: feedback.id,
      collegeId: feedback.collegeId,
      responderUid: reviewer.uid,
      responderName: reviewer.name || reviewerRole,
      responderRole: reviewerRole,
      status,
      message: cleanResp,
      createdAt: now,
    };
    await setDoc(doc(db, COLLECTIONS.FEEDBACK_RESPONSES, respId), respDoc);
  }

  const notifId = `NOTIF_FB_UPD_${now}`;
  await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: feedback.collegeId || 'ALL',
    targetCollegeIds: [feedback.collegeId],
    title: `Feedback Status Updated: ${feedback.subject}`,
    message: `Status changed to ${status}.${cleanResp ? ` Response: ${cleanResp}` : ''}`,
    type: 'IMPORTANT',
    category: 'IMPORTANT',
    recipientRole: normalizeRole(feedback.userRole),
    targetRoles: [normalizeRole(feedback.userRole)],
    customUserEmails: feedback.userEmail ? [feedback.userEmail.trim().toLowerCase()] : [],
    targetUserUid: feedback.userUid,
    senderRole: reviewerRole,
    senderName: reviewer.name || reviewerRole,
    timestamp: String(now),
    createdAt: now,
  });
}

export async function fetchRegistrationRequestsForAdmin(collegeId: string): Promise<UserRegistrationRequest[]> {
  const list = await fetchCollection<UserRegistrationRequest>(COLLECTIONS.USER_REGISTRATION_REQUESTS, collegeId);
  return list
    .filter((r) => !collegeId || r.collegeId === collegeId)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function reviewRegistrationRequest(params: {
  request: UserRegistrationRequest;
  decision: 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  adminUser: User;
}): Promise<void> {
  const { request, decision, rejectionReason, adminUser } = params;
  const adminRole = normalizeRole(adminUser.role);
  if (!['COLLEGE_ADMIN', 'ADMIN', 'HOD'].includes(adminRole) && adminRole !== 'OFFICIAL_OWNER') {
    throw new Error('Unauthorized: Only an authorized College Administrator can review registration requests.');
  }
  if (adminRole !== 'OFFICIAL_OWNER' && adminUser.collegeId && request.collegeId !== adminUser.collegeId) {
    throw new Error('Tenant Security Violation: Cannot approve or reject users belonging to another college.');
  }
  const cleanReason = (rejectionReason || '').trim();
  if (decision === 'REJECTED' && !cleanReason) {
    throw new Error('Please enter a rejection reason.');
  }

  const now = Date.now();
  const isApproved = decision === 'APPROVED';
  const batch = writeBatch(db);

  batch.set(
    doc(db, COLLECTIONS.USER_REGISTRATION_REQUESTS, request.id),
    {
      status: decision,
      approvalStatus: isApproved ? 'approved' : 'rejected',
      rejectionReason: isApproved ? '' : cleanReason,
      reviewedByUid: adminUser.uid,
      reviewedByName: adminUser.name || 'College Admin',
      approvedByUid: isApproved ? adminUser.uid : null,
      approvedAt: isApproved ? now : null,
      rejectedAt: isApproved ? null : now,
      updatedAt: now,
    },
    { merge: true }
  );

  if (request.userUid) {
    batch.set(
      doc(db, COLLECTIONS.USERS, request.userUid),
      {
        active: isApproved,
        accountStatus: isApproved ? 'APPROVED' : 'REJECTED',
        approvalStatus: isApproved ? 'approved' : 'rejected',
        rejectionReason: isApproved ? '' : cleanReason,
        approvedByUid: isApproved ? adminUser.uid : null,
        approvedAt: isApproved ? now : null,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  const reqRole = normalizeRole(request.requestedRole || request.role);
  if (reqRole === 'TEACHER') {
    const facId = request.facultyDocId || `FAC_${request.userUid}`;
    batch.set(
      doc(db, COLLECTIONS.FACULTY, facId),
      {
        active: isApproved,
        accountStatus: isApproved ? 'APPROVED' : 'REJECTED',
        approvalStatus: isApproved ? 'approved' : 'rejected',
        updatedAt: now,
      },
      { merge: true }
    );
  } else {
    const stuId = request.studentDocId || `STU_${request.userUid}`;
    batch.set(
      doc(db, COLLECTIONS.STUDENTS, stuId),
      {
        active: isApproved,
        accountStatus: isApproved ? 'APPROVED' : 'REJECTED',
        approvalStatus: isApproved ? 'approved' : 'rejected',
        updatedAt: now,
      },
      { merge: true }
    );
  }

  const notifId = `NOTIF_REG_DEC_${now}`;
  batch.set(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
    id: notifId,
    collegeId: request.collegeId,
    targetCollegeIds: [request.collegeId],
    title: isApproved
      ? `Registration Approved — Welcome to ${request.collegeName || 'CampusSchedulerAI'}`
      : 'Registration Request Rejected',
    message: isApproved
      ? `Your ${reqRole} registration has been approved by ${adminUser.name || 'College Admin'}. You can now sign in to access your dashboard.`
      : `Your ${reqRole} registration was rejected by ${adminUser.name || 'College Admin'}. Reason: ${cleanReason}`,
    type: 'IMPORTANT',
    category: 'IMPORTANT',
    recipientRole: reqRole,
    targetRoles: [reqRole],
    customUserEmails: request.email ? [request.email.trim().toLowerCase()] : [],
    targetUserUid: request.userUid,
    senderRole: adminRole,
    senderName: adminUser.name || 'College Admin',
    timestamp: String(now),
    createdAt: now,
  });

  await batch.commit();
}
