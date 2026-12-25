import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import { getFunctions, Functions } from 'firebase/functions';

// Connected to the exact same Firebase project as the Android app (app/google-services.json: campusschedulerai-pro)
// Using the official registered Web App inside campusschedulerai-pro
export const firebaseConfig = {
  apiKey: "AIzaSyAG-9yHmpoAB8zJxATXh76vYS3-udAlq0U",
  authDomain: "campusschedulerai-pro.firebaseapp.com",
  projectId: "campusschedulerai-pro",
  storageBucket: "campusschedulerai-pro.firebasestorage.app",
  messagingSenderId: "20245645503",
  appId: "1:20245645503:web:a5f8ec79237ae88850de0a",
  measurementId: "G-Z691D0GK5D"
};

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
} catch {
  dbInstance = getFirestore(app);
}
export const db: Firestore = dbInstance;
export const storage: FirebaseStorage = getStorage(app);
export const functions: Functions = getFunctions(app);

/**
 * Isolated secondary FirebaseApp instance so College Admins / Owners can
 * provision new Teacher/Student Auth accounts without signing out their active session.
 * Mirrors Android TeacherProvisioningManager & StudentProvisioningManager.
 */
export function getSecondaryAuth(appName: string): Auth {
  const existing = getApps().find((a) => a.name === appName);
  const secondaryApp = existing || initializeApp(firebaseConfig, appName);
  return getAuth(secondaryApp);
}

// Canonical Firestore collection names matching Android FirebaseHelper.java
export const COLLECTIONS = {
  USERS: "users",
  OFFICIAL_OWNERS: "officialOwners",
  COLLEGES: "colleges",
  DEPARTMENTS: "departments",
  SEMESTERS: "semesters",
  SECTIONS: "sections",
  CLASSROOMS: "classrooms",
  LABORATORIES: "laboratories",
  FACULTY: "faculty",
  STUDENTS: "students",
  SUBJECTS: "subjects",
  CLASS_ASSIGNMENTS: "classAssignments",
  CLASS_SESSIONS: "classSessions",
  TIMETABLES: "timetables",
  ATTENDANCE: "attendance",
  ASSIGNMENTS: "assignments",
  ASSIGNMENT_SUBMISSIONS: "assignmentSubmissions",
  RESOURCES: "resources",
  QUIZZES: "quizzes",
  QUIZ_ATTEMPTS: "quizAttempts",
  DISCUSSION_POSTS: "discussionPosts",
  LEAVE_REQUESTS: "leaveRequests",
  SUBSTITUTIONS: "substitutions",
  EXAMS: "exams",
  IA_TIMETABLES: "iaTimetables",
  REMINDERS: "reminders",
  NOTIFICATIONS: "notifications",
  PLATFORM_UPDATES: "platformUpdates",
  ANALYTICS_REPORTS: "analyticsReports",
  PROFILE_CHANGE_REQUESTS: "profile_change_requests",
  USER_INVITATIONS: "user_invitations",
  SYLLABI: "syllabi",
  SCHEDULES: "schedules",
  ANNOUNCEMENTS: "announcements",
  USER_NOTIFICATIONS: "userNotifications",
  COLLEGE_REGISTRATIONS: "collegeRegistrations",
  COLLEGE_PAYMENTS: "collegePayments",
  SUBSCRIPTION_PLANS: "subscriptionPlans",
  SUBSCRIPTION_RECORDS: "subscriptionRecords",
  PLATFORM_CONFIG: "platformConfig",
  OWNER_AUDIT_LOGS: "ownerAuditLogs",
  FEEDBACK_REQUESTS: "feedbackRequests",
  FEEDBACK_RESPONSES: "feedbackResponses",
  USER_REGISTRATION_REQUESTS: "user_registration_requests",
  MEDICAL_ATTENDANCE_CLAIMS: "medicalAttendanceClaims",
} as const;
