import {
  AttendanceRecord,
  ClassSession,
  Classroom,
  Exam,
  Faculty,
  IATimetableItem,
  LeaveRequest,
  Student,
  Subject,
  User,
} from '../types/models';
import {
  deducePeriodNumber,
  getDayOrder,
  getEffectiveAcademicDay,
  getIstNow,
  getTodayIsoIst,
  getWorkloadForDesignation,
  parseTimeToMinutes,
} from '../utils/timeUtils';

export type ClassStatus =
  | 'NO_CLASS'
  | 'UPCOMING'
  | 'ONGOING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'SUBSTITUTED';

export interface DetectionResult {
  status: ClassStatus;
  session: ClassSession | null;
  explanation: string;
}

export function detectCurrentClass(allSessions: ClassSession[]): DetectionResult {
  if (!allSessions || allSessions.length === 0) {
    return {
      status: 'NO_CLASS',
      session: null,
      explanation: 'No academic class sessions scheduled for today.',
    };
  }

  const now = getIstNow();
  const effectiveDay = getEffectiveAcademicDay(now);

  if (effectiveDay === 'Holiday' || effectiveDay === 'Sunday') {
    return {
      status: 'NO_CLASS',
      session: null,
      explanation: `No academic classes scheduled today (${effectiveDay}).`,
    };
  }

  const todaySessions = allSessions
    .filter((cs) => !cs.dayOfWeek || cs.dayOfWeek.toLowerCase() === effectiveDay.toLowerCase())
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  if (todaySessions.length === 0) {
    return {
      status: 'NO_CLASS',
      session: null,
      explanation: `No academic class sessions scheduled for ${effectiveDay}.`,
    };
  }

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  let upcomingSession: ClassSession | null = null;
  let minUpcomingDiff = Number.MAX_SAFE_INTEGER;

  for (const cs of todaySessions) {
    if ((cs.status || '').toUpperCase() === 'CANCELLED') {
      return {
        status: 'CANCELLED',
        session: cs,
        explanation: `Class '${cs.subjectName}' was cancelled.`,
      };
    }

    let startMin = parseTimeToMinutes(cs.startTime);
    let endMin = parseTimeToMinutes(cs.endTime);
    if (startMin <= 0 || endMin <= 0) {
      startMin = 8 * 60 + 20;
      endMin = 9 * 60;
    }

    if (currentMinutes >= startMin && currentMinutes <= endMin) {
      if ((cs.status || '').toUpperCase() === 'SUBSTITUTED' || cs.substituteTeacherName) {
        return {
          status: 'SUBSTITUTED',
          session: cs,
          explanation: `Class '${cs.subjectName}' is ongoing with substitute teacher ${cs.substituteTeacherName}.`,
        };
      }
      return {
        status: 'ONGOING',
        session: cs,
        explanation: `Class '${cs.subjectName}' is currently ONGOING in Room ${cs.roomNumber || 'Assigned'}.`,
      };
    } else if (startMin > currentMinutes) {
      const diff = startMin - currentMinutes;
      if (diff < minUpcomingDiff) {
        minUpcomingDiff = diff;
        upcomingSession = cs;
      }
    }
  }

  if (upcomingSession) {
    return {
      status: 'UPCOMING',
      session: upcomingSession,
      explanation: `Next class '${upcomingSession.subjectName}' starts in ${minUpcomingDiff} minutes.`,
    };
  }

  const lastSession = todaySessions[todaySessions.length - 1];
  const lastEnd = parseTimeToMinutes(lastSession.endTime);
  if (lastEnd > 0 && currentMinutes > lastEnd) {
    return {
      status: 'COMPLETED',
      session: lastSession,
      explanation: `All scheduled academic sessions for ${effectiveDay} are COMPLETED.`,
    };
  }

  return {
    status: 'NO_CLASS',
    session: null,
    explanation: 'No active class at the present moment.',
  };
}

export interface NextClassLookupResult {
  status: 'ONGOING' | 'UPCOMING' | 'ON_LEAVE' | 'NONE';
  session: ClassSession | null;
  dateLabel?: string;
  remainingMinutes?: number;
  message: string;
}

/**
 * Finds strictly the SINGLE next upcoming class (or ongoing class that has not ended yet)
 * using Asia/Kolkata timezone and canonical teacher UID/name matching.
 */
export function findTeacherSingleNextClass(
  user: User,
  allSessions: ClassSession[],
  approvedLeaves: LeaveRequest[]
): NextClassLookupResult {
  const ist = getIstNow();
  const todayIso = getTodayIsoIst();
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const currentMinutes = ist.getHours() * 60 + ist.getMinutes();

  // Check approved leaves first
  for (const lr of approvedLeaves) {
    if ((lr.status || '').toUpperCase() !== 'APPROVED') continue;
    const isMe =
      (lr.applicantId && lr.applicantId === user.uid) ||
      (lr.applicantUid && lr.applicantUid === user.uid) ||
      (lr.applicantName && user.name && lr.applicantName.toLowerCase() === user.name.toLowerCase());
    if (isMe && lr.startDate && lr.endDate && todayIso >= lr.startDate && todayIso <= lr.endDate) {
      return {
        status: 'ON_LEAVE',
        session: null,
        message: `Approved Leave Notice: You are on approved leave today (${todayIso}). Substitute: ${
          lr.substitutedFacultyName || 'Assigned Faculty'
        }.`,
      };
    }
  }

  const mySessions = allSessions.filter((cs) => isTeacherSession(cs, user));
  if (mySessions.length === 0) {
    return {
      status: 'NONE',
      session: null,
      message: `No timetable sessions currently assigned to ${user.name || 'your faculty profile'}.`,
    };
  }

  // Search today then next 6 days for the single next session that hasn't ended yet
  for (let offset = 0; offset < 7; offset++) {
    const checkDate = new Date(ist.getTime() + offset * 86400000);
    const dayName = dayNames[checkDate.getDay()];
    const checkDateStr = `${checkDate.getFullYear()}-${String(checkDate.getMonth() + 1).padStart(2, '0')}-${String(
      checkDate.getDate()
    ).padStart(2, '0')}`;

    const daySessions = mySessions
      .filter((cs) => {
        if ((cs.status || '').toUpperCase() === 'SUBSTITUTED' || cs.substituteTeacherName) return false;
        return (cs.dayOfWeek || '').toLowerCase() === dayName.toLowerCase();
      })
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

    for (const cs of daySessions) {
      const startMin = parseTimeToMinutes(cs.startTime);
      let endMin = parseTimeToMinutes(cs.endTime);
      if (endMin <= startMin) endMin = startMin + 50;

      if (offset === 0) {
        if (currentMinutes >= startMin && currentMinutes < endMin) {
          const rem = Math.max(1, endMin - currentMinutes);
          return {
            status: 'ONGOING',
            session: cs,
            dateLabel: `Today (${dayName}, ${checkDateStr})`,
            remainingMinutes: rem,
            message: `Ongoing Right Now (${rem} mins remaining): ${cs.subjectName} • Sem ${cs.semester} Sec ${
              cs.section || 'A'
            } • ${cs.startTime} - ${cs.endTime} • Room ${cs.roomNumber || 'Assigned'}`,
          };
        }
        if (startMin > currentMinutes) {
          const minsUntil = startMin - currentMinutes;
          return {
            status: 'UPCOMING',
            session: cs,
            dateLabel: `Today (${dayName}, ${checkDateStr})`,
            remainingMinutes: minsUntil,
            message: `Next Class Today (starts in ${minsUntil} mins): ${cs.subjectName} • Sem ${cs.semester} Sec ${
              cs.section || 'A'
            } • ${cs.startTime} - ${cs.endTime} • Room ${cs.roomNumber || 'Assigned'}`,
          };
        }
      } else {
        return {
          status: 'UPCOMING',
          session: cs,
          dateLabel: `${offset === 1 ? 'Tomorrow' : dayName} (${checkDateStr})`,
          message: `Next Upcoming Class on ${offset === 1 ? 'Tomorrow' : dayName} (${checkDateStr}): ${
            cs.subjectName
          } • Sem ${cs.semester} Sec ${cs.section || 'A'} • ${cs.startTime} - ${cs.endTime} • Room ${
            cs.roomNumber || 'Assigned'
          }`,
        };
      }
    }
  }

  return {
    status: 'NONE',
    session: null,
    message: 'No upcoming scheduled lectures found in the next 7 days.',
  };
}

export function isTeacherSession(cs: ClassSession, user?: User | null): boolean {
  if (!cs || !user) return false;
  if (user.uid && (cs.facultyId === user.uid || cs.teacherUid === user.uid)) return true;
  if (user.facultyId && (cs.facultyId === user.facultyId || cs.teacherUid === user.facultyId)) return true;
  if (user.name) {
    const clean = (s: string) => s.replace(/dr\.|prof\./gi, '').trim().toLowerCase();
    const uClean = clean(user.name);
    const fName = cs.facultyName || cs.teacherName || '';
    if (fName && (fName.toLowerCase() === user.name.toLowerCase() || clean(fName) === uClean || clean(fName).includes(uClean))) {
      return true;
    }
  }
  return false;
}

export interface SubstituteCandidate {
  facultyId: string;
  facultyName: string;
  email: string;
  designation: string;
  departmentId: string;
  score: number;
  isSubjectMatch: boolean;
  isAvailableInAllSlots: boolean;
  currentWorkload: number;
  maxWorkload: number;
  rationale: string;
  constraintsNotice: string;
}

export function findAndRankSubstitutesForLeave(
  leaveRequest: LeaveRequest,
  affectedSessions: ClassSession[],
  facultyList: Faculty[],
  allCollegeSessions: ClassSession[],
  allApprovedLeaves: LeaveRequest[]
): SubstituteCandidate[] {
  const requestingId = leaveRequest.applicantId || leaveRequest.applicantUid || '';
  const requestingName = (leaveRequest.applicantName || '').trim().toLowerCase();

  const workloadMap = new Map<string, number>();
  const occupiedSlotsByFac = new Map<string, Set<string>>();

  for (const cs of allCollegeSessions) {
    const facId = cs.facultyId || cs.teacherUid || '';
    if (!facId) continue;
    workloadMap.set(facId, (workloadMap.get(facId) || 0) + 1);
    const day = (cs.dayOfWeek || 'MONDAY').toUpperCase();
    const set = occupiedSlotsByFac.get(facId) || new Set<string>();
    set.add(`${facId}@${day}@${cs.startTime || ''}`);
    occupiedSlotsByFac.set(facId, set);
  }

  const facultyOnLeave = new Set<string>();
  for (const lr of allApprovedLeaves) {
    if ((lr.status || '').toUpperCase() !== 'APPROVED') continue;
    if (
      lr.startDate &&
      lr.endDate &&
      leaveRequest.startDate <= lr.endDate &&
      leaveRequest.endDate >= lr.startDate
    ) {
      if (lr.applicantId) facultyOnLeave.add(lr.applicantId);
      if (lr.applicantName) facultyOnLeave.add(lr.applicantName.trim().toLowerCase());
    }
  }

  const affectedSubjectNames = new Set(
    affectedSessions.map((s) => (s.subjectName || '').trim().toLowerCase()).filter(Boolean)
  );
  const affectedSubjectCodes = new Set(
    affectedSessions.map((s) => (s.subjectCode || '').trim().toLowerCase()).filter(Boolean)
  );

  const candidates: SubstituteCandidate[] = [];

  for (const fac of facultyList) {
    const fId = fac.id || fac.uid || '';
    const fName = (fac.name || 'Faculty').trim();
    if (!fName || fName.toLowerCase() === 'null') continue;
    if (fId === requestingId || fName.toLowerCase() === requestingName) continue;
    if (facultyOnLeave.has(fId) || facultyOnLeave.has(fName.toLowerCase())) continue;

    const maxLimit = getWorkloadForDesignation(fac.designation);
    const currentLoad = workloadMap.get(fId) || workloadMap.get(fac.uid || '') || 0;

    let clashFound = false;
    for (const cs of affectedSessions) {
      const day = (cs.dayOfWeek || 'MONDAY').toUpperCase();
      const slotKey = `${fId}@${day}@${cs.startTime || ''}`;
      if (occupiedSlotsByFac.get(fId)?.has(slotKey)) {
        clashFound = true;
        break;
      }
    }
    if (clashFound) continue;

    let score = 30.0;
    const rationaleParts: string[] = ['Available during all affected timetable periods.'];
    const spec = (fac.specialization || '').toLowerCase();
    const qual = fac.qualifiedSubjectIds || [];

    let subjectMatch =
      Array.from(affectedSubjectNames).some((s) => spec.includes(s) || qual.includes(s)) ||
      Array.from(affectedSubjectCodes).some((c) => spec.includes(c) || qual.includes(c));

    if (!subjectMatch) {
      for (const cs of allCollegeSessions) {
        if ((cs.facultyId === fId || cs.teacherUid === fId) && affectedSubjectNames.has((cs.subjectName || '').toLowerCase())) {
          subjectMatch = true;
          rationaleParts.push('Already teaches this subject in another section.');
          break;
        }
      }
    }

    if (subjectMatch) {
      score += 50.0;
      rationaleParts.push('Subject-matter qualified & authorized.');
    } else {
      rationaleParts.push('Same department faculty.');
    }

    if (fac.departmentId === 'DEPT_CSE' || fac.departmentId === 'DEP_1791378689578') score += 15.0;

    const remaining = maxLimit - currentLoad;
    let constraintsNotice = '';
    if (remaining > 0) {
      score += Math.min(15.0, remaining * 2.0);
      constraintsNotice = `Current workload: ${currentLoad}/${maxLimit} hrs (Remaining: ${remaining} hrs).`;
    } else {
      score -= 20.0;
      constraintsNotice = `Approaching/exceeding weekly workload limit (${currentLoad}/${maxLimit} hrs).`;
    }

    candidates.push({
      facultyId: fId,
      facultyName: fName,
      email: fac.email || '',
      designation: fac.designation || 'Assistant Professor',
      departmentId: fac.departmentId || 'DEP_1791378689578',
      score,
      isSubjectMatch: subjectMatch,
      isAvailableInAllSlots: true,
      currentWorkload: currentLoad,
      maxWorkload: maxLimit,
      rationale: rationaleParts.join(' '),
      constraintsNotice,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export interface AnomalyReport {
  anomalyType: string;
  description: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  sessionOrRecordId: string;
}

export function detectAttendanceAnomalies(records: AttendanceRecord[]): AnomalyReport[] {
  const anomalies: AnomalyReport[] = [];
  if (!records || records.length === 0) return anomalies;

  const sessionDateStudents = new Map<string, AttendanceRecord[]>();
  for (const rec of records) {
    const key = `${rec.sessionId || rec.subjectName}_${rec.date}`;
    const list = sessionDateStudents.get(key) || [];
    list.push(rec);
    sessionDateStudents.set(key, list);
  }

  for (const [key, list] of sessionDateStudents.entries()) {
    const seenStudents = new Set<string>();
    let dupCount = 0;
    let presentCount = 0;
    for (const r of list) {
      if (seenStudents.has(r.studentId)) dupCount++;
      seenStudents.add(r.studentId);
      if (r.present || r.status === 'PRESENT') presentCount++;
    }
    if (dupCount > 0) {
      anomalies.push({
        anomalyType: 'DUPLICATE_SUBMISSION',
        description: `Duplicate attendance logs (${dupCount}) detected for ${key}`,
        severity: 'HIGH',
        sessionOrRecordId: key,
      });
    }
    const pct = (presentCount * 100.0) / list.length;
    if (pct < 30.0 && list.length >= 5) {
      anomalies.push({
        anomalyType: 'HIGH_ABSENCE_SPIKE',
        description: `Unusual absence spike: Only ${pct.toFixed(1)}% present in ${key}`,
        severity: 'MEDIUM',
        sessionOrRecordId: key,
      });
    }
  }

  return anomalies;
}

export function generateExamTimetable(
  collegeId: string,
  subjects: Subject[],
  classrooms: Classroom[],
  invigilators: User[],
  startDateStr: string
): Exam[] {
  const generated: Exam[] = [];
  let dayOffset = 0;
  let invIdx = 0;
  let roomIdx = 0;

  for (const sub of subjects) {
    if (sub.collegeId && collegeId && sub.collegeId.toLowerCase() !== collegeId.toLowerCase()) continue;
    const room = classrooms.length > 0 ? classrooms[roomIdx % classrooms.length] : null;
    const inv = invigilators.length > 0 ? invigilators[invIdx % invigilators.length] : null;
    generated.push({
      id: `EXAM_${sub.code || sub.subjectCode}_${dayOffset + 1}`,
      collegeId,
      departmentId: sub.departmentId,
      semester: sub.semester || 7,
      examName: 'Semester End Examination',
      examType: 'SEE',
      subjectId: sub.id,
      subjectCode: sub.code || sub.subjectCode || '',
      subjectName: sub.name || sub.subjectName || 'Subject',
      date: `Day ${dayOffset + 1} (${startDateStr})`,
      examDate: `Day ${dayOffset + 1} (${startDateStr})`,
      startTime: '09:30 AM',
      endTime: '12:30 PM',
      hallNumber: room ? room.roomNumber : 'Main Examination Hall',
      roomNumber: room ? room.roomNumber : 'Main Examination Hall',
      invigilatorName: inv ? inv.name : 'Assigned Invigilator',
    });
    roomIdx++;
    invIdx++;
    dayOffset += 2;
  }
  return generated;
}

export function generateIaTimetable(
  collegeId: string,
  departmentId: string,
  semester: number,
  iaNumber: string,
  subjects: Subject[]
): IATimetableItem[] {
  const iaList: IATimetableItem[] = [];
  let dayCount = 1;
  let morningSlot = true;

  for (const sub of subjects) {
    if (sub.semester !== semester) continue;
    if (sub.collegeId && collegeId && sub.collegeId.toLowerCase() !== collegeId.toLowerCase()) continue;

    iaList.push({
      id: `IA_${iaNumber}_${sub.code || sub.subjectCode}`,
      collegeId,
      departmentId,
      semester,
      iaName: iaNumber,
      subjectCode: sub.code || sub.subjectCode || '',
      subjectName: sub.name || sub.subjectName || 'Subject',
      date: `Test Day ${dayCount}`,
      timeSlot: morningSlot ? '09:30 AM - 11:00 AM' : '02:00 PM - 03:30 PM',
      roomNo: `Room ${101 + (dayCount % 8)}`,
    });

    if (!morningSlot) {
      dayCount++;
      morningSlot = true;
    } else {
      morningSlot = false;
    }
  }
  return iaList;
}

export function answerChatbotQuery(
  rawQuery: string,
  user: User,
  sessions: ClassSession[],
  leaves: LeaveRequest[],
  students: Student[],
  exams: Exam[],
  attendance: AttendanceRecord[]
): string {
  const q = rawQuery.trim().toLowerCase();
  const isTeacher = (user.role || '').toUpperCase() === 'TEACHER';

  if (q.includes('next class') || q.includes('next lecture') || q.includes('where is my next')) {
    if (isTeacher) {
      const nextRes = findTeacherSingleNextClass(user, sessions, leaves);
      if (nextRes.session) {
        const s = nextRes.session;
        return [
          nextRes.status === 'ONGOING' ? '⏳ Ongoing Class (Not Yet Ended):' : '➡️ Your Next Upcoming Class:',
          `• Subject: ${s.subjectName}${s.subjectCode ? ` (${s.subjectCode})` : ''}`,
          `• Section & Semester: Semester ${s.semester} — Section ${s.section || 'A'}${s.batch && s.batch !== 'ALL' ? ` [${s.batch}]` : ''}`,
          `• Date: ${nextRes.dateLabel}`,
          `• Time: ${s.startTime} - ${s.endTime}`,
          `• Room / Lab: ${s.roomNumber || 'Assigned Hall'} (${s.isLab ? 'Laboratory' : 'Theory Classroom'})`,
          `• Department: ${user.departmentName || 'Computer Science & Engineering'}`,
          nextRes.remainingMinutes ? `• Time Info: ${nextRes.status === 'ONGOING' ? `${nextRes.remainingMinutes} mins remaining` : `Starts in ${nextRes.remainingMinutes} mins`}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      }
      return nextRes.message;
    } else {
      const det = detectCurrentClass(sessions);
      if (det.session) {
        const s = det.session;
        return `📚 ${det.status}: ${s.subjectName}\n• Time: ${s.startTime} - ${s.endTime}\n• Faculty: ${s.teacherName}\n• Room: ${s.roomNumber}\n• ${det.explanation}`;
      }
      return det.explanation;
    }
  }

  if (q.includes('today') && (q.includes('timetable') || q.includes('class') || q.includes('schedule'))) {
    const todayDay = getEffectiveAcademicDay();
    const mySess = (isTeacher ? sessions.filter((cs) => isTeacherSession(cs, user)) : sessions)
      .filter((cs) => (cs.dayOfWeek || '').toLowerCase() === todayDay.toLowerCase())
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
    if (mySess.length === 0) return `You have no classes scheduled for ${todayDay}.`;
    return (
      `📅 Schedule for ${todayDay} (${mySess.length} session(s)):\n` +
      mySess
        .map(
          (s, i) =>
            `${i + 1}. ${s.startTime} - ${s.endTime} | ${s.subjectName} | Sem ${s.semester} Sec ${s.section} | Room ${s.roomNumber}`
        )
        .join('\n')
    );
  }

  if (q.includes('workload') || q.includes('hours')) {
    const mySess = sessions.filter((cs) => isTeacherSession(cs, user));
    const maxH = getWorkloadForDesignation(user.designation);
    const totalHours = computeFacultyWorkloadHours(mySess);
    return `📊 Weekly Workload Summary for ${user.name}:\n• Designation: ${user.designation || 'Faculty'}\n• Scheduled Load: ${totalHours} hrs / ${maxH} hrs max\n• Remaining Capacity: ${Math.max(0, maxH - totalHours)} hrs`;
  }

  if (q.includes('leave') || q.includes('substitute')) {
    const myLeaves = leaves.filter(
      (l) => l.applicantId === user.uid || l.applicantUid === user.uid || l.applicantName === user.name
    );
    if (myLeaves.length === 0) return 'You have no leave requests recorded in Cloud Firestore.';
    return myLeaves
      .map(
        (l) =>
          `• ${l.startDate} to ${l.endDate} — Status: ${l.status}${
            l.substitutedFacultyName ? ` (Substitute: ${l.substitutedFacultyName})` : ''
          }`
      )
      .join('\n');
  }

  if (q.includes('student')) {
    const count = students.length;
    return `🎓 There are ${count} enrolled students synced in your institution directory. Open "My Students" or "Student Management" for section-wise details.`;
  }

  if (q.includes('exam') || q.includes('ia')) {
    if (exams.length === 0) return 'No upcoming examinations are currently published in Firestore.';
    return `📝 Published Exams (${exams.length}):\n` + exams.slice(0, 5).map((e) => `• ${e.subjectName} (${e.subjectCode}) — ${e.date} at ${e.startTime} in ${e.hallNumber}`).join('\n');
  }

  if (q.includes('attendance')) {
    const total = attendance.length;
    const present = attendance.filter((a) => a.present || a.status === 'PRESENT').length;
    const pct = total > 0 ? ((present * 100) / total).toFixed(1) : '0.0';
    return `✅ Attendance Overview: ${present} / ${total} records marked PRESENT (${pct}%).`;
  }

  return `Hello ${user.name || 'User'}! I am your CampusScheduler AI Academic Assistant.\nAsk me:\n• "What is my next class?"\n• "What is my timetable today?"\n• "What is my teaching workload?"\n• "Check my leave & substitute status"\n• "Upcoming exams & attendance summary"`;
}

/**
 * Expands a ClassSession into the institutional period number(s) (1..8) it occupies.
 * Avoids double-counting two paired 1-hour rows that each carry duration=2 for a 2-hour lab.
 */
export function expandSessionPeriodNumbers(s: ClassSession): number[] {
  const startP = deducePeriodNumber(s.startTime);
  if (startP <= 0) return [];
  const startMin = parseTimeToMinutes(s.startTime);
  const endMin = parseTimeToMinutes(s.endTime);
  const spanMin = endMin > startMin ? endMin - startMin : 0;

  // Only span 2 periods from one row if its actual clock span covers >75 mins (a combined 2h doc)
  if (spanMin >= 75 && startP < 8 && startP !== 1 && startP !== 5) {
    return [startP, startP + 1];
  }
  return [startP];
}

/**
 * Computes weekly teaching hours from ClassSessions without double-counting
 * split 2-hour lab documents or parallel B1/B2 slots taught simultaneously.
 */
export function computeFacultyWorkloadHours(sessions: ClassSession[]): number {
  const occupiedSlots = new Set<string>();
  for (const s of sessions || []) {
    const day = (s.dayOfWeek || 'Monday').trim().toLowerCase();
    const periods = expandSessionPeriodNumbers(s);
    if (periods.length === 0) {
      const fallbackKey = `${day}__${(s.startTime || '').trim()}__${s.subjectName || ''}`;
      occupiedSlots.add(fallbackKey);
      continue;
    }
    for (const p of periods) {
      occupiedSlots.add(`${day}__P${p}`);
    }
  }
  return occupiedSlots.size;
}
