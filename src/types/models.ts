export type UserRole =
  | 'OFFICIAL_OWNER'
  | 'COLLEGE_ADMIN'
  | 'ADMIN'
  | 'HOD'
  | 'TEACHER'
  | 'STUDENT';

export interface User {
  uid: string;
  name: string;
  email: string;
  role: UserRole | string;
  collegeId: string;
  departmentId?: string;
  phone?: string;
  active?: boolean;
  createdAt?: number | any;
  subjects?: string[];
  specialization?: string;
  designation?: string;
  qualification?: string;
  experience?: string;
  expertise?: string;
  usn?: string;
  degree?: string;
  year?: string;
  semester?: string;
  sectionId?: string;
  collegeName?: string;
  admissionType?: string;
  departmentName?: string;
  collegeAddress?: string;
  collegeCode?: string;
  photoUrl?: string;
  facultyId?: string;
  accountStatus?: 'ACTIVE' | 'APPROVED' | 'DEACTIVATED' | 'PENDING' | 'REJECTED' | 'ARCHIVED' | string;
  approvalStatus?: 'pending' | 'approved' | 'rejected' | string;
  approvedByUid?: string;
  approvedAt?: number;
  rejectionReason?: string;
  themePreference?: 'light' | 'dark' | 'system' | string;
  subscriptionStatus?: string;
  deactivatedAt?: number;
  deleted?: boolean;
  archivedAt?: number;
}

export interface College {
  id: string;
  name: string;
  code: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  active: boolean;
  subscriptionStatus?:
    | 'PAYMENT_PENDING'
    | 'SUBMITTED_FOR_VERIFICATION'
    | 'PAYMENT_VERIFIED'
    | 'COLLEGE_ACTIVE'
    | 'SUBSCRIPTION_EXPIRED'
    | 'REJECTED'
    | string;
  subscriptionPlanId?: string;
  subscriptionPlanName?: string;
  billingCycle?: string;
  subscriptionExpiresAt?: number;
  subscriptionNoticeTitle?: string;
  subscriptionNoticeMessage?: string;
  subscriptionNoticeType?: string;
  subscriptionNoticeAt?: number;
  activatedAt?: number;
  activatedByEmail?: string;
  adminUid?: string;
  adminName?: string;
  adminEmail?: string;
  createdAt?: number;
}

export interface Department {
  id: string;
  collegeId: string;
  name: string;
  departmentName?: string;
  code: string;
  departmentCode?: string;
  hodName?: string;
  description?: string;
}

export interface Semester {
  id: string;
  collegeId: string;
  departmentId: string;
  semesterNumber: number;
  semesterName: string;
  academicYear: string;
}

export interface Section {
  id: string;
  collegeId: string;
  departmentId: string;
  departmentName?: string;
  semester: number;
  semesterNumber?: number;
  semesterId?: string;
  academicYear?: string;
  sectionName: string;
  studentCount: number;
  classTeacherId?: string;
  classTeacherUid?: string;
  classTeacherName?: string;
}

export interface Classroom {
  id: string;
  collegeId: string;
  roomNumber: string;
  buildingBlock?: string;
  building?: string;
  capacity: number;
  available: boolean;
  hasProjector?: boolean;
  hasSmartDisplay?: boolean;
  hasLabEquipment?: boolean;
  lab?: boolean;
  supportedSubjectIds?: string[];
  supportedSubjectNames?: string[];
}

export interface Laboratory {
  id: string;
  collegeId: string;
  departmentId?: string;
  labName: string;
  roomNumber: string;
  labNumber?: string;
  capacity: number;
  labType?: string;
  hasProjector?: boolean;
  hasSmartDisplay?: boolean;
  supportedSubjectIds?: string[];
  supportedSubjectNames?: string[];
}

export interface Faculty {
  id: string;
  uid?: string;
  collegeId: string;
  departmentId: string;
  name: string;
  email: string;
  phone?: string;
  designation: string;
  shortName?: string;
  qualification?: string;
  experience?: string;
  specialization?: string;
  expertise?: string;
  workloadHours?: number;
  maxWorkloadHours?: number;
  maxLoadPerWeek?: number;
  qualifiedSubjectIds?: string[];
  status?: string;
  authProvisioned?: boolean;
  provisionStatus?: string;
  provisionedAt?: number | any;
}

export interface Student {
  id: string;
  studentId?: string;
  uid?: string;
  collegeId: string;
  departmentId: string;
  usn: string;
  rollNumber?: string;
  name: string;
  email: string;
  phone?: string;
  semester: number;
  section: string;
  sectionName?: string;
  authProvisioned?: boolean;
  provisionStatus?: string;
  provisionedAt?: number | any;
}

export interface Subject {
  id: string;
  collegeId: string;
  departmentId: string;
  departmentName?: string;
  code: string;
  subjectCode?: string;
  name: string;
  subjectName?: string;
  type: 'Theory' | 'Lab' | string;
  category?: string;
  status?: string;
  semester: number;
  credits: number;
  weeklyHoursRequired: number;
  weeklyPeriods?: number;
  isLab?: boolean;
  lab?: boolean;
  labDuration?: number;
  requiresBatch?: boolean;
}

export interface ClassAssignment {
  id: string;
  assignmentId?: string;
  collegeId: string;
  departmentId: string;
  departmentName?: string;
  academicYear?: string;
  subjectId: string;
  subjectCode?: string;
  subjectName: string;
  facultyId: string;
  teacherUid?: string;
  teacherName: string;
  semester: number;
  section: string;
  sectionId?: string;
  sectionName?: string;
  classroomId?: string;
  roomName?: string;
  classType: 'Theory' | 'Lab' | string;
  batch?: 'ALL' | 'B1' | 'B2' | string;
  weeklyHours: number;
  credits?: number;
}

export interface TimeSlot {
  slotId: string;
  dayOfWeek: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
  breakSlot?: boolean;
}

export interface ClassSession {
  sessionId: string;
  classAssignmentId?: string;
  collegeId: string;
  departmentId?: string;
  subjectId: string;
  subjectCode?: string;
  subjectName: string;
  facultyId: string;
  teacherUid?: string;
  facultyName?: string;
  teacherName: string;
  facultyDesignation?: string;
  dayOfWeek: string;
  date?: string;
  startTime: string;
  endTime: string;
  semester: number;
  section: string;
  sectionId?: string;
  sectionName?: string;
  classroomId?: string;
  roomNumber: string;
  classType: string;
  isLab?: boolean;
  lab?: boolean;
  batch?: string;
  duration?: number;
  status?: string;
  substituteTeacherName?: string;
}

export interface TimetableSlot {
  id?: string;
  slotId?: string;
  timetableId?: string;
  collegeId?: string;
  sectionId?: string;
  sectionName?: string;
  dayOfWeek?: string;
  day?: string;
  periodIndex?: number;
  startTime: string;
  endTime: string;
  subjectId?: string;
  subjectCode?: string;
  subjectName: string;
  facultyId?: string;
  teacherUid?: string;
  facultyName?: string;
  teacherName: string;
  classroomId?: string;
  roomId?: string;
  roomNumber?: string;
  roomName?: string;
  classType?: string;
  isLab?: boolean;
  lab?: boolean;
  published?: boolean;
  batch?: string;
  duration?: number;
}

export interface Timetable {
  id: string;
  timetableId?: string;
  collegeId: string;
  departmentId: string;
  semester: number;
  section: string;
  academicYear: string;
  collegeName?: string;
  collegeAddress?: string;
  departmentName?: string;
  classTeacherId?: string;
  classTeacherName?: string;
  effectiveStartDate?: string;
  effectiveEndDate?: string;
  publishedBy?: string;
  title?: string;
  status: string;
  fitnessScore: number;
  hardConflictsCount: number;
  coordinatorName?: string;
  hodName?: string;
  principalName?: string;
  rationale?: string;
  createdAt?: number;
  publishedAt?: number;
  slots: TimetableSlot[];
}

export interface ConstraintEvaluationReport {
  constraintNumber: number;
  constraintName: string;
  passed: boolean;
  violationCount: number;
  affectedEntities: string[];
  calculatedPenalty: number;
  explanation: string;
}

export interface AttendanceRecord {
  id?: string;
  recordId?: string;
  collegeId: string;
  departmentId?: string;
  subjectId?: string;
  subjectName: string;
  facultyId?: string;
  teacherUid?: string;
  teacherName?: string;
  studentId: string;
  studentName: string;
  usn?: string;
  studentUsn?: string;
  date: string;
  slotId?: string;
  sessionId?: string;
  section?: string;
  semester?: number;
  present: boolean;
  status: 'PRESENT' | 'ABSENT' | string;
  timestamp?: number;
}

export interface LeaveRequest {
  id: string;
  leaveId?: string;
  requestId?: string;
  collegeId: string;
  applicantId: string;
  applicantUid?: string;
  applicantName: string;
  applicantRole: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  substitutedFacultyId?: string;
  substitutedFacultyName?: string;
  createdAt?: number;
}

export interface Exam {
  id: string;
  collegeId: string;
  departmentId?: string;
  semester: number;
  examName: string;
  examType?: string;
  subjectCode: string;
  subjectName: string;
  date: string;
  examDate?: string;
  startTime: string;
  endTime: string;
  hallNumber: string;
  roomNumber?: string;
  subjectId?: string;
  invigilatorName?: string;
}

export interface IATimetableItem {
  id: string;
  collegeId: string;
  departmentId: string;
  semester: number;
  iaName: string;
  subjectCode: string;
  subjectName: string;
  date: string;
  timeSlot: string;
  roomNo: string;
}

export interface Assignment {
  id: string;
  assignmentId?: string;
  collegeId: string;
  departmentId?: string;
  teacherUid?: string;
  facultyId?: string;
  teacherName?: string;
  subjectId?: string;
  subjectName: string;
  semesterId?: string;
  semesterName?: string;
  semester?: number | string;
  sectionId?: string;
  sectionName?: string;
  section?: string;
  batch?: string;
  subjectCode?: string;
  departmentName?: string;
  title: string;
  description: string;
  startDate?: string;
  dueDate?: number;
  dueDateStr: string;
  maxMarks: number;
  assignmentType?: string;
  submissionType?: string;
  attachmentUrl?: string;
  status?: string;
  targetAudience?: string;
  targetValue?: string;
  submissionInstructions?: string;
  allowLateSubmission?: boolean;
  createdAt?: number;
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  studentUid: string;
  studentName: string;
  studentUsn?: string;
  notes?: string;
  pdfUrl?: string;
  pdfName?: string;
  status: 'SUBMITTED' | 'GRADED' | string;
  marks?: number;
  feedback?: string;
  submittedAt: number;
}

export interface QuizQuestion {
  questionText: string;
  options: string[];
  correctOptionIndex: number;
}

export interface Quiz {
  id: string;
  quizId?: string;
  collegeId: string;
  departmentId?: string;
  departmentName?: string;
  subjectId?: string;
  subjectCode?: string;
  subjectName: string;
  semester?: number | string;
  section?: string;
  sectionId?: string;
  batch?: string;
  teacherUid?: string;
  facultyId?: string;
  teacherName?: string;
  title: string;
  durationMinutes: number;
  deadline?: string;
  targetAudience?: string;
  targetValue?: string;
  totalMarks?: number;
  createdBy?: string;
  createdAt?: number;
  questions: QuizQuestion[];
}

export interface QuizAttempt {
  id?: string;
  quizId: string;
  quizTitle?: string;
  studentId: string;
  studentName?: string;
  score: number;
  correctCount?: number;
  totalQuestions?: number;
  timestamp: number;
}

export interface ResourceItem {
  id: string;
  resourceId?: string;
  collegeId: string;
  departmentId?: string;
  teacherUid?: string;
  uploadedByFacultyId?: string;
  subjectId?: string;
  subjectName: string;
  semester?: string;
  section?: string;
  title: string;
  description?: string;
  fileUrl: string;
  url?: string;
  resourceType: string;
  module?: string;
  fileName?: string;
  createdAt?: number;
}

export interface DiscussionPost {
  id?: string;
  postId?: string;
  collegeId: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  subjectName?: string;
  title: string;
  content: string;
  createdAt?: number;
}

export interface NotificationItem {
  id: string;
  announcementId?: string;
  title: string;
  message: string;
  type: string;
  category?: 'GENERAL' | 'IMPORTANT' | 'URGENT' | 'FEATURE' | 'MAINTENANCE' | string;
  collegeId: string;
  targetCollegeIds?: string[];
  departmentId?: string;
  recipientRole?: string;
  targetRoles?: string[];
  customUserEmails?: string[];
  targetUserUid?: string;
  targetType?: string;
  targetId?: string;
  targetRoute?: string;
  senderRole?: string;
  senderName?: string;
  timestamp: string | number;
  createdAt?: number;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  category: 'GENERAL' | 'IMPORTANT' | 'URGENT' | 'FEATURE' | 'MAINTENANCE' | string;
  audienceScope: 'ALL_COLLEGES' | 'SPECIFIC_COLLEGE';
  targetCollegeId?: string;
  targetCollegeName?: string;
  targetRoles: string[];
  audiencePreset: string;
  customEmails?: string[];
  publishedByUid: string;
  publishedByEmail: string;
  publishedByName?: string;
  createdAt: number;
  active: boolean;
}

export interface UserNotificationState {
  id: string;
  userUid: string;
  notificationId: string;
  read: boolean;
  readAt?: number;
  cleared?: boolean;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  billingCycle: string;
  amountInr: number;
  description: string;
  active: boolean;
  createdAt?: number;
}

export interface PaymentSettings {
  id: string;
  upiId: string;
  upiPayeeName?: string;
  qrImageUrl?: string;
  qrImageDataUrl?: string;
  defaultAmountInr?: number | null;
  razorpayKeyId?: string;
  razorpayVerifyEndpoint?: string;
  cardPaymentsEnabled?: boolean;
  updatedAt?: number;
  updatedByEmail?: string;
}

export interface CollegeRegistration {
  id: string;
  collegeId: string;
  collegeName: string;
  collegeCode: string;
  collegeEmail: string;
  collegePhone: string;
  collegeAddress: string;
  adminUid: string;
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  planId?: string;
  planName?: string;
  amountInr: number;
  paymentId: string;
  paymentMethod: 'QR_SCANNER' | 'UPI_APP' | 'CARD_GATEWAY' | string;
  upiApp?: string;
  transactionRef?: string;
  paymentStatus:
    | 'PAYMENT_PENDING'
    | 'SUBMITTED_FOR_VERIFICATION'
    | 'PAYMENT_VERIFIED'
    | 'PAYMENT_FAILED'
    | 'REJECTED';
  subscriptionStatus:
    | 'PAYMENT_PENDING'
    | 'SUBMITTED_FOR_VERIFICATION'
    | 'PAYMENT_VERIFIED'
    | 'COLLEGE_ACTIVE'
    | 'SUBSCRIPTION_EXPIRED'
    | 'REJECTED';
  rejectionReason?: string;
  createdAt: number;
  verifiedAt?: number;
  verifiedByEmail?: string;
}

export interface CollegePayment {
  id: string;
  registrationId: string;
  collegeId: string;
  collegeName: string;
  adminName: string;
  adminEmail: string;
  planId?: string;
  planName?: string;
  amountInr: number;
  paymentMethod: 'QR_SCANNER' | 'UPI_APP' | 'CARD_GATEWAY' | string;
  upiId?: string;
  upiApp?: string;
  transactionRef?: string;
  screenshotDataUrl?: string;
  gatewayPaymentId?: string;
  gatewayOrderId?: string;
  gatewaySignatureVerified?: boolean;
  paymentStatus:
    | 'PAYMENT_PENDING'
    | 'SUBMITTED_FOR_VERIFICATION'
    | 'PAYMENT_VERIFIED'
    | 'PAYMENT_FAILED'
    | 'REJECTED';
  subscriptionStatus:
    | 'PAYMENT_PENDING'
    | 'SUBMITTED_FOR_VERIFICATION'
    | 'PAYMENT_VERIFIED'
    | 'COLLEGE_ACTIVE'
    | 'SUBSCRIPTION_EXPIRED'
    | 'REJECTED';
  rejectionReason?: string;
  createdAt: number;
  verifiedAt?: number;
  verifiedByUid?: string;
  verifiedByEmail?: string;
}

export interface SubscriptionRecord {
  id: string;
  collegeId: string;
  collegeName: string;
  paymentId: string;
  planId?: string;
  planName: string;
  billingCycle?: string;
  amountInr: number;
  status: 'COLLEGE_ACTIVE' | 'SUBSCRIPTION_EXPIRED' | 'PENDING';
  activatedAt: number;
  expiresAt?: number;
  notes?: string;
  lastNotifiedAt?: number;
  activatedByUid: string;
  activatedByEmail: string;
}

export interface OwnerAuditLog {
  id: string;
  action: string;
  actorUid: string;
  actorEmail: string;
  targetType: string;
  targetId: string;
  targetLabel?: string;
  details: string;
  createdAt: number;
}

export interface ReminderItem {
  id: string;
  collegeId?: string;
  userUid: string;
  title: string;
  dateTime: string;
  completed?: boolean;
}

export interface PlatformUpdate {
  id: string;
  title: string;
  version: string;
  releaseNotes: string;
  updateType?: string;
  updateTypeCode?: string;
  audience?: string;
  audienceCode?: string;
  targetCollegeId?: string;
  targetCollegeName?: string;
  targetRoles?: string[];
  publishedByUid?: string;
  publishedByEmail?: string;
  publishedByRole?: string;
  published?: boolean;
  active?: boolean;
  createdAt?: number | any;
  timestamp: number | any;
}

export interface ProfileChangeRequest {
  id: string;
  collegeId: string;
  collegeName?: string;
  userUid: string;
  userName: string;
  userEmail?: string;
  userRole: string;
  approverTarget?: 'COLLEGE_ADMIN' | 'OFFICIAL_OWNER' | string;
  fieldKey?: 'NAME' | 'PHONE' | 'SEMESTER' | 'SECTION' | string;
  fieldName: string;
  previousValue: string;
  requestedValue: string;
  reason?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  adminDecisionNotes?: string;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  createdAt: number;
  reviewedAt?: number;
}

export type FeedbackCategory =
  | 'SUGGEST_FEATURE'
  | 'SUGGEST_IMPROVEMENT'
  | 'REPORT_PROBLEM'
  | 'TECH_SUPPORT'
  | 'OTHER'
  | string;

export type FeedbackStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED'
  | string;

export interface FeedbackRequest {
  id: string;
  userUid: string;
  userName: string;
  userEmail: string;
  userRole: string;
  collegeId: string;
  collegeName?: string;
  approverTarget: 'COLLEGE_ADMIN' | 'OFFICIAL_OWNER' | string;
  category: FeedbackCategory;
  subject: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | string;
  attachmentDataUrl?: string;
  status: FeedbackStatus;
  adminResponse?: string;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  readByUids?: string[];
  escalatedFromFeedbackId?: string;
  escalatedByUid?: string;
  escalatedAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface FeedbackResponse {
  id: string;
  feedbackId: string;
  collegeId: string;
  responderUid: string;
  responderName: string;
  responderRole: string;
  status: FeedbackStatus;
  message: string;
  createdAt: number;
}

export interface UserRegistrationRequest {
  id: string;
  userUid: string;
  fullName: string;
  name: string;
  email: string;
  phone?: string;
  requestedRole: 'TEACHER' | 'STUDENT' | string;
  role: 'TEACHER' | 'STUDENT' | string;
  collegeId: string;
  collegeName?: string;
  departmentId: string;
  departmentName?: string;
  usn?: string;
  employeeId?: string;
  subjectName?: string;
  designation?: string;
  qualification?: string;
  semester?: string;
  semesterNumber?: number;
  section?: string;
  batch?: string;
  facultyDocId?: string;
  studentDocId?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  approvalStatus: 'pending' | 'approved' | 'rejected' | string;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  approvedByUid?: string;
  approvedAt?: number;
  rejectedAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export type MedicalClaimStatus =
  | 'SUBMITTED'
  | 'CLARIFICATION_REQUESTED'
  | 'APPROVED'
  | 'REJECTED';

export interface MedicalClaimAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl?: string;
}

export interface MedicalClaimHistoryEntry {
  action: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  status: MedicalClaimStatus;
  remarks?: string;
  timestamp: number;
}

export interface MedicalAttendanceClaim {
  id: string;
  collegeId: string;
  collegeName?: string;
  studentUid: string;
  studentName: string;
  studentEmail?: string;
  usn?: string;
  departmentId?: string;
  departmentName?: string;
  semester: number;
  semesterLabel?: string;
  section: string;
  classTeacherUid: string;
  classTeacherFacultyId?: string;
  classTeacherName: string;
  classTeacherEmail?: string;
  overallAttendancePct?: number;
  lowAttendanceThreshold?: number;
  affectedSubjects: string[];
  reason: string;
  hospitalized: boolean;
  hospitalName?: string;
  admissionDate?: string;
  dischargeDate?: string;
  absenceStartDate: string;
  absenceEndDate: string;
  returnDate: string;
  additionalExplanation?: string;
  attachments: MedicalClaimAttachment[];
  status: MedicalClaimStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: number;
  teacherRemarks?: string;
  rejectionReason?: string;
  history: MedicalClaimHistoryEntry[];
  createdAt: number;
  updatedAt: number;
}
