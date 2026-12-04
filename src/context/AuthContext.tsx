import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  DocumentSnapshot,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, COLLECTIONS } from '../config/firebase';
import { Faculty, Student, User } from '../types/models';
import { resolveCollege } from '../utils/collegeIdentity';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  currentUser: User | null;
  loading: boolean;
  loginStandard: (email: string, password: string) => Promise<{ user: User; emailVerified: boolean }>;
  loginOfficialOwner: (email: string, password: string) => Promise<User>;
  registerAccount: (payload: {
    name: string;
    email: string;
    password: string;
    phone: string;
    role: string;
    collegeId: string;
    collegeName: string;
  }) => Promise<User>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

function emailToKey(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

async function findDocByUidOrEmail(
  colName: string,
  uid: string,
  email: string
): Promise<DocumentSnapshot | null> {
  if (uid) {
    const direct = await getDoc(doc(db, colName, uid));
    if (direct.exists()) return direct;

    const byUidField = await getDocs(query(collection(db, colName), where('uid', '==', uid)));
    if (!byUidField.empty) return byUidField.docs[0];
  }

  if (email) {
    const byKey = await getDoc(doc(db, colName, emailToKey(email)));
    if (byKey.exists() && normalizeEmail(byKey.data()?.email) === email) return byKey;

    const exact = await getDocs(query(collection(db, colName), where('email', '==', email)));
    if (!exact.empty) return exact.docs[0];

    // Case-insensitive fallback when existing Android records store mixed-case emails
    const allSnap = await getDocs(collection(db, colName));
    const matched = allSnap.docs.find((d) => normalizeEmail(d.data()?.email) === email);
    if (matched) return matched;
  }

  return null;
}

async function resolveStandardUserProfile(fbUser: FirebaseUser): Promise<User | null> {
  const uid = fbUser.uid;
  const email = normalizeEmail(fbUser.email);

  let resolvedUser: User | null = null;

  // 1. Existing user profile in users collection (read-only — never create duplicates or overwrite)
  const existingUserDoc = await findDocByUidOrEmail(COLLECTIONS.USERS, uid, email);
  if (existingUserDoc) {
    resolvedUser = { ...(existingUserDoc.data() as User), uid };
  }

  // 2. Existing teacher profile in faculty collection (matches Android LoginActivity fallback 2, read-only)
  if (email || uid) {
    const facDoc = await findDocByUidOrEmail(COLLECTIONS.FACULTY, uid, email);
    if (facDoc) {
      const fac = facDoc.data() as Faculty;
      if (!resolvedUser) {
        resolvedUser = {
          uid,
          facultyId: facDoc.id,
          name: fac.name,
          email: normalizeEmail(fac.email) || email,
          role: 'TEACHER',
          collegeId: fac.collegeId || 'COLLEGE_1789406176044',
          departmentId: fac.departmentId || 'DEP_1791378689578',
          phone: fac.phone || '',
          designation: fac.designation || 'Faculty',
          specialization: fac.specialization || '',
          qualification: fac.qualification || '',
          experience: fac.experience || '',
          expertise: fac.expertise || '',
          active: true,
        };
      } else {
        resolvedUser.facultyId = facDoc.id;
      }
    }
  }

  // 3. Existing student profile in students collection (matches Android LoginActivity fallback 3, read-only)
  if (!resolvedUser) {
    const stuDoc = await findDocByUidOrEmail(COLLECTIONS.STUDENTS, uid, email);
    if (stuDoc) {
      const stu = stuDoc.data() as Student;
      resolvedUser = {
        uid,
        name: stu.name,
        email: normalizeEmail(stu.email) || email,
        role: 'STUDENT',
        collegeId: stu.collegeId || 'COLLEGE_1789406176044',
        departmentId: stu.departmentId || 'DEP_1791378689578',
        phone: stu.phone || '',
        usn: stu.usn,
        semester: stu.semester > 0 ? `Semester ${stu.semester}` : 'Semester 7',
        sectionId: stu.section || 'A',
        active: true,
      };
    }
  }

  // 4. Pre-provisioned invitation lookup (read-only)
  if (!resolvedUser && email) {
    const invSnap = await getDoc(doc(db, COLLECTIONS.USER_INVITATIONS, emailToKey(email)));
    if (invSnap.exists()) {
      const inv = invSnap.data();
      resolvedUser = {
        uid,
        name: inv.name || fbUser.displayName || email,
        email,
        role: inv.role || 'STUDENT',
        collegeId: inv.collegeId || 'COLLEGE_1789406176044',
        departmentId: inv.departmentId || 'DEP_1791378689578',
        phone: inv.phone || '',
        usn: inv.usn || '',
        semester: inv.semester ? String(inv.semester) : undefined,
        sectionId: inv.section || inv.sectionId || undefined,
        active: true,
      };
    }
  }

  if (!resolvedUser) return null;

  // Hydrate Student latest semester/section/USN in memory without modifying Firestore
  if (resolvedUser.role?.toUpperCase() === 'STUDENT' && email) {
    try {
      const stuDoc = await findDocByUidOrEmail(COLLECTIONS.STUDENTS, uid, email);
      if (stuDoc) {
        const s = stuDoc.data() as Student;
        if (s.semester > 0) resolvedUser.semester = `Semester ${s.semester}`;
        if (s.section) resolvedUser.sectionId = s.section;
        if (s.usn) resolvedUser.usn = s.usn;
        if (s.name) resolvedUser.name = s.name;
      }
    } catch {
      // Non-fatal
    }
  }

  // Enforce Deactivated / Archived account protection
  const acctStatus = (resolvedUser.accountStatus || (resolvedUser as any).status || '').toUpperCase();
  if (resolvedUser.deleted === true || acctStatus === 'ARCHIVED') {
    throw new Error(
      'This account has been archived and removed from portal access. Contact the Platform Owner or your Administrator.'
    );
  }
  if (resolvedUser.active === false || acctStatus === 'DEACTIVATED') {
    if (
      resolvedUser.subscriptionStatus &&
      ['PAYMENT_PENDING', 'SUBMITTED_FOR_VERIFICATION', 'REJECTED'].includes(
        resolvedUser.subscriptionStatus
      )
    ) {
      throw new Error(
        `Your college subscription status is ${resolvedUser.subscriptionStatus.replace(
          /_/g,
          ' '
        )}. Access will unlock once verified and activated by the Official Owner (Support: 6363351710).`
      );
    }
    throw new Error(
      'Your account has been deactivated by the Platform Owner. Protected modules are blocked until reactivated.'
    );
  }

  // Hydrate College Identity in memory & verify college subscription/activation status
  const targetCollegeId = resolvedUser.collegeId?.trim() || 'COLLEGE_1789406176044';
  resolvedUser.collegeId = targetCollegeId;
  if (targetCollegeId !== 'GLOBAL_SYSTEM_OWNER') {
    const col = await resolveCollege(targetCollegeId, true);
    if (
      resolvedUser.role?.toUpperCase() !== 'OFFICIAL_OWNER' &&
      (col.active === false || col.subscriptionStatus === 'SUBSCRIPTION_EXPIRED' || col.subscriptionStatus === 'REJECTED')
    ) {
      const stLabel = (col.subscriptionStatus || 'INACTIVE').replace(/_/g, ' ');
      throw new Error(
        `${col.name || 'Your college'} subscription is currently ${stLabel}. Please complete payment verification or contact the Official Owner (6363351710).`
      );
    }
    resolvedUser.collegeName = col.name;
    resolvedUser.collegeAddress = col.address;
    resolvedUser.collegeCode = col.code;
  }
  return resolvedUser;
}

async function resolveOfficialOwnerProfile(fbUser: FirebaseUser): Promise<User | null> {
  const uid = fbUser.uid;
  const email = normalizeEmail(fbUser.email);

  const ownerDoc = await findDocByUidOrEmail(COLLECTIONS.OFFICIAL_OWNERS, uid, email);
  const ownerData: any = ownerDoc?.exists() ? ownerDoc.data() : null;

  if (!ownerData) return null;
  if (ownerData.active !== true) {
    throw new Error('Your Official Owner access is currently inactive.');
  }
  if (ownerData.role !== 'OFFICIAL_OWNER') {
    throw new Error('This account is not assigned the OFFICIAL_OWNER role.');
  }

  return {
    uid,
    name: ownerData.name || fbUser.displayName || 'Official Owner',
    email: ownerData.email || fbUser.email || '',
    role: 'OFFICIAL_OWNER',
    collegeId: 'GLOBAL_SYSTEM_OWNER',
    collegeName: 'CampusSchedulerAI Platform Control',
    active: true,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfileForSession = async (fbUser: FirebaseUser | null) => {
    if (!fbUser) {
      setFirebaseUser(null);
      setCurrentUser(null);
      setLoading(false);
      return;
    }

    setFirebaseUser(fbUser);
    try {
      const portalMode = sessionStorage.getItem('campus_portal_mode');
      if (portalMode === 'OFFICIAL_OWNER') {
        try {
          const owner = await resolveOfficialOwnerProfile(fbUser);
          if (owner) {
            setCurrentUser(owner);
            setLoading(false);
            return;
          }
        } catch {
          // Fall through to standard profile if owner check fails
        }
      }

      const stdUser = await resolveStandardUserProfile(fbUser);
      if (stdUser) {
        setCurrentUser(stdUser);
      } else {
        // Fallback check officialOwners
        const owner = await resolveOfficialOwnerProfile(fbUser).catch(() => null);
        setCurrentUser(owner);
      }
    } catch {
      await signOut(auth).catch(() => {});
      setFirebaseUser(null);
      setCurrentUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      loadProfileForSession(fbUser);
    });
    return () => unsub();
  }, []);

  const loginStandard = async (email: string, password: string) => {
    const cleanEmail = email.trim();
    const normEmail = normalizeEmail(cleanEmail);
    sessionStorage.setItem('campus_portal_mode', 'STANDARD');
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    await cred.user.reload();

    // Resolve standard user profile from existing Firestore records (users / faculty / students / invitations)
    let user: User | null = null;
    try {
      user = await resolveStandardUserProfile(cred.user);
    } catch (err) {
      await signOut(auth).catch(() => {});
      throw err;
    }
    if (user) {
      setFirebaseUser(cred.user);
      setCurrentUser(user);
      return { user, emailVerified: cred.user.emailVerified };
    }

    // If not in standard collections, check if this authenticated Firebase user is an Official Owner
    const ownerDoc = await findDocByUidOrEmail(COLLECTIONS.OFFICIAL_OWNERS, cred.user.uid, normEmail);
    if (ownerDoc?.exists()) {
      await signOut(auth);
      sessionStorage.removeItem('campus_portal_mode');
      throw new Error('This Firebase account belongs to an Official Owner. Please sign in at /official-login.');
    }

    await signOut(auth);
    throw new Error(
      `Profile not found in Firestore under users/${cred.user.uid}. Please contact your College Administrator.`
    );
  };

  const loginOfficialOwner = async (email: string, password: string) => {
    sessionStorage.setItem('campus_portal_mode', 'OFFICIAL_OWNER');
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const owner = await resolveOfficialOwnerProfile(cred.user);
    if (!owner) {
      await signOut(auth);
      sessionStorage.removeItem('campus_portal_mode');
      throw new Error('This Firebase account is not authorized in officialOwners.');
    }
    setFirebaseUser(cred.user);
    setCurrentUser(owner);
    return owner;
  };

  const registerAccount = async (payload: {
    name: string;
    email: string;
    password: string;
    phone: string;
    role: string;
    collegeId: string;
    collegeName: string;
  }) => {
    const cleanEmail = normalizeEmail(payload.email);
    const requestedRole = (payload.role || 'STUDENT').trim().toUpperCase();
    if (requestedRole === 'OFFICIAL_OWNER') {
      throw new Error('Official Owner accounts cannot be created via public registration.');
    }

    // Prevent duplicating existing Android / Firebase Firestore records
    const [existingUser, existingFac, existingStu, existingOwner] = await Promise.all([
      findDocByUidOrEmail(COLLECTIONS.USERS, '', cleanEmail),
      findDocByUidOrEmail(COLLECTIONS.FACULTY, '', cleanEmail),
      findDocByUidOrEmail(COLLECTIONS.STUDENTS, '', cleanEmail),
      findDocByUidOrEmail(COLLECTIONS.OFFICIAL_OWNERS, '', cleanEmail),
    ]);
    if (existingUser || existingFac || existingStu || existingOwner) {
      throw new Error(
        'An account with this email already exists in CampusSchedulerAI. Please sign in on the Login page or use Forgot Password instead of registering again.'
      );
    }

    sessionStorage.setItem('campus_portal_mode', 'STANDARD');
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, cleanEmail, payload.password);
    } catch (err: any) {
      if (err?.code === 'auth/email-already-in-use') {
        throw new Error(
          'This email is already registered in Firebase Authentication. Please sign in on the Login page or reset your password.'
        );
      }
      throw err;
    }

    const uid = cred.user.uid;
    await sendEmailVerification(cred.user).catch(() => {});

    const user: User = {
      uid,
      name: payload.name.trim(),
      email: cleanEmail,
      role: requestedRole,
      collegeId: payload.collegeId || 'COLLEGE_1789406176044',
      collegeName: payload.collegeName || 'HKBK College of Engineering',
      departmentId: 'DEP_1791378689578',
      departmentName: 'Computer Science and Engineering',
      phone: payload.phone.trim(),
      active: true,
      createdAt: Date.now(),
    };

    await setDoc(doc(db, COLLECTIONS.USERS, uid), user);
    setFirebaseUser(cred.user);
    setCurrentUser(user);
    return user;
  };

  const sendResetEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserProfile = async () => {
    if (auth.currentUser) {
      await loadProfileForSession(auth.currentUser);
    }
  };

  const logout = async () => {
    sessionStorage.removeItem('campus_portal_mode');
    await signOut(auth);
    setFirebaseUser(null);
    setCurrentUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        currentUser,
        loading,
        loginStandard,
        loginOfficialOwner,
        registerAccount,
        sendResetEmail,
        resendVerification,
        refreshUserProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
