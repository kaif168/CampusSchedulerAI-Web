import {
  ClassSession,
  Classroom,
  ConstraintEvaluationReport,
  TimeSlot,
} from '../types/models';

export interface Gene {
  geneId: string;
  timeSlot: TimeSlot;
  classSession: ClassSession;
  classroom: Classroom;
  retained: boolean;
}

export interface Chromosome {
  genes: Gene[];
  fitnessScore: number;
  hardViolations: number;
  softPenalty: number;
  retainedCount: number;
  newAllocationsCount: number;
  changedCount: number;
  constraintReports: ConstraintEvaluationReport[];
  unschedulableConflicts?: string[];
}

export function createChromosome(genes: Gene[] = []): Chromosome {
  return {
    genes,
    fitnessScore: 0,
    hardViolations: 0,
    softPenalty: 0,
    retainedCount: 0,
    newAllocationsCount: 0,
    changedCount: 0,
    constraintReports: [],
    unschedulableConflicts: [],
  };
}

function addReport(
  reports: ConstraintEvaluationReport[],
  constraintNumber: number,
  constraintName: string,
  affected: string[],
  penaltyPerViolation: number
) {
  const passed = affected.length === 0;
  const count = affected.length;
  const penalty = count * penaltyPerViolation;
  const explanation = passed
    ? 'Passed with 0 violations.'
    : `FAILED: ${count} violation(s) detected. Impacting: ${affected.join('; ')}`;
  reports.push({
    constraintNumber,
    constraintName,
    passed,
    violationCount: count,
    affectedEntities: affected,
    calculatedPenalty: penalty,
    explanation,
  });
}

export function evaluateFitness(chromosome: Chromosome): void {
  if (!chromosome || !chromosome.genes) return;

  const reports: ConstraintEvaluationReport[] = [];
  let softPenalty = 0;

  const teacherSlotMap = new Map<string, string[]>();
  const roomSlotMap = new Map<string, string[]>();
  const sectionSlotMap = new Map<string, string[]>();

  const teacherWeeklyWorkload = new Map<string, number>();
  const teacherWorkedSlots = new Set<string>();
  const teacherDesignations = new Map<string, string>();
  const sectionDailyLoad = new Map<string, number>();
  const teacherDailyConsecutive = new Map<string, number>();
  const sectionDayPeriods = new Map<string, Set<number>>();
  const labGroupGenes = new Map<string, Gene[]>();

  const c1Affected: string[] = [];
  const c2Affected: string[] = [];
  const c3Affected: string[] = [];
  const c4Affected: string[] = [];
  const c5Affected: string[] = [];
  const c6Affected: string[] = [];
  const c7Affected: string[] = [];
  const c8Affected: string[] = [];
  const c9Affected: string[] = [];
  const c10Affected: string[] = [];
  const c11Affected: string[] = [];
  const c12Affected: string[] = [];
  const c13Affected: string[] = [];
  const c14Affected: string[] = [];
  const c15Affected: string[] = [];
  const c16Affected: string[] = [];

  for (const gene of chromosome.genes) {
    if (!gene.timeSlot || !gene.classSession || !gene.classroom) continue;

    const slotId = gene.timeSlot.slotId;
    const day = gene.timeSlot.dayOfWeek;
    const period = gene.timeSlot.periodNumber;
    const facId = gene.classSession.facultyId || gene.classSession.teacherUid || 'FAC_UNKNOWN';
    const facName = gene.classSession.teacherName || gene.classSession.facultyName || 'Faculty';
    const roomId = gene.classroom.id;
    const roomName = gene.classroom.roomNumber;
    const secKey = `${gene.classSession.semester}_${gene.classSession.section}`;
    const subjectName = gene.classSession.subjectName;
    const isLab = !!(gene.classSession.isLab || gene.classSession.lab || gene.classSession.classType?.toLowerCase() === 'lab');
    const roomHasLab = !!(gene.classroom.hasLabEquipment || gene.classroom.lab);

    // 1. Teacher double-booking
    const facSlotKey = `${facId}@${slotId}`;
    const tList = teacherSlotMap.get(facSlotKey) || [];
    tList.push(`${subjectName} (${secKey})`);
    teacherSlotMap.set(facSlotKey, tList);
    if (tList.length > 1) {
      c1Affected.push(`Teacher '${facName}' (${facId}) double-booked at ${slotId}`);
    }

    // 2. Section / Batch double-booking
    const batch = gene.classSession.batch;
    const batchTag = batch && batch.trim() ? batch.trim().toUpperCase() : 'ALL';
    if (batchTag === 'ALL') {
      const secSlotB1 = `${secKey}@B1@${slotId}`;
      const secSlotB2 = `${secKey}@B2@${slotId}`;
      const b1List = sectionSlotMap.get(secSlotB1) || [];
      b1List.push(`${subjectName} (Full Section)`);
      sectionSlotMap.set(secSlotB1, b1List);

      const b2List = sectionSlotMap.get(secSlotB2) || [];
      b2List.push(`${subjectName} (Full Section)`);
      sectionSlotMap.set(secSlotB2, b2List);

      if (b1List.length > 1 || b2List.length > 1) {
        c2Affected.push(`Section '${secKey}' double-booked at ${slotId} (whole section collision)`);
      }
    } else {
      const secSlotKey = `${secKey}@${batchTag}@${slotId}`;
      const bList = sectionSlotMap.get(secSlotKey) || [];
      bList.push(`${subjectName} (${batchTag})`);
      sectionSlotMap.set(secSlotKey, bList);
      if (bList.length > 1) {
        c2Affected.push(`Section '${secKey}' Batch ${batchTag} double-booked at ${slotId}`);
      }
    }

    // 3. Room double-booking
    const roomSlotKey = `${roomId}@${slotId}`;
    const rList = roomSlotMap.get(roomSlotKey) || [];
    rList.push(`${subjectName} (${secKey})`);
    roomSlotMap.set(roomSlotKey, rList);
    if (rList.length > 1) {
      c3Affected.push(`Room '${roomName}' double-booked at ${slotId}`);
    }

    // 4. Room Capacity Check
    if (gene.classroom.capacity > 0 && gene.classroom.capacity < 40 && !roomHasLab) {
      c4Affected.push(`Room '${roomName}' capacity (${gene.classroom.capacity}) is insufficient for section ${secKey}`);
    }

    // 5. Lab equipment requirement
    if (isLab && !roomHasLab) {
      c5Affected.push(`Lab session '${subjectName}' scheduled in room '${roomName}' lacking lab equipment`);
    }

    // 6. Workload tracking (deduplicated per faculty/day/period slot)
    const workloadSlotKey = `${facId}@${day}@P${period}`;
    if (!teacherWorkedSlots.has(workloadSlotKey)) {
      teacherWorkedSlots.add(workloadSlotKey);
      teacherWeeklyWorkload.set(facId, (teacherWeeklyWorkload.get(facId) || 0) + 1);
    }
    if (gene.classSession.facultyDesignation) {
      teacherDesignations.set(facId, gene.classSession.facultyDesignation);
    }

    // 7. Break / Lunch protection
    if (gene.timeSlot.breakSlot) {
      c7Affected.push(`Session '${subjectName}' scheduled during protected break/lunch slot (${slotId})`);
    }

    // 8. Working hours boundary check & Saturday cutoff (Friday is full day)
    const isShortDay = day.toLowerCase() === 'saturday';
    if (period < 1 || period > 8) {
      c8Affected.push(`Session '${subjectName}' outside valid working hours period (${period})`);
    } else if (isShortDay && period > 5) {
      c8Affected.push(`Session '${subjectName}' scheduled after 12:50 PM cutoff on ${day} (period ${period})`);
    }

    // 9. Consecutive lectures tracking
    const facDayKey = `${facId}@${day}`;
    teacherDailyConsecutive.set(facDayKey, (teacherDailyConsecutive.get(facDayKey) || 0) + 1);

    // 10. Preferred slot alignment
    if (
      subjectName &&
      (subjectName.toLowerCase().includes('math') || subjectName.toLowerCase().includes('algorithm')) &&
      period > 5
    ) {
      c10Affected.push(`Heavy theory subject '${subjectName}' scheduled in late afternoon period ${period}`);
    }

    // 11. Track lab genes per section/batch/subject/day for 2-hour block continuity audit
    if (isLab) {
      const labKey = `${secKey}@${batchTag}@${gene.classSession.classAssignmentId || subjectName}@${day}`;
      const gList = labGroupGenes.get(labKey) || [];
      gList.push(gene);
      labGroupGenes.set(labKey, gList);
    }

    // 12. Teacher qualification check
    if (facId.startsWith('UNAUTHORIZED')) {
      c12Affected.push(`Teacher '${facName}' lacks qualification for ${subjectName}`);
    }

    // 13. Daily section load
    const secDayKey = `${secKey}@${day}`;
    const newDaily = (sectionDailyLoad.get(secDayKey) || 0) + 1;
    sectionDailyLoad.set(secDayKey, newDaily);
    const maxDailyAllowed = isShortDay ? 5 : 8;
    if (newDaily > maxDailyAllowed && batchTag === 'ALL') {
      c13Affected.push(`Section '${secKey}' exceeds max ${maxDailyAllowed} periods on ${day}`);
    }

    // 14. Room type mismatch
    if (isLab && !roomHasLab) {
      c14Affected.push(`Lab class '${subjectName}' assigned to regular theory room '${roomName}'`);
    } else if (!isLab && roomHasLab) {
      c14Affected.push(`Theory class '${subjectName}' assigned to laboratory room '${roomName}'`);
    }

    // 15. Multi-college tenant isolation
    if (
      gene.classroom.collegeId &&
      gene.classSession.collegeId &&
      gene.classroom.collegeId.toLowerCase() !== gene.classSession.collegeId.toLowerCase()
    ) {
      c15Affected.push(
        `Cross-college resource leak: Room '${roomName}' (${gene.classroom.collegeId}) assigned to ${gene.classSession.collegeId}`
      );
    }

    // 16. Track periods for start time & contiguity
    const pSet = sectionDayPeriods.get(secDayKey) || new Set<number>();
    pSet.add(period);
    sectionDayPeriods.set(secDayKey, pSet);
  }

  // Verify HC-11: Every 2-hour lab occupies a continuous valid non-break pair ([2,3], [4,5], [6,7], [7,8]) in one lab room
  if (Array.isArray(chromosome.unschedulableConflicts)) {
    for (const conflictMsg of chromosome.unschedulableConflicts) {
      c11Affected.push(conflictMsg);
    }
  }
  for (const [, gList] of labGroupGenes.entries()) {
    const sorted = [...gList].sort((a, b) => a.timeSlot.periodNumber - b.timeSlot.periodNumber);
    const first = sorted[0];
    const subName = first.classSession.subjectName;
    const batchLbl = first.classSession.batch || 'ALL';
    const dayLbl = first.timeSlot.dayOfWeek;
    const isSat = dayLbl.toLowerCase() === 'saturday';

    if (sorted.length % 2 !== 0) {
      c11Affected.push(
        `Lab '${subName}' (${batchLbl}) on ${dayLbl} has ${sorted.length} slot(s) — requires an atomic continuous 2-hour block`
      );
      continue;
    }

    for (let idx = 0; idx < sorted.length; idx += 2) {
      const a = sorted[idx];
      const b = sorted[idx + 1];
      const p1 = a.timeSlot.periodNumber;
      const p2 = b.timeSlot.periodNumber;
      const validPair =
        (p1 === 2 && p2 === 3) ||
        (p1 === 4 && p2 === 5) ||
        (!isSat && ((p1 === 6 && p2 === 7) || (p1 === 7 && p2 === 8)));
      if (!validPair) {
        c11Affected.push(
          `Lab '${subName}' (${batchLbl}) on ${dayLbl} occupies non-continuous or break-crossing periods P${p1} & P${p2}`
        );
      }
      if (a.classroom?.id && b.classroom?.id && a.classroom.id !== b.classroom.id) {
        c11Affected.push(
          `Lab '${subName}' (${batchLbl}) on ${dayLbl} splits rooms (${a.classroom.roomNumber} -> ${b.classroom.roomNumber}) across 2-hour block`
        );
      }
    }
  }

  // Evaluate HC-16: Day Start Time & contiguity
  for (const [key, periods] of sectionDayPeriods.entries()) {
    if (periods.size > 0) {
      const arr = Array.from(periods);
      const minP = Math.min(...arr);
      const maxP = Math.max(...arr);
      if (minP > 1) {
        c16Affected.push(
          `Section '${key}' starts late at Period ${minP} instead of institutional start time 8:20 AM (Period 1)`
        );
      }
      for (let p = minP; p <= maxP; p++) {
        if (!periods.has(p)) {
          c16Affected.push(`Section '${key}' has idle internal gap at Period ${p}`);
        }
      }
    }
  }

  // Soft Constraints: Subject distribution across week
  const secSubPeriodCounts = new Map<string, number>();
  const secSubDailyCounts = new Map<string, number>();
  for (const g of chromosome.genes) {
    if (!g.classSession || !g.timeSlot) continue;
    const isLab = !!(g.classSession.isLab || g.classSession.lab);
    if (!isLab) {
      const sub = g.classSession.subjectName;
      const sec = `${g.classSession.semester}_${g.classSession.section}`;
      const p = g.timeSlot.periodNumber;
      const day = g.timeSlot.dayOfWeek;

      const periodKey = `${sec}@${sub}@P${p}`;
      secSubPeriodCounts.set(periodKey, (secSubPeriodCounts.get(periodKey) || 0) + 1);

      const dayKey = `${sec}@${sub}@${day}`;
      secSubDailyCounts.set(dayKey, (secSubDailyCounts.get(dayKey) || 0) + 1);
    }
  }

  for (const count of secSubPeriodCounts.values()) {
    if (count >= 3) softPenalty += (count - 2) * 15;
  }
  for (const count of secSubDailyCounts.values()) {
    if (count > 2) softPenalty += (count - 2) * 20;
  }

  // HC-06: Faculty workload limit checks
  for (const [facId, hours] of teacherWeeklyWorkload.entries()) {
    const des = teacherDesignations.get(facId);
    let limit = 14;
    if (des) {
      const d = des.trim().toLowerCase();
      if (d.includes('associate')) limit = 16;
      else if (d.includes('assistant')) limit = 14;
      else if (d.includes('professor')) limit = 10;
    }
    if (hours > limit) {
      c6Affected.push(
        `Faculty ${facId} weekly workload (${hours}h) exceeds designation limit (${limit}h for ${des || 'Faculty'})`
      );
    }
  }

  addReport(reports, 1, 'HC-01: Teacher Double-Booking', c1Affected, 1000.0);
  addReport(reports, 2, 'HC-02: Section Double-Booking', c2Affected, 1000.0);
  addReport(reports, 3, 'HC-03: Room Double-Booking', c3Affected, 1000.0);
  addReport(reports, 4, 'HC-04: Room Capacity vs Section Strength', c4Affected, 500.0);
  addReport(reports, 5, 'HC-05: Lab Equipment Requirement Matching', c5Affected, 500.0);
  addReport(reports, 6, 'HC-06: Faculty Workload Limit Enforcement', c6Affected, 400.0);
  addReport(reports, 7, 'HC-07: Protection of Tea Breaks & Lunch Slots', c7Affected, 500.0);
  addReport(reports, 8, 'HC-08: Working Hours Boundary Check', c8Affected, 500.0);
  addReport(reports, 9, 'HC-09: Consecutive Lecture Limit Enforcement', c9Affected, 300.0);
  addReport(reports, 10, 'HC-10: Preferred Slot Alignment for Core Subjects', c10Affected, 200.0);
  addReport(reports, 11, 'HC-11: Multi-Session Lab Block Continuity', c11Affected, 300.0);
  addReport(reports, 12, 'HC-12: Teacher Subject Qualification Availability', c12Affected, 500.0);
  addReport(reports, 13, 'HC-13: Maximum Daily Sessions per Section', c13Affected, 400.0);
  addReport(reports, 14, 'HC-14: Room Type Mismatch Prevention', c14Affected, 400.0);
  addReport(reports, 15, 'HC-15: Multi-College Tenant Isolation Check', c15Affected, 1000.0);
  addReport(reports, 16, 'HC-16: Consistent Day Start (8:20 AM) & Contiguity', c16Affected, 400.0);

  let totalHardViolations = 0;
  for (const rep of reports) {
    totalHardViolations += rep.violationCount;
  }

  chromosome.hardViolations = totalHardViolations;
  chromosome.softPenalty = softPenalty;
  chromosome.constraintReports = reports;

  let fitness = 100.0 - totalHardViolations * 10.0 - softPenalty * 0.5;
  if (fitness < 0) fitness = 0.0;
  chromosome.fitnessScore = fitness;
}
