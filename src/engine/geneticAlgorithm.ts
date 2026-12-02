import {
  ClassAssignment,
  ClassSession,
  Classroom,
  Faculty,
  Laboratory,
  Subject,
  TimeSlot,
} from '../types/models';
import { Chromosome, Gene, createChromosome, evaluateFitness } from './constraintChecker';
import { repairChromosome } from './repairEngine';

const REGULAR_TIMES = [
  '08:20 AM - 09:00 AM', // P1
  '09:20 AM - 10:10 AM', // P2
  '10:10 AM - 11:00 AM', // P3
  '11:00 AM - 11:55 AM', // P4
  '11:55 AM - 12:50 PM', // P5
  '01:40 PM - 02:30 PM', // P6
  '02:30 PM - 03:20 PM', // P7
  '03:20 PM - 04:10 PM', // P8
];

const SHORT_DAY_TIMES = [
  '08:20 AM - 09:00 AM', // P1
  '09:20 AM - 10:10 AM', // P2
  '10:10 AM - 11:00 AM', // P3
  '11:00 AM - 11:55 AM', // P4
  '11:55 AM - 12:50 PM', // P5
];

// Valid 2-period continuous lab block intervals (prevents crossing Tea Break & Lunch Break)
const VALID_LAB_PAIRS: [number, number][] = [
  [2, 3],
  [4, 5],
  [6, 7],
  [7, 8],
];

export class GeneticAlgorithm {
  private populationSize: number;
  private maxGenerations: number;
  private mutationRate: number;

  constructor(populationSize = 50, maxGenerations = 100, mutationRate = 0.05) {
    this.populationSize = populationSize;
    this.maxGenerations = maxGenerations;
    this.mutationRate = mutationRate;
  }

  run(
    assignmentList: ClassAssignment[],
    facultyList: Faculty[],
    classroomList: Classroom[],
    labList: Laboratory[],
    subjectList: Subject[],
    workingDays: string[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    existingAllocations: ClassSession[] = []
  ): Chromosome {
    const facultyDesignations = new Map<string, string>();
    for (const f of facultyList) {
      if (f.id) facultyDesignations.set(f.id, f.designation || 'Assistant Professor');
      if (f.uid) facultyDesignations.set(f.uid, f.designation || 'Assistant Professor');
    }

    // Configure dynamic slots (Friday = full 8 periods, Saturday = short 5 periods)
    const slots: TimeSlot[] = [];
    const days =
      workingDays.length > 0
        ? workingDays
        : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

    for (const day of days) {
      const isShortDay = day.toLowerCase() === 'saturday';
      const times = isShortDay ? SHORT_DAY_TIMES : REGULAR_TIMES;
      times.forEach((t, idx) => {
        const [startTime, endTime] = t.split(' - ');
        const periodNumber = idx + 1;
        slots.push({
          slotId: `SLOT_${day}_${periodNumber}`,
          dayOfWeek: day,
          periodNumber,
          startTime,
          endTime: endTime || startTime,
          breakSlot: false,
        });
      });
    }

    // Prepare rooms (Classrooms + Laboratories; Room 201 strictly Classroom)
    const rooms: Classroom[] = [];
    for (const cr of classroomList) {
      if (!cr) continue;
      const is201 = cr.roomNumber === '201' || cr.roomNumber?.toLowerCase() === 'room 201';
      rooms.push({
        ...cr,
        hasLabEquipment: is201 ? false : !!(cr.hasLabEquipment || cr.lab),
        lab: is201 ? false : !!(cr.hasLabEquipment || cr.lab),
        available: cr.available !== false,
      });
    }
    for (const lab of labList) {
      if (!lab) continue;
      rooms.push({
        id: lab.id,
        collegeId: lab.collegeId,
        roomNumber: lab.roomNumber || lab.labName || 'Lab',
        buildingBlock: 'Lab Block',
        capacity: lab.capacity > 0 ? lab.capacity : 30,
        available: true,
        hasProjector: true,
        hasLabEquipment: true,
        lab: true,
      });
    }

    if (rooms.length === 0) {
      ['101', '102', '103', '104', '105', '106', '107', '108', '201', '301', '302', '303', '304'].forEach((num) =>
        rooms.push({
          id: `CR_${num}`,
          collegeId: 'COLLEGE_1789406176044',
          roomNumber: num,
          buildingBlock: 'A Block',
          capacity: 60,
          available: true,
          hasLabEquipment: false,
          lab: false,
        })
      );
      ['202', '203', '204', '205', '206', '207', '208', '305', '306', '307', '308'].forEach((num) =>
        rooms.push({
          id: `LAB_${num}`,
          collegeId: 'COLLEGE_1789406176044',
          roomNumber: num,
          buildingBlock: 'Lab Block',
          capacity: 35,
          available: true,
          hasLabEquipment: true,
          lab: true,
        })
      );
    }

    // Match locked allocations if incremental
    const lockedGenes: Gene[] = [];
    const retainedPerSubject = new Map<string, number>();
    for (const ea of existingAllocations) {
      const matchedSlot =
        slots.find(
          (ts) =>
            ts.dayOfWeek.toLowerCase() === (ea.dayOfWeek || '').toLowerCase() &&
            ts.startTime.toLowerCase() === (ea.startTime || '').toLowerCase()
        ) || slots[0];

      const matchedRoom =
        rooms.find(
          (cr) =>
            cr.roomNumber.toLowerCase() === (ea.roomNumber || '').toLowerCase() ||
            cr.id.toLowerCase() === (ea.classroomId || '').toLowerCase()
        ) || rooms[0];

      if (matchedSlot && matchedRoom) {
        lockedGenes.push({
          geneId: ea.sessionId || `LOCK_${lockedGenes.length + 1}`,
          timeSlot: matchedSlot,
          classSession: ea,
          classroom: matchedRoom,
          retained: true,
        });
        const subKey = ea.subjectId || ea.subjectName;
        retainedPerSubject.set(subKey, (retainedPerSubject.get(subKey) || 0) + 1);
      }
    }

    // Build remaining sessions from assignments
    const sessions: ClassSession[] = [];
    let count = 1;
    for (const ca of assignmentList) {
      if (!ca) continue;
      const isLab = ca.classType?.toLowerCase() === 'lab';
      let requiredSessions = ca.weeklyHours || 0;
      if (requiredSessions <= 0) {
        const sub = subjectList.find((s) => s.id === ca.subjectId);
        if (sub) {
          requiredSessions = sub.weeklyHoursRequired > 0 ? sub.weeklyHoursRequired : sub.credits;
        }
      }
      if (requiredSessions <= 0) {
        requiredSessions = isLab ? 2 : 4;
      }
      if (isLab && requiredSessions % 2 !== 0) {
        requiredSessions += 1;
      }

      const subKey = ca.subjectId || ca.subjectName;
      const alreadyRetained = retainedPerSubject.get(subKey) || 0;
      const neededSessions = Math.max(0, requiredSessions - alreadyRetained);

      for (let sIdx = 1; sIdx <= neededSessions; sIdx++) {
        const facId = ca.facultyId || ca.teacherUid || '';
        sessions.push({
          sessionId: `SESS_${count++}`,
          classAssignmentId: ca.id,
          collegeId: ca.collegeId,
          departmentId: ca.departmentId,
          subjectId: ca.subjectId,
          subjectCode: ca.subjectCode || '',
          subjectName: ca.subjectName,
          facultyId: facId,
          teacherUid: facId,
          facultyName: ca.teacherName,
          teacherName: ca.teacherName,
          facultyDesignation: facultyDesignations.get(facId) || 'Assistant Professor',
          dayOfWeek: 'Monday',
          startTime: '08:20 AM',
          endTime: '09:00 AM',
          semester: ca.semester,
          section: ca.section,
          sectionId: ca.sectionId || ca.section,
          sectionName: ca.sectionName || ca.section,
          roomNumber: ca.roomName || '101',
          classType: isLab ? 'Lab' : 'Theory',
          isLab,
          lab: isLab,
          batch: ca.batch || 'ALL',
          duration: isLab ? 2 : 1,
          status: 'SCHEDULED',
        });
      }
    }

    return this.generateTimetable(sessions, slots, rooms, lockedGenes);
  }

  generateTimetable(
    sessions: ClassSession[],
    slots: TimeSlot[],
    rooms: Classroom[],
    lockedGenes: Gene[] = []
  ): Chromosome {
    if ((sessions.length === 0 && lockedGenes.length === 0) || slots.length === 0 || rooms.length === 0) {
      return createChromosome();
    }

    const labRooms = rooms.filter((r) => r.hasLabEquipment || r.lab);
    const lectureRooms = rooms.filter((r) => !(r.hasLabEquipment || r.lab));
    const effectiveLabRooms = labRooms.length > 0 ? labRooms : rooms;
    const effectiveLectureRooms = lectureRooms.length > 0 ? lectureRooms : rooms;

    const retainedCount = lockedGenes.length;
    const newSessionsCount = sessions.length;

    const dayToSlots = new Map<string, TimeSlot[]>();
    for (const s of slots) {
      const list = dayToSlots.get(s.dayOfWeek) || [];
      list.push(s);
      dayToSlots.set(s.dayOfWeek, list);
    }
    for (const dSlots of dayToSlots.values()) {
      dSlots.sort((a, b) => a.periodNumber - b.periodNumber);
    }
    const dayKeys = Array.from(dayToSlots.keys());

    const labSessions = sessions.filter((s) => s.isLab);
    const theorySessions = sessions.filter((s) => !s.isLab);

    let population: Chromosome[] = [];

    for (let i = 0; i < this.populationSize; i++) {
      const genes: Gene[] = [];
      const dayUsedPeriods = new Map<string, Set<number>>();

      for (const lg of lockedGenes) {
        genes.push({ ...lg });
        if (lg.timeSlot?.dayOfWeek) {
          const pSet = dayUsedPeriods.get(lg.timeSlot.dayOfWeek) || new Set<number>();
          pSet.add(lg.timeSlot.periodNumber);
          dayUsedPeriods.set(lg.timeSlot.dayOfWeek, pSet);
        }
      }

      // 1. Allocate Laboratory Sessions in atomic 2-hour continuous blocks
      // Support B1 & B2 parallel batch scheduling on the same 2-period slot when batched
      let labDayCursor = i % Math.max(1, dayKeys.length);
      const batchSlotCache = new Map<string, { slot1: TimeSlot; slot2: TimeSlot; day: string }>();

      for (let labIdx = 0; labIdx < labSessions.length; labIdx += 2) {
        const cs1 = labSessions[labIdx];
        const cs2 = labIdx + 1 < labSessions.length ? labSessions[labIdx + 1] : null;
        const batchTag = (cs1.batch || 'ALL').toUpperCase();

        let slot1: TimeSlot | undefined;
        let slot2: TimeSlot | undefined;

        // If B2 and B1 was already placed, try sharing the same time window on the same day for parallel lab rotation
        if (batchTag === 'B2' && batchSlotCache.has('B1_LAST')) {
          const b1Block = batchSlotCache.get('B1_LAST')!;
          // Use a distinct day or shared slot depending on if teachers differ
          slot1 = b1Block.slot1;
          slot2 = b1Block.slot2;
        }

        if (!slot1 || !slot2) {
          let targetDay = dayKeys[labDayCursor % dayKeys.length];
          let dSlots = dayToSlots.get(targetDay) || [];
          let usedP = dayUsedPeriods.get(targetDay) || new Set<number>();
          dayUsedPeriods.set(targetDay, usedP);

          let selectedPair: [number, number] | null = null;
          for (const pair of VALID_LAB_PAIRS) {
            if (pair[1] <= dSlots.length && !usedP.has(pair[0]) && !usedP.has(pair[1])) {
              selectedPair = pair;
              break;
            }
          }

          if (!selectedPair) {
            for (let dOffset = 1; dOffset < dayKeys.length; dOffset++) {
              const altDay = dayKeys[(labDayCursor + dOffset) % dayKeys.length];
              const altSlots = dayToSlots.get(altDay) || [];
              const altUsed = dayUsedPeriods.get(altDay) || new Set<number>();
              dayUsedPeriods.set(altDay, altUsed);
              for (const pair of VALID_LAB_PAIRS) {
                if (pair[1] <= altSlots.length && !altUsed.has(pair[0]) && !altUsed.has(pair[1])) {
                  targetDay = altDay;
                  dSlots = altSlots;
                  usedP = altUsed;
                  selectedPair = pair;
                  break;
                }
              }
              if (selectedPair) break;
            }
          }

          const p1 = selectedPair ? selectedPair[0] : 2;
          const p2 = selectedPair ? selectedPair[1] : 3;
          slot1 = dSlots.find((ts) => ts.periodNumber === p1) || slots[0];
          slot2 = dSlots.find((ts) => ts.periodNumber === p2) || slots[1] || slots[0];

          usedP.add(p1);
          usedP.add(p2);

          if (batchTag === 'B1') {
            batchSlotCache.set('B1_LAST', { slot1, slot2, day: targetDay });
          }
        }

        const labRoom =
          effectiveLabRooms[
            (labIdx + Math.floor(Math.random() * effectiveLabRooms.length)) % effectiveLabRooms.length
          ];

        genes.push({
          geneId: `GENE_${genes.length + 1}_${cs1.sessionId}`,
          timeSlot: slot1,
          classSession: {
            ...cs1,
            dayOfWeek: slot1.dayOfWeek,
            startTime: slot1.startTime,
            endTime: slot1.endTime,
            classroomId: labRoom.id,
            roomNumber: labRoom.roomNumber,
          },
          classroom: labRoom,
          retained: false,
        });

        if (cs2) {
          genes.push({
            geneId: `GENE_${genes.length + 1}_${cs2.sessionId}`,
            timeSlot: slot2,
            classSession: {
              ...cs2,
              dayOfWeek: slot2.dayOfWeek,
              startTime: slot2.startTime,
              endTime: slot2.endTime,
              classroomId: labRoom.id,
              roomNumber: labRoom.roomNumber,
            },
            classroom: labRoom,
            retained: false,
          });
        }

        labDayCursor++;
      }

      // 2. Allocate Theory Sessions with rotating daily offsets to prevent Period 1 lock-in
      const subjectToSessions = new Map<string, ClassSession[]>();
      for (const ts of theorySessions) {
        const list = subjectToSessions.get(ts.subjectName) || [];
        list.push(ts);
        subjectToSessions.set(ts.subjectName, list);
      }
      const subjectKeys = Array.from(subjectToSessions.keys());

      let maxPerSub = 0;
      for (const list of subjectToSessions.values()) {
        if (list.length > maxPerSub) maxPerSub = list.length;
      }

      const distributedTheory: ClassSession[] = [];
      for (let round = 0; round < maxPerSub; round++) {
        for (let sIdx = 0; sIdx < subjectKeys.length; sIdx++) {
          const rotatedIdx = (sIdx + i + round) % subjectKeys.length;
          const subList = subjectToSessions.get(subjectKeys[rotatedIdx]);
          if (subList && round < subList.length) {
            distributedTheory.push(subList[round]);
          }
        }
      }

      let theoryDayIdx = i % Math.max(1, dayKeys.length);
      for (const session of distributedTheory) {
        const targetDay = dayKeys[theoryDayIdx % dayKeys.length];
        const dSlots = dayToSlots.get(targetDay) || [];
        const usedP = dayUsedPeriods.get(targetDay) || new Set<number>();
        dayUsedPeriods.set(targetDay, usedP);

        let chosenSlot: TimeSlot | undefined;
        for (const ts of dSlots) {
          if (!usedP.has(ts.periodNumber)) {
            chosenSlot = ts;
            usedP.add(ts.periodNumber);
            break;
          }
        }

        if (!chosenSlot) {
          for (const altDay of dayKeys) {
            const altSlots = dayToSlots.get(altDay) || [];
            const altUsed = dayUsedPeriods.get(altDay) || new Set<number>();
            dayUsedPeriods.set(altDay, altUsed);
            for (const ts of altSlots) {
              if (!altUsed.has(ts.periodNumber)) {
                chosenSlot = ts;
                altUsed.add(ts.periodNumber);
                break;
              }
            }
            if (chosenSlot) break;
          }
        }

        if (!chosenSlot) {
          chosenSlot = slots[Math.floor(Math.random() * slots.length)];
        }

        const room = effectiveLectureRooms[Math.floor(Math.random() * effectiveLectureRooms.length)];
        genes.push({
          geneId: `GENE_${genes.length + 1}_${session.sessionId}`,
          timeSlot: chosenSlot,
          classSession: {
            ...session,
            dayOfWeek: chosenSlot.dayOfWeek,
            startTime: chosenSlot.startTime,
            endTime: chosenSlot.endTime,
            classroomId: room.id,
            roomNumber: room.roomNumber,
          },
          classroom: room,
          retained: false,
        });

        theoryDayIdx++;
      }

      const chrom = createChromosome(genes);
      chrom.retainedCount = retainedCount;
      chrom.newAllocationsCount = newSessionsCount;
      evaluateFitness(chrom);
      population.push(chrom);
    }

    // Evolve over generations
    for (let gen = 0; gen < this.maxGenerations; gen++) {
      population.sort((a, b) => b.fitnessScore - a.fitnessScore);
      if (population[0].fitnessScore >= 95.0 && population[0].hardViolations === 0) {
        break;
      }

      const nextGen: Chromosome[] = [population[0]];
      while (nextGen.length < this.populationSize) {
        const p1 = this.tournamentSelect(population);
        const p2 = this.tournamentSelect(population);
        const child = this.crossover(p1, p2);

        if (Math.random() < this.mutationRate) {
          this.mutate(child, slots, rooms);
          repairChromosome(child, slots, rooms);
        } else {
          evaluateFitness(child);
        }
        nextGen.push(child);
      }
      population = nextGen;
    }

    population.sort((a, b) => b.fitnessScore - a.fitnessScore);
    const best = population[0];
    // Sync gene fields onto embedded classSessions
    best.genes = best.genes.map((g) => ({
      ...g,
      classSession: {
        ...g.classSession,
        dayOfWeek: g.timeSlot.dayOfWeek,
        startTime: g.timeSlot.startTime,
        endTime: g.timeSlot.endTime,
        classroomId: g.classroom.id,
        roomNumber: g.classroom.roomNumber,
      },
    }));
    evaluateFitness(best);
    return best;
  }

  private tournamentSelect(population: Chromosome[]): Chromosome {
    let best: Chromosome | null = null;
    for (let i = 0; i < 3; i++) {
      const comp = population[Math.floor(Math.random() * population.length)];
      if (!best || comp.fitnessScore > best.fitnessScore) {
        best = comp;
      }
    }
    return best!;
  }

  private crossover(p1: Chromosome, p2: Chromosome): Chromosome {
    const childGenes: Gene[] = [];
    const point = p1.genes.length > 0 ? Math.floor(Math.random() * p1.genes.length) : 0;
    for (let i = 0; i < p1.genes.length; i++) {
      const g = i < point ? p1.genes[i] : p2.genes[i] || p1.genes[i];
      childGenes.push({ ...g });
    }
    return createChromosome(childGenes);
  }

  private mutate(c: Chromosome, slots: TimeSlot[], rooms: Classroom[]): void {
    if (c.genes.length === 0) return;
    const idx = Math.floor(Math.random() * c.genes.length);
    const gene = c.genes[idx];
    if (gene.retained) return;

    const isLab = !!(gene.classSession.isLab || gene.classSession.lab);
    // Keep labs on non-break-starting periods
    const candidateSlots = isLab
      ? slots.filter((s) => s.periodNumber !== 1 && s.periodNumber !== 5 && s.periodNumber !== 8)
      : slots;
    const pickedSlots = candidateSlots.length > 0 ? candidateSlots : slots;
    gene.timeSlot = pickedSlots[Math.floor(Math.random() * pickedSlots.length)];

    const candidateRooms = rooms.filter((r) => (isLab ? r.hasLabEquipment || r.lab : !(r.hasLabEquipment || r.lab)));
    const pool = candidateRooms.length > 0 ? candidateRooms : rooms;
    gene.classroom = pool[Math.floor(Math.random() * pool.length)];
  }
}
