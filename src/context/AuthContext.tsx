import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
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
  onSnapshot,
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
    departmentId?: string;
    departmentName?: string;
    subjectName?: string;
    designation?: string;
    qualification?: string;
    employeeId?: string;
    usn?: string;
    semester?: string;
    semesterNumber?: number;
    section?: string;
    batch?: string;
  }) => Promise<{ user: User; pendingApproval: boolean; message: string }>;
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
  email: string,
  options?: { collegeId?: string; allowFullScan?: boolean; rawEmail?: string }
): Promise<DocumentSnapshot | null> {
  const collegeId = options?.collegeId?.trim();
  const allowFullScan = options?.allowFullScan === true;
  const rawEmail = (options?.rawEmail || '').trim();

  if (uid) {
    try {
      const direct = await getDoc(doc(db, colName, uid));
      if (direct.exists()) return direct;
    } catch {
      // Non-fatal: doc may not exist or require query constraint
    }

    if (collegeId) {
      try {
        const byCollegeUid = await getDocs(
          query(collection(db, colName), where('collegeId', '==', collegeId), where('uid', '==', uid))
        );
        if (!byCollegeUid.empty) return byCollegeUid.docs[0];
      } catch {}
    }

    try {
      const byUidField = await getDocs(query(collection(db, colName), where('uid', '==', uid)));
      if (!byUidField.empty) return byUidField.docs[0];
    } catch {}
  }

  if (email) {
    try {
      const byKey = await getDoc(doc(db, colName, emailToKey(email)));
      if (byKey.exists() && normalizeEmail(byKey.data()?.email) === email) return byKey;
    } catch {}

    if (collegeId) {
      try {
        const byCollegeEmail = await getDocs(
          query(collection(db, colName), where('collegeId', '==', collegeId), where('email', '==', email))
        );
        if (!byCollegeEmail.empty) return byCollegeEmail.docs[0];
      } catch {}
    }

    try {
      const exact = await getDocs(query(collection(db, colName), where('email', '==', email)));
      if (!exact.empty) return exact.docs[0];
    } catch {}

    if (rawEmail && rawEmail !== email) {
      try {
        const exactRaw = await getDocs(query(collection(db, colName), where('email', '==', rawEmail)));
        if (!exactRaw.empty) return exactRaw.docs[0];
      } catch {}
    }

    if (allowFullScan) {
      try {
        // Case-insensitive fallback when existing Android records store mixed-case emails (users collection only)
        const allSnap = await getDocs(collection(db, colName));
        const matched = allSnap.docs.find((d) => normalizeEmail(d.data()?.email) === email);
        if (matched) return matched;
      } catch {}
    }
  }

  return null;
}

async function resolveStandardUserProfile(fbUser: FirebaseUser): Promise<User | null> {
  const uid = fbUser.uid;
  const rawEmail = (fbUser.email || '').trim();
  const email = normalizeEmail(rawEmail);

  let resolvedUser: User | null = null;

  // 1. Existing user profile in users collection (read-only — never create duplicates or overwrite)
  const existingUserDoc = await findDocByUidOrEmail(COLLECTIONS.USERS, uid, email, {
    allowFullScan: true,
    rawEmail,
  });
  if (existingUserDoc) {
    resolvedUser = { ...(existingUserDoc.data() as User), uid };
  }

  // 2. Existing teacher profile in faculty collection (only needed for Teachers or missing users fallback)
  const resolvedRoleUpper = (resolvedUser?.role || '').trim().toUpperCase();
  if (!resolvedUser || resolvedRoleUpper === 'TEACHER' || resolvedRoleUpper === 'FACULTY') {
    try {
      const facDoc = await findDocByUidOrEmail(COLLECTIONS.FACULTY, uid, email, {
        collegeId: resolvedUser?.collegeId,
        rawEmail,
      });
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
    } catch {
      // Non-fatal if user already resolved from users collection
    }
  }

  // 3. Existing student profile in students collection (matches Android LoginActivity fallback 3, read-only)
  if (!resolvedUser) {
    try {
      const stuDoc = await findDocByUidOrEmail(COLLECTIONS.STUDENTS, uid, email, { rawEmail });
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
    } catch {
      // Non-fatal fallback
    }
  }

  // 4. Pre-provisioned invitation lookup (read-only)
  if (!resolvedUser && email) {
    try {
      const invDoc = await findDocByUidOrEmail(COLLECTIONS.USER_INVITATIONS, '', email, { rawEmail });
      if (invDoc?.exists()) {
        const inv = invDoc.data() as any;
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
    } catch {
      // Ignore if no invitation exists
    }
  }

  if (!resolvedUser) return null;

  // Hydrate Student latest semester/section/USN in memory without modifying Firestore
  if (resolvedUser.role?.toUpperCase() === 'STUDENT' && email) {
    try {
      const stuDoc = await findDocByUidOrEmail(COLLECTIONS.STUDENTS, uid, email, {
        collegeId: resolvedUser.collegeId,
        rawEmail,
      });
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

  // Enforce strict approval, rejection, deactivation, and college activation checks
  const acctStatus = (resolvedUser.accountStatus || (resolvedUser as any).status || '').trim().toUpperCase();
  const approvalStatus = (resolvedUser.approvalStatus || '').trim().toLowerCase();
  const roleUpper = (resolvedUser.role || '').trim().toUpperCase();

  if (resolvedUser.deleted === true || acctStatus === 'ARCHIVED') {
    throw new Error(
      'This account has been archived and removed from portal access. Contact the Platform Owner or your Administrator.'
    );
  }
  if (acctStatus === 'REJECTED' || approvalStatus === 'rejected') {
    const reasonSuffix = resolvedUser.rejectionReason
      ? ` Reason: ${resolvedUser.rejectionReason}`
      : '';
    throw new Error(
      `Your registration request was rejected by the ${
        roleUpper === 'COLLEGE_ADMIN' ? 'Official Owner' : 'College Administrator'
      }.${reasonSuffix}`
    );
  }
  if (acctStatus === 'PENDING' || acctStatus === 'PENDING_APPROVAL' || approvalStatus === 'pending') {
    if (roleUpper === 'COLLEGE_ADMIN') {
      throw new Error(
        'Your College Admin registration is pending verification and approval from the Official Owner. You can sign in once activated.'
      );
    }
    throw new Error(
      'Your account is waiting for College Admin approval. You can log in after your account has been approved.'
    );
  }
  if (acctStatus === 'DEACTIVATED' || acctStatus === 'SUSPENDED' || (resolvedUser.active === false && acctStatus !== 'APPROVED' && acctStatus !== 'ACTIVE')) {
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
      'Your account has been deactivated. Protected modules are blocked until reactivated by your College Administrator or Platform Owner.'
    );
  }

  // Hydrate College Identity in memory & verify college subscription/activation status
  const targetCollegeId = resolvedUser.collegeId?.trim() || 'COLLEGE_1789406176044';
  resolvedUser.collegeId = targetCollegeId;
  if (targetCollegeId !== 'GLOBAL_SYSTEM_OWNER') {
    const col = await resolveCollege(targetCollegeId, true);
    if (
      roleUpper !== 'OFFICIAL_OWNER' &&
      (col.active === false ||
        col.subscriptionStatus === 'SUBSCRIPTION_EXPIRED' ||
        col.subscriptionStatus === 'REJECTED' ||
        col.subscriptionStatus === 'SUSPENDED' ||
        col.subscriptionStatus === 'PAYMENT_PENDING' ||
        col.subscriptionStatus === 'SUBMITTED_FOR_VERIFICATION')
    ) {
      const stLabel = (col.subscriptionStatus || 'PENDING_ACTIVATION').replace(/_/g, ' ');
      throw new Error(
        `${col.name || 'Your college'} is currently ${stLabel}. Dashboard access is blocked until college activation by the Official Owner (Support: 6363351710).`
      );
    }
    resolvedUser.collegeName = col.name;
    resolvedUser.collegeAddress = col.address;
    resolvedUser.collegeCode = col.code;
  }

  if (resolvedUser.themePreference === 'dark' || resolvedUser.themePreference === 'light') {
    try {
      window.dispatchEvent(new CustomEvent('campus-theme-sync', { detail: resolvedUser.themePreference }));
    } catch {}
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
  const registeringRef = useRef(false);

  const loadProfileForSession = async (fbUser: FirebaseUser | null) => {
    if (registeringRef.current) {
      return;
    }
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

  // Keep signed-in user profile synchronized in real time when Admin/Owner approves profile changes
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid || !currentUser) return;
    if ((currentUser.role || '').toUpperCase() === 'OFFICIAL_OWNER') return;

    const unsub = onSnapshot(
      doc(db, COLLECTIONS.USERS, uid),
      (snap) => {
        if (!snap.exists() || registeringRef.current) return;
        const data = snap.data() as any;
        const acctStatus = String(data.accountStatus || '').toUpperCase();
        if (data.active === false || acctStatus === 'DEACTIVATED' || acctStatus === 'ARCHIVED') {
          loadProfileForSession(auth.currentUser);
          return;
        }
        setCurrentUser((prev) => {
          if (!prev) return prev;
          const nextName = data.name ?? prev.name;
          const nextPhone = data.phone ?? prev.phone;
          const nextSemester = data.semester != null ? String(data.semester) : prev.semester;
          const nextSection = data.sectionId ?? data.section ?? prev.sectionId;
          const nextPhoto = data.photoUrl ?? prev.photoUrl;
          if (
            nextName === prev.name &&
            nextPhone === prev.phone &&
            nextSemester === prev.semester &&
            nextSection === prev.sectionId &&
            nextPhoto === prev.photoUrl
          ) {
            return prev;
          }
          return {
            ...prev,
            name: nextName,
            phone: nextPhone,
            semester: nextSemester,
            sectionId: nextSection,
            photoUrl: nextPhoto,
          };
        });
      },
      () => {}
    );
    return () => unsub();
  }, [firebaseUser?.uid, currentUser?.role]);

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
    const ownerDoc = await findDocByUidOrEmail(COLLECTIONS.OFFICIAL_OWNERS, cred.user.uid, normEmail, {
      rawEmail: cred.user.email || cleanEmail,
    });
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
    departmentId?: string;
    departmentName?: string;
    subjectName?: string;
    designation?: string;
    qualification?: string;
    employeeId?: string;
    usn?: string;
    semester?: string;
    semesterNumber?: number;
    section?: string;
    batch?: string;
  }) => {
    const cleanEmail = normalizeEmail(payload.email);
    const requestedRole = (payload.role || 'STUDENT').trim().toUpperCase();
    if (requestedRole === 'OFFICIAL_OWNER' || requestedRole === 'COLLEGE_ADMIN') {
      throw new Error(
        requestedRole === 'COLLEGE_ADMIN'
          ? 'Please complete the College Registration & Subscription workflow for College Admin.'
          : 'Official Owner accounts cannot be created via public registration.'
      );
    }

    sessionStorage.setItem('campus_portal_mode', 'STANDARD');
    registeringRef.current = true;
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, cleanEmail, payload.password);
    } catch (err: any) {
      registeringRef.current = false;
      if (err?.code === 'auth/email-already-in-use') {
        throw new Error(
          'This email is already registered in Firebase Authentication. Please sign in on the Login page or reset your password.'
        );
      }
      throw err;
    }

    const uid = cred.user.uid;
    const now = Date.now();
    await sendEmailVerification(cred.user).catch(() => {});

    const cleanName = payload.name.trim();
    const cleanPhone = (payload.phone || '').trim();
    const colId = payload.collegeId || 'COLLEGE_1789406176044';
    const colName = payload.collegeName || 'CampusSchedulerAI Institution';
    const deptId = (payload.departmentId || 'DEP_CSE').trim();
    const deptName = (payload.departmentName || 'Computer Science and Engineering').trim();
    const semNum = payload.semesterNumber || Number(String(payload.semester || '1').replace(/[^0-9]/g, '')) || 1;
    const cleanSection = (payload.section || 'A').trim().toUpperCase();
    const cleanBatch = (payload.batch || 'ALL').trim().toUpperCase();
    const cleanUsn = (payload.usn || '').trim().toUpperCase();
    const cleanSubject = (payload.subjectName || '').trim();
    const cleanEmpId = (payload.employeeId || `EMP_${uid.slice(0, 6).toUpperCase()}`).trim();
    const reqId = `URR_${now}_${uid.slice(0, 6)}`;
    const facDocId = `FAC_${uid}`;
    const stuDocId = `STU_${uid}`;

    const user: User = {
      uid,
      name: cleanName,
      email: cleanEmail,
      role: requestedRole,
      collegeId: colId,
      collegeName: colName,
      departmentId: deptId,
      departmentName: deptName,
      phone: cleanPhone,
      active: false,
      accountStatus: 'PENDING',
      approvalStatus: 'pending',
      createdAt: now,
      ...(requestedRole === 'TEACHER'
        ? {
            facultyId: facDocId,
            designation: payload.designation || 'Assistant Professor',
            qualification: payload.qualification || '',
            specialization: cleanSubject,
            subjects: cleanSubject ? [cleanSubject] : [],
          }
        : {
            usn: cleanUsn,
            semester: `Semester ${semNum}`,
            sectionId: cleanSection,
          }),
    };

    try {
      await setDoc(doc(db, COLLECTIONS.USERS, uid), user);

      if (requestedRole === 'TEACHER') {
        await setDoc(doc(db, COLLECTIONS.FACULTY, facDocId), {
          id: facDocId,
          uid,
          collegeId: colId,
          collegeName: colName,
          departmentId: deptId,
          departmentName: deptName,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          employeeId: cleanEmpId,
          designation: payload.designation || 'Assistant Professor',
          qualification: payload.qualification || '',
          specialization: cleanSubject,
          subjectName: cleanSubject,
          maxWeeklyHours: 18,
          active: false,
          accountStatus: 'PENDING',
          approvalStatus: 'pending',
          createdAt: now,
        });
      } else {
        await setDoc(doc(db, COLLECTIONS.STUDENTS, stuDocId), {
          id: stuDocId,
          uid,
          collegeId: colId,
          collegeName: colName,
          departmentId: deptId,
          departmentName: deptName,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          usn: cleanUsn,
          semester: semNum,
          section: cleanSection,
          sectionId: cleanSection,
          batch: cleanBatch,
          active: false,
          accountStatus: 'PENDING',
          approvalStatus: 'pending',
          createdAt: now,
        });
      }

      await setDoc(doc(db, COLLECTIONS.USER_REGISTRATION_REQUESTS, reqId), {
        id: reqId,
        userUid: uid,
        fullName: cleanName,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        requestedRole,
        role: requestedRole,
        collegeId: colId,
        collegeName: colName,
        departmentId: deptId,
        departmentName: deptName,
        ...(requestedRole === 'TEACHER'
          ? {
              employeeId: cleanEmpId,
              subjectName: cleanSubject,
              designation: payload.designation || 'Assistant Professor',
              qualification: payload.qualification || '',
              facultyDocId: facDocId,
            }
          : {
              usn: cleanUsn,
              semester: `Semester ${semNum}`,
              semesterNumber: semNum,
              section: cleanSection,
              batch: cleanBatch,
              studentDocId: stuDocId,
            }),
        status: 'PENDING',
        approvalStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      });

      const notifId = `NOTIF_REG_REQ_${now}`;
      await setDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notifId), {
        id: notifId,
        collegeId: colId,
        targetCollegeIds: [colId],
        title: `New ${requestedRole === 'TEACHER' ? 'Teacher' : 'Student'} Registration Approval Needed`,
        message: `${cleanName} (${cleanEmail}) registered as ${requestedRole} under ${deptName}. Open User Registration Requests to Approve or Reject.`,
        type: 'IMPORTANT',
        category: 'IMPORTANT',
        recipientRole: 'COLLEGE_ADMIN',
        targetRoles: ['COLLEGE_ADMIN'],
        senderRole: requestedRole,
        senderName: cleanName,
        timestamp: String(now),
        createdAt: now,
      });
    } finally {
      // Newly registered Teacher/Student must remain pending & blocked until College Admin approves
      sessionStorage.removeItem('campus_portal_mode');
      await signOut(auth).catch(() => {});
      setFirebaseUser(null);
      setCurrentUser(null);
      registeringRef.current = false;
    }

    return {
      user,
      pendingApproval: true,
      message:
        'Registration submitted successfully. Your account is waiting for College Admin approval. You can log in after your account has been approved.',
    };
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
