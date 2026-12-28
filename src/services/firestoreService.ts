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
  signInWithEmailAndPassword,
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

export function isPlaceholderUid(uid?: string | null): boolean {
  if (!uid) return true;
  const u = String(uid).trim();
  if (!u) return true;
  return (
    u.startsWith('UID_') ||
    u.startsWith('AUTH_') ||
    u.startsWith('FAC_') ||
    u.startsWith('STU_') ||
    u.startsWith('USR_')
  );
}

async function getCallerAuthDebugSummary(): Promise<string> {
  try {
    const uid = auth.currentUser?.uid;
    if (!uid) return 'no-auth';
    const snap = await getDoc(doc(db, COLLECTIONS.USERS, uid));
    if (!snap.exists()) return `users/${uid}:MISSING`;
    const d = snap.data() as any;
    return `users/${uid}={role:${d.role},active:${d.active},acct:${d.accountStatus},st:${d.status},appr:${d.approvalStatus},del:${d.deleted},col:${d.collegeId}}`;
  } catch (e: any) {
    return `diag-err:${e?.message || e}`;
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
  record: { id?: string; email?: string; usn?: string; collegeId?: string },
  fallbackCollegeId?: string
): Promise<string> {
  const regId = docIdRegistry.get(record as object);
  if (regId) {
    try {
      const snap = await getDoc(doc(db, colName, regId));
      if (snap.exists()) return regId;
    } catch {
      // Ignore permission/missing doc on speculative ID lookup
    }
  }
  if (record.id) {
    try {
      const snap = await getDoc(doc(db, colName, record.id));
      if (snap.exists()) return record.id;
    } catch {
      // Ignore permission/missing doc on speculative ID lookup
    }
    const effectiveCollegeId = record.collegeId || fallbackCollegeId;
    try {
      const q = effectiveCollegeId
        ? await getDocs(
            query(
              collection(db, colName),
              where('collegeId', '==', effectiveCollegeId),
              where('id', '==', record.id)
            )
          )
        : await getDocs(query(collection(db, colName), where('id', '==', record.id)));
      if (!q.empty) return q.docs[0].id;
    } catch {
      // Ignore fallback query errors
    }
  }
  if (record.usn) {
    try {
      const snap = await getDoc(doc(db, colName, record.usn));
      if (snap.exists()) return record.usn;
    } catch {
      // Ignore permission/missing doc
    }
    const effectiveCollegeId = record.collegeId || fallbackCollegeId;
    if (effectiveCollegeId) {
      try {
        const q = await getDocs(
          query(
            collection(db, colName),
            where('collegeId', '==', effectiveCollegeId),
            where('usn', '==', record.usn)
          )
        );
        if (!q.empty) return q.docs[0].id;
      } catch {
        // Ignore fallback query errors
      }
    }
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
  let authUid = !isPlaceholderUid(faculty.uid) ? String(faculty.uid).trim() : '';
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
      if (!authUid) {
        try {
          const existing = await findExistingUserDocByEmail(cleanEmail);
          if (existing && !isPlaceholderUid(existing.uid)) {
            authUid = existing.uid;
          } else if (existing && !isPlaceholderUid(existing.data?.uid)) {
            authUid = String(existing.data.uid).trim();
          }
        } catch {
          // Ignore lookup miss
        }
      }
      if (!authUid && customPassword) {
        try {
          const signInCred = await signInWithEmailAndPassword(secondaryAuth, cleanEmail, customPassword);
          authUid = signInCred.user.uid;
          await signOut(secondaryAuth).catch(() => {});
        } catch {
          await signOut(secondaryAuth).catch(() => {});
        }
      }
      resetStatus = await dispatchPasswordSetupEmail(auth, cleanEmail);
    } else if (err?.code === 'auth/invalid-email') {
      throw new Error(`Invalid email format: ${cleanEmail}`);
    } else if (err?.code === 'auth/operation-not-allowed') {
      throw new Error('Email/Password sign-in is disabled in Firebase Authentication Console.');
    } else {
      throw err;
    }
  }

  const collegeId = (faculty.collegeId || adminUser.collegeId || '').trim();
  const safeName = String(faculty.name || cleanEmail.split('@')[0] || 'Faculty Member').trim().slice(0, 200);
  const safePhone = String(faculty.phone ?? '').trim().slice(0, 40);
  if (authUid && !isPlaceholderUid(authUid)) {
    const userDoc: User = {
      uid: authUid,
      name: safeName,
      email: cleanEmail,
      role: 'TEACHER',
      collegeId,
      departmentId: faculty.departmentId || adminUser.departmentId || 'DEP_1791378689578',
      phone: safePhone,
      designation: String(faculty.designation || 'Faculty').slice(0, 150),
      specialization: String(faculty.specialization || '').slice(0, 200),
      qualification: String(faculty.qualification || '').slice(0, 200),
      experience: String(faculty.experience || '').slice(0, 100),
      expertise: String(faculty.expertise || '').slice(0, 500),
      active: true,
      accountStatus: 'APPROVED',
      approvalStatus: 'approved',
      updatedAt: Date.now(),
      createdAt: Date.now(),
    } as User;
    try {
      await setDoc(doc(db, COLLECTIONS.USERS, authUid), userDoc, { merge: true });
    } catch (err: any) {
      const callerInfo = await getCallerAuthDebugSummary();
      throw new Error(
        `Permission error updating users/${authUid} (${callerInfo}): ${err?.message || err}`
      );
    }
  }

  const targetDocId = await resolveActualDocId(COLLECTIONS.FACULTY, faculty, collegeId);
  if (targetDocId) {
    const facUpdates: Record<string, any> = {
      collegeId,
      email: cleanEmail,
      phone: safePhone,
      authProvisioned: true,
      provisionStatus: 'PROVISIONED',
      provisionedAt: Date.now(),
      active: true,
      accountStatus: 'APPROVED',
      approvalStatus: 'approved',
    };
    if (authUid && !isPlaceholderUid(authUid)) facUpdates.uid = authUid;
    try {
      await setDoc(doc(db, COLLECTIONS.FACULTY, targetDocId), facUpdates, { merge: true });
    } catch (err: any) {
      const callerInfo = await getCallerAuthDebugSummary();
      throw new Error(
        `Permission error updating faculty/${targetDocId} (${callerInfo}): ${err?.message || err}`
      );
    }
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
  let authUid = !isPlaceholderUid(student.uid) ? String(student.uid).trim() : '';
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
      if (!authUid) {
        try {
          const existing = await findExistingUserDocByEmail(cleanEmail);
          if (existing && !isPlaceholderUid(existing.uid)) {
            authUid = existing.uid;
          } else if (existing && !isPlaceholderUid(existing.data?.uid)) {
            authUid = String(existing.data.uid).trim();
          }
        } catch {
          // Ignore lookup miss
        }
      }
      if (!authUid && customPassword) {
        try {
          const signInCred = await signInWithEmailAndPassword(secondaryAuth, cleanEmail, customPassword);
          authUid = signInCred.user.uid;
          await signOut(secondaryAuth).catch(() => {});
        } catch {
          await signOut(secondaryAuth).catch(() => {});
        }
      }
      resetStatus = await dispatchPasswordSetupEmail(auth, cleanEmail);
    } else if (err?.code === 'auth/invalid-email') {
      throw new Error(`Invalid email format: ${cleanEmail}`);
    } else if (err?.code === 'auth/operation-not-allowed') {
      throw new Error('Email/Password sign-in is disabled in Firebase Authentication Console.');
    } else {
      throw err;
    }
  }

  const collegeId = (student.collegeId || adminUser.collegeId || '').trim();
  const safeName = String(student.name || cleanEmail.split('@')[0] || 'Student').trim().slice(0, 200);
  const safePhone = String(student.phone ?? '').trim().slice(0, 40);
  const safeUsn = String(student.usn ?? '').trim().slice(0, 64);
  if (authUid && !isPlaceholderUid(authUid)) {
    const userDoc: User = {
      uid: authUid,
      name: safeName,
      email: cleanEmail,
      role: 'STUDENT',
      collegeId,
      departmentId: student.departmentId || adminUser.departmentId || 'DEP_1791378689578',
      phone: safePhone,
      usn: safeUsn,
      semester: String(student.semester || 7),
      sectionId: String(student.section || 'A'),
      active: true,
      accountStatus: 'APPROVED',
      approvalStatus: 'approved',
      updatedAt: Date.now(),
      createdAt: Date.now(),
    } as User;
    try {
      await setDoc(doc(db, COLLECTIONS.USERS, authUid), userDoc, { merge: true });
    } catch (err: any) {
      const callerInfo = await getCallerAuthDebugSummary();
      throw new Error(
        `Permission error updating users/${authUid} (${callerInfo}): ${err?.message || err}`
      );
    }
  }

  const targetDocId = await resolveActualDocId(COLLECTIONS.STUDENTS, student, collegeId);
  if (targetDocId) {
    const stuUpdates: Record<string, any> = {
      collegeId,
      email: cleanEmail,
      phone: safePhone,
      authProvisioned: true,
      provisionStatus: 'PROVISIONED',
      provisionedAt: Date.now(),
      active: true,
      accountStatus: 'APPROVED',
      approvalStatus: 'approved',
    };
    if (authUid && !isPlaceholderUid(authUid)) stuUpdates.uid = authUid;
    try {
      await setDoc(doc(db, COLLECTIONS.STUDENTS, targetDocId), stuUpdates, { merge: true });
    } catch (err: any) {
      const callerInfo = await getCallerAuthDebugSummary();
      throw new Error(
        `Permission error updating students/${targetDocId} (${callerInfo}): ${err?.message || err}`
      );
    }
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
