import {
  collection,
  deleteDoc,
  doc,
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
  return snap.docs.map((d) => ({ ...d.data(), id: (d.data() as any).id || d.id } as T));
}

export async function fetchAllCollection<T>(colName: string): Promise<T[]> {
  const snap = await getDocs(collection(db, colName));
  return snap.docs.map((d) => ({ ...d.data(), id: (d.data() as any).id || d.id } as T));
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

/**
 * Provisions a Faculty member's Firebase Authentication account using an isolated
 * secondary FirebaseAuth instance (admin session remains intact), dispatches
 * verification + password setup email, and links users/{authUid} + faculty/{id}.
 */
export async function provisionTeacherAccount(faculty: Faculty, adminUser: User): Promise<string> {
  const cleanEmail = (faculty.email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Valid email address is required to provision faculty login.');
  }

  const secondaryAuth = getSecondaryAuth('TeacherProvisioningWebApp');
  let authUid = faculty.uid || '';
  let createdNew = false;

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, generateTempPassword());
    authUid = cred.user.uid;
    createdNew = true;
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Non-fatal
    }
    try {
      await sendPasswordResetEmail(secondaryAuth, cleanEmail);
    } catch {
      await sendPasswordResetEmail(auth, cleanEmail);
    }
    await signOut(secondaryAuth);
  } catch (err: any) {
    await signOut(secondaryAuth).catch(() => {});
    if (err?.code === 'auth/email-already-in-use') {
      await sendPasswordResetEmail(auth, cleanEmail).catch(() => {});
      const existingUsers = await getDocs(
        query(collection(db, COLLECTIONS.USERS), where('email', '==', cleanEmail))
      );
      if (!existingUsers.empty) {
        authUid = existingUsers.docs[0].id;
      } else if (!authUid) {
        authUid = `UID_${faculty.id}`;
      }
    } else {
      throw err;
    }
  }

  const collegeId = faculty.collegeId || adminUser.collegeId;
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
  await updateDoc(doc(db, COLLECTIONS.FACULTY, faculty.id), {
    uid: authUid,
    email: cleanEmail,
    authProvisioned: true,
    provisionStatus: 'PROVISIONED',
    provisionedAt: Date.now(),
  });

  return createdNew
    ? `Auth account created (${authUid}) and password setup link sent to ${cleanEmail}.`
    : `Existing Auth user linked (${authUid}) and password reset email dispatched to ${cleanEmail}.`;
}

/**
 * Provisions a Student Firebase Authentication account using an isolated secondary
 * FirebaseAuth instance, mirroring Android StudentProvisioningManager.java.
 */
export async function provisionStudentAccount(student: Student, adminUser: User): Promise<string> {
  const cleanEmail = (student.email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Valid email address is required to provision student login.');
  }

  const secondaryAuth = getSecondaryAuth('StudentProvisioningWebApp');
  let authUid = student.uid || '';
  let createdNew = false;

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, generateTempPassword());
    authUid = cred.user.uid;
    createdNew = true;
    await sendEmailVerification(cred.user).catch(() => {});
    await sendPasswordResetEmail(secondaryAuth, cleanEmail).catch(() =>
      sendPasswordResetEmail(auth, cleanEmail)
    );
    await signOut(secondaryAuth);
  } catch (err: any) {
    await signOut(secondaryAuth).catch(() => {});
    if (err?.code === 'auth/email-already-in-use') {
      await sendPasswordResetEmail(auth, cleanEmail).catch(() => {});
      const existingUsers = await getDocs(
        query(collection(db, COLLECTIONS.USERS), where('email', '==', cleanEmail))
      );
      if (!existingUsers.empty) {
        authUid = existingUsers.docs[0].id;
      } else if (!authUid) {
        authUid = `UID_${student.id}`;
      }
    } else {
      throw err;
    }
  }

  const collegeId = student.collegeId || adminUser.collegeId;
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
  await updateDoc(doc(db, COLLECTIONS.STUDENTS, student.id), {
    uid: authUid,
    email: cleanEmail,
    authProvisioned: true,
    provisionStatus: 'PROVISIONED',
    provisionedAt: Date.now(),
  });

  return createdNew
    ? `Student account created (${authUid}) and setup link dispatched to ${cleanEmail}.`
    : `Existing student account linked (${authUid}) and reset email sent to ${cleanEmail}.`;
}
