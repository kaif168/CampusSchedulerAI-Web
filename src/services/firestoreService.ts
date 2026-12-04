import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import { auth, db, COLLECTIONS, getSecondaryAuth } from '../config/firebase';
import { Faculty, Student, User } from '../types/models';

const docIdRegistry = new WeakMap<object, string>();

export function getRecordDocId(record: { id?: string }): string {
  return docIdRegistry.get(record) || record.id || '';
}

export async function fetchCollection<T>(colName: string, collegeId?: string): Promise<T[]> {
  const colRef = collection(db, colName);
  let snap;
  if (collegeId && collegeId !== 'GLOBAL_SYSTEM_OWNER') {
    snap = await getDocs(query(colRef, where('collegeId', '==', collegeId)));
    // Fallback if legacy documents don't match strict collegeId or query returns empty on broad collections
    if (snap.empty && (colName === COLLECTIONS.COLLEGES || colName === COLLECTIONS.PLATFORM_UPDATES)) {
      snap = await getDocs(colRef);
    }
  } else {
    snap = await getDocs(colRef);
  }
  return snap.docs.map((d) => {
    const obj = { ...d.data(), id: (d.data() as any).id || d.id } as T;
    if (obj && typeof obj === 'object') docIdRegistry.set(obj as object, d.id);
    return obj;
  });
}

export async function fetchAllCollection<T>(colName: string): Promise<T[]> {
  const snap = await getDocs(collection(db, colName));
  return snap.docs.map((d) => ({ ...d.data(), id: (d.data() as any).id || d.id } as T));
}

export async function fetchCollectionWhere<T>(
  colName: string,
  field: string,
  value: string
): Promise<T[]> {
  const snap = await getDocs(query(collection(db, colName), where(field, '==', value)));
  return snap.docs.map((d) => {
    const obj = { ...d.data(), id: (d.data() as any).id || d.id } as T;
    if (obj && typeof obj === 'object') docIdRegistry.set(obj as object, d.id);
    return obj;
  });
}

export function subscribeCollection<T>(
  colName: string,
  collegeId: string | undefined,
  onData: (items: T[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = collection(db, colName);
  const q =
    collegeId && collegeId !== 'GLOBAL_SYSTEM_OWNER'
      ? query(colRef, where('collegeId', '==', collegeId))
      : colRef;

  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...d.data(), id: (d.data() as any).id || d.id } as T)));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveDocument(colName: string, docId: string, data: Record<string, any>) {
  await setDoc(doc(db, colName, docId), data, { merge: true });
}

export async function updateDocument(colName: string, docId: string, updates: Record<string, any>) {
  await updateDoc(doc(db, colName, docId), updates);
}

export async function deleteDocument(colName: string, docId: string) {
  await deleteDoc(doc(db, colName, docId));
}

export async function batchSaveDocuments(
  colName: string,
  items: { id: string; data: Record<string, any> }[]
) {
  const chunkSize = 400;
  for (let i = 0; i < items.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = items.slice(i, i + chunkSize);
    for (const item of slice) {
      batch.set(doc(db, colName, item.id), item.data, { merge: true });
    }
    await batch.commit();
  }
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()-_=+';
  let out = '';
  for (let i = 0; i < 24; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

export interface ProvisionOptions {
  emailOverride?: string;
  initialPassword?: string;
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

async function resolveActualDocId(
  colName: string,
  record: { id?: string; email?: string; usn?: string }
): Promise<string> {
  const regId = docIdRegistry.get(record as object);
  if (regId) {
    const snap = await getDoc(doc(db, colName, regId));
    if (snap.exists()) return regId;
  }
  if (record.id) {
    const snap = await getDoc(doc(db, colName, record.id));
    if (snap.exists()) return record.id;
    const q = await getDocs(query(collection(db, colName), where('id', '==', record.id)));
    if (!q.empty) return q.docs[0].id;
  }
  if (record.usn) {
    const snap = await getDoc(doc(db, colName, record.usn));
    if (snap.exists()) return record.usn;
  }
  return record.id || '';
}

async function findExistingUserDocByEmail(email: string): Promise<{ uid: string; data: User } | null> {
  const clean = email.trim().toLowerCase();
  const exact = await getDocs(query(collection(db, COLLECTIONS.USERS), where('email', '==', clean)));
  if (!exact.empty) {
    return { uid: exact.docs[0].id, data: exact.docs[0].data() as User };
  }
  const allSnap = await getDocs(collection(db, COLLECTIONS.USERS));
  const match = allSnap.docs.find((d) => ((d.data() as any).email || '').trim().toLowerCase() === clean);
  return match ? { uid: match.id, data: match.data() as User } : null;
}

async function dispatchPasswordSetupEmail(secondaryAuth: any, email: string): Promise<string> {
  try {
    await sendPasswordResetEmail(secondaryAuth, email);
    return 'sent';
  } catch {
    try {
      await sendPasswordResetEmail(auth, email);
      return 'sent';
    } catch (err: any) {
      return err?.message || 'email dispatch skipped';
    }
  }
}

/**
 * Provisions a Faculty member's Firebase Authentication account using an isolated
 * secondary FirebaseAuth instance (admin session remains intact), dispatches
 * verification + password setup email (or uses admin-supplied initial password),
 * and links users/{authUid} + faculty/{docId}.
 */
export async function provisionTeacherAccount(
  faculty: Faculty,
  adminUser: User,
  options?: ProvisionOptions
): Promise<string> {
  const cleanEmail = (options?.emailOverride ?? faculty.email ?? '').trim().toLowerCase();
  if (!cleanEmail || !isValidEmailFormat(cleanEmail)) {
    throw new Error('Please enter a valid email address to provision faculty login.');
  }
  const customPassword = options?.initialPassword?.trim() || '';
  if (customPassword && customPassword.length < 6) {
    throw new Error('Initial password must be at least 6 characters.');
  }

  const secondaryAuth = getSecondaryAuth('TeacherProvisioningWebApp');
  let authUid = faculty.uid && !faculty.uid.startsWith('UID_') ? faculty.uid : '';
  let createdNew = false;
  let resetStatus = 'not_needed';

  try {
    const passwordToUse = customPassword || generateTempPassword();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, passwordToUse);
    authUid = cred.user.uid;
    createdNew = true;
    await sendEmailVerification(cred.user).catch(() => {});
    if (!customPassword) {
      resetStatus = await dispatchPasswordSetupEmail(secondaryAuth, cleanEmail);
    }
    await signOut(secondaryAuth).catch(() => {});
  } catch (err: any) {
    await signOut(secondaryAuth).catch(() => {});
    if (err?.code === 'auth/email-already-in-use') {
      const existing = await findExistingUserDocByEmail(cleanEmail);
      if (existing) authUid = existing.uid;
      resetStatus = await dispatchPasswordSetupEmail(auth, cleanEmail);
    } else if (err?.code === 'auth/invalid-email') {
      throw new Error(`Invalid email format: ${cleanEmail}`);
    } else if (err?.code === 'auth/operation-not-allowed') {
      throw new Error('Email/Password sign-in is disabled in Firebase Authentication Console.');
    } else {
      throw err;
    }
  }

  const collegeId = faculty.collegeId || adminUser.collegeId;
  if (authUid && !authUid.startsWith('UID_')) {
    const userDoc: User = {
      uid: authUid,
      name: faculty.name,
      email: cleanEmail,
      role: 'TEACHER',
      collegeId,
      departmentId: faculty.departmentId || adminUser.departmentId || 'DEP_1791378689578',
      phone: faculty.phone || '',
      designation: faculty.designation || 'Faculty',
      specialization: faculty.specialization || '',
      qualification: faculty.qualification || '',
      experience: faculty.experience || '',
      expertise: faculty.expertise || '',
      active: true,
      createdAt: Date.now(),
    };
    await setDoc(doc(db, COLLECTIONS.USERS, authUid), userDoc, { merge: true });
  }

  const targetDocId = await resolveActualDocId(COLLECTIONS.FACULTY, faculty);
  if (targetDocId) {
    const facUpdates: Record<string, any> = {
      email: cleanEmail,
      authProvisioned: true,
      provisionStatus: 'PROVISIONED',
      provisionedAt: Date.now(),
    };
    if (authUid && !authUid.startsWith('UID_')) facUpdates.uid = authUid;
    await setDoc(doc(db, COLLECTIONS.FACULTY, targetDocId), facUpdates, { merge: true });
  }

  if (createdNew) {
    if (customPassword) {
      return `Login created for ${faculty.name} (${cleanEmail}) with the temporary password set (verification email sent).`;
    }
    return resetStatus === 'sent'
      ? `Login created (${authUid}) and password-setup email dispatched to ${cleanEmail}.`
      : `Login created (${authUid}) for ${cleanEmail} (password reset notice: ${resetStatus}).`;
  }

  if (customPassword) {
    return `Firebase Auth account already exists for ${cleanEmail} — existing passwords cannot be overwritten here. ${
      resetStatus === 'sent'
        ? `A password-reset email was sent to ${cleanEmail} instead.`
        : `Reset email status: ${resetStatus}.`
    }`;
  }

  return resetStatus === 'sent'
    ? `Existing Firebase Auth account linked for ${cleanEmail} and password-reset email dispatched.`
    : `Existing Firebase Auth account linked for ${cleanEmail} (password reset status: ${resetStatus}).`;
}

/**
 * Provisions a Student Firebase Authentication account using an isolated secondary
 * FirebaseAuth instance, mirroring Android StudentProvisioningManager.java.
 */
export async function provisionStudentAccount(
  student: Student,
  adminUser: User,
  options?: ProvisionOptions
): Promise<string> {
  const cleanEmail = (options?.emailOverride ?? student.email ?? '').trim().toLowerCase();
  if (!cleanEmail || !isValidEmailFormat(cleanEmail)) {
    throw new Error('Please enter a valid email address to provision student login.');
  }
  const customPassword = options?.initialPassword?.trim() || '';
  if (customPassword && customPassword.length < 6) {
    throw new Error('Initial password must be at least 6 characters.');
  }

  const secondaryAuth = getSecondaryAuth('StudentProvisioningWebApp');
  let authUid = student.uid && !student.uid.startsWith('UID_') ? student.uid : '';
  let createdNew = false;
  let resetStatus = 'not_needed';

  try {
    const passwordToUse = customPassword || generateTempPassword();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, passwordToUse);
    authUid = cred.user.uid;
    createdNew = true;
    await sendEmailVerification(cred.user).catch(() => {});
    if (!customPassword) {
      resetStatus = await dispatchPasswordSetupEmail(secondaryAuth, cleanEmail);
    }
    await signOut(secondaryAuth).catch(() => {});
  } catch (err: any) {
    await signOut(secondaryAuth).catch(() => {});
    if (err?.code === 'auth/email-already-in-use') {
      const existing = await findExistingUserDocByEmail(cleanEmail);
      if (existing) authUid = existing.uid;
      resetStatus = await dispatchPasswordSetupEmail(auth, cleanEmail);
    } else if (err?.code === 'auth/invalid-email') {
      throw new Error(`Invalid email format: ${cleanEmail}`);
    } else if (err?.code === 'auth/operation-not-allowed') {
      throw new Error('Email/Password sign-in is disabled in Firebase Authentication Console.');
    } else {
      throw err;
    }
  }

  const collegeId = student.collegeId || adminUser.collegeId;
  if (authUid && !authUid.startsWith('UID_')) {
    const userDoc: User = {
      uid: authUid,
      name: student.name,
      email: cleanEmail,
      role: 'STUDENT',
      collegeId,
      departmentId: student.departmentId || adminUser.departmentId || 'DEP_1791378689578',
      phone: student.phone || '',
      usn: student.usn,
      semester: String(student.semester || 7),
      sectionId: student.section || 'A',
      active: true,
      createdAt: Date.now(),
    };
    await setDoc(doc(db, COLLECTIONS.USERS, authUid), userDoc, { merge: true });
  }

  const targetDocId = await resolveActualDocId(COLLECTIONS.STUDENTS, student);
  if (targetDocId) {
    const stuUpdates: Record<string, any> = {
      email: cleanEmail,
      authProvisioned: true,
      provisionStatus: 'PROVISIONED',
      provisionedAt: Date.now(),
    };
    if (authUid && !authUid.startsWith('UID_')) stuUpdates.uid = authUid;
    await setDoc(doc(db, COLLECTIONS.STUDENTS, targetDocId), stuUpdates, { merge: true });
  }

  if (createdNew) {
    if (customPassword) {
      return `Login created for ${student.name} (${cleanEmail}) with the temporary password set (verification email sent).`;
    }
    return resetStatus === 'sent'
      ? `Student login created (${authUid}) and password-setup email sent to ${cleanEmail}.`
      : `Student login created (${authUid}) for ${cleanEmail} (password reset notice: ${resetStatus}).`;
  }

  if (customPassword) {
    return `Firebase Auth account already exists for ${cleanEmail} — existing passwords cannot be overwritten here. ${
      resetStatus === 'sent'
        ? `A password-reset email was sent to ${cleanEmail} instead.`
        : `Reset email status: ${resetStatus}.`
    }`;
  }

  return resetStatus === 'sent'
    ? `Existing student Firebase Auth account linked for ${cleanEmail} and password-reset email dispatched.`
    : `Existing student Firebase Auth account linked for ${cleanEmail} (password reset status: ${resetStatus}).`;
}
