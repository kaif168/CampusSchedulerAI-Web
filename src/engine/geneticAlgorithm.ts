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
      const matchedSub = subjectList.find((s) => s.id === ca.subjectId || s.name === ca.subjectName);
      const isLab = ca.classType?.toLowerCase() === 'lab' || Boolean(matchedSub?.isLab);
      let requiredSessions = ca.weeklyHours || 0;
      if (requiredSessions <= 0 && matchedSub) {
        requiredSessions = matchedSub.weeklyHoursRequired > 0 ? matchedSub.weeklyHoursRequired : matchedSub.credits;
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
      // Support B1 & B2 parallel batch scheduling on the same 2-period slot when teachers & lab rooms are distinct
      let labDayCursor = i % Math.max(1, dayKeys.length);
      const b1Blocks: {
        slot1: TimeSlot;
        slot2: TimeSlot;
        day: string;
        teacherId: string;
        roomId: string;
        pairedWithB2: boolean;
      }[] = [];
      const usedTeacherSlots = new Set<string>();
      const usedRoomSlots = new Set<string>();
      const batchUsedPeriods = new Map<string, Set<number>>();
      const unschedulableConflicts: string[] = [];

      const markBatchPeriod = (day: string, batchTag: string, p: number) => {
        const markKey = (key: string) => {
          const s = batchUsedPeriods.get(key) || new Set<number>();
          s.add(p);
          batchUsedPeriods.set(key, s);
        };
        if (batchTag === 'ALL') {
          markKey(`${day}@ALL`);
          markKey(`${day}@B1`);
          markKey(`${day}@B2`);
        } else {
          markKey(`${day}@${batchTag}`);
          markKey(`${day}@ALL`);
        }
        const legacySet = dayUsedPeriods.get(day) || new Set<number>();
        legacySet.add(p);
        dayUsedPeriods.set(day, legacySet);
      };

      const isBatchPeriodUsed = (day: string, batchTag: string, p: number): boolean => {
        if (batchTag === 'ALL') {
          return (
            Boolean(batchUsedPeriods.get(`${day}@ALL`)?.has(p)) ||
            Boolean(batchUsedPeriods.get(`${day}@B1`)?.has(p)) ||
            Boolean(batchUsedPeriods.get(`${day}@B2`)?.has(p))
          );
        }
        return (
          Boolean(batchUsedPeriods.get(`${day}@${batchTag}`)?.has(p)) ||
          Boolean(batchUsedPeriods.get(`${day}@ALL`)?.has(p))
        );
      };

      for (const lg of lockedGenes) {
        if (lg.timeSlot?.dayOfWeek) {
          const bTag = (lg.classSession.batch || 'ALL').toUpperCase();
          markBatchPeriod(lg.timeSlot.dayOfWeek, bTag, lg.timeSlot.periodNumber);
          const tId = lg.classSession.facultyId || lg.classSession.teacherUid || '';
          if (tId) usedTeacherSlots.add(`${tId}@${lg.timeSlot.dayOfWeek}@P${lg.timeSlot.periodNumber}`);
          if (lg.classroom?.id) usedRoomSlots.add(`${lg.classroom.id}@${lg.timeSlot.dayOfWeek}@P${lg.timeSlot.periodNumber}`);
        }
      }

      for (let labIdx = 0; labIdx < labSessions.length; labIdx += 2) {
        const cs1 = labSessions[labIdx];
        const cs2 = labIdx + 1 < labSessions.length ? labSessions[labIdx + 1] : null;
        const batchTag = (cs1.batch || 'ALL').toUpperCase();
        const tKey = cs1.facultyId || cs1.teacherUid || cs1.teacherName || `FAC_${labIdx}`;

        let slot1: TimeSlot | undefined;
        let slot2: TimeSlot | undefined;
        let labRoom: Classroom | undefined;

        // If B2 and a compatible B1 block exists with a different teacher and an unused lab room, schedule in parallel
        if (batchTag === 'B2') {
          for (const b1 of b1Blocks) {
            if (b1.pairedWithB2) continue;
            if (b1.teacherId === tKey) continue;
            const p1 = b1.slot1.periodNumber;
            const p2 = b1.slot2.periodNumber;
            if (
              isBatchPeriodUsed(b1.day, 'B2', p1) ||
              isBatchPeriodUsed(b1.day, 'B2', p2) ||
              usedTeacherSlots.has(`${tKey}@${b1.day}@P${p1}`) ||
              usedTeacherSlots.has(`${tKey}@${b1.day}@P${p2}`)
            ) {
              continue;
            }
            const freeRoom = effectiveLabRooms.find(
              (r) =>
                !usedRoomSlots.has(`${r.id}@${b1.day}@P${p1}`) &&
                !usedRoomSlots.has(`${r.id}@${b1.day}@P${p2}`)
            );
            if (freeRoom) {
              slot1 = b1.slot1;
              slot2 = b1.slot2;
              labRoom = freeRoom;
              b1.pairedWithB2 = true;
              markBatchPeriod(b1.day, 'B2', p1);
              markBatchPeriod(b1.day, 'B2', p2);
              usedTeacherSlots.add(`${tKey}@${b1.day}@P${p1}`);
              usedTeacherSlots.add(`${tKey}@${b1.day}@P${p2}`);
              usedRoomSlots.add(`${freeRoom.id}@${b1.day}@P${p1}`);
              usedRoomSlots.add(`${freeRoom.id}@${b1.day}@P${p2}`);
              break;
            }
          }
        }

        if (!slot1 || !slot2 || !labRoom) {
          let foundDay: string | null = null;
          let selectedPair: [number, number] | null = null;
          let chosenRoom: Classroom | undefined;

          for (let dOffset = 0; dOffset < dayKeys.length; dOffset++) {
            const candidateDay = dayKeys[(labDayCursor + dOffset) % dayKeys.length];
            const dSlots = dayToSlots.get(candidateDay) || [];
            const isSat = candidateDay.toLowerCase() === 'saturday';

            for (const pair of VALID_LAB_PAIRS) {
              if (isSat && pair[1] > 5) continue;
              const s1 = dSlots.find((ts) => ts.periodNumber === pair[0] && !ts.breakSlot);
              const s2 = dSlots.find((ts) => ts.periodNumber === pair[1] && !ts.breakSlot);
              if (!s1 || !s2) continue;

              if (
                isBatchPeriodUsed(candidateDay, batchTag, pair[0]) ||
                isBatchPeriodUsed(candidateDay, batchTag, pair[1])
              ) {
                continue;
              }
              if (
                usedTeacherSlots.has(`${tKey}@${candidateDay}@P${pair[0]}`) ||
                usedTeacherSlots.has(`${tKey}@${candidateDay}@P${pair[1]}`)
              ) {
                continue;
              }

              const startRoomOffset = labIdx % effectiveLabRooms.length;
              for (let rOff = 0; rOff < effectiveLabRooms.length; rOff++) {
                const candRoom = effectiveLabRooms[(startRoomOffset + rOff) % effectiveLabRooms.length];
                if (
                  !usedRoomSlots.has(`${candRoom.id}@${candidateDay}@P${pair[0]}`) &&
                  !usedRoomSlots.has(`${candRoom.id}@${candidateDay}@P${pair[1]}`)
                ) {
                  foundDay = candidateDay;
                  selectedPair = pair;
                  slot1 = s1;
                  slot2 = s2;
                  chosenRoom = candRoom;
                  break;
                }
              }
              if (selectedPair) break;
            }
            if (selectedPair) break;
          }

          if (!selectedPair || !slot1 || !slot2 || !chosenRoom || !foundDay) {
            unschedulableConflicts.push(
              `No conflict-free continuous 2-hour block (P2-P3, P4-P5, P6-P7, or P7-P8) is available for lab '${cs1.subjectName}' (${batchTag}) across [${dayKeys.join(', ')}] with teacher/lab-room constraints.`
            );
            labDayCursor++;
            continue;
          }

          labRoom = chosenRoom;
          markBatchPeriod(foundDay, batchTag, selectedPair[0]);
          markBatchPeriod(foundDay, batchTag, selectedPair[1]);
          usedTeacherSlots.add(`${tKey}@${foundDay}@P${selectedPair[0]}`);
          usedTeacherSlots.add(`${tKey}@${foundDay}@P${selectedPair[1]}`);
          usedRoomSlots.add(`${labRoom.id}@${foundDay}@P${selectedPair[0]}`);
          usedRoomSlots.add(`${labRoom.id}@${foundDay}@P${selectedPair[1]}`);

          if (batchTag === 'B1') {
            b1Blocks.push({
              slot1,
              slot2,
              day: foundDay,
              teacherId: tKey,
              roomId: labRoom.id,
              pairedWithB2: false,
            });
          }
        }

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
      chrom.unschedulableConflicts = unschedulableConflicts;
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
    const child = createChromosome(childGenes);
    child.unschedulableConflicts = p1.unschedulableConflicts || p2.unschedulableConflicts || [];
    return child;
  }

  private mutate(c: Chromosome, slots: TimeSlot[], rooms: Classroom[]): void {
    if (c.genes.length === 0) return;
    const idx = Math.floor(Math.random() * c.genes.length);
    const gene = c.genes[idx];
    if (gene.retained) return;

    const isLab = !!(gene.classSession.isLab || gene.classSession.lab);
    if (isLab) {
      // Mutate the entire continuous 2-hour lab pair atomically onto another valid consecutive pair
      const partner = c.genes.find(
        (g) =>
          g.geneId !== gene.geneId &&
          !g.retained &&
          (g.classSession.isLab || g.classSession.lab) &&
          g.timeSlot?.dayOfWeek === gene.timeSlot?.dayOfWeek &&
          (g.classSession.classAssignmentId || g.classSession.subjectName) ===
            (gene.classSession.classAssignmentId || gene.classSession.subjectName) &&
          (g.classSession.batch || 'ALL').toUpperCase() === (gene.classSession.batch || 'ALL').toUpperCase()
      );
      const validPairs: [TimeSlot, TimeSlot][] = [];
      const dayGroups = new Map<string, Map<number, TimeSlot>>();
      for (const s of slots) {
        if (!s || s.breakSlot) continue;
        const m = dayGroups.get(s.dayOfWeek) || new Map<number, TimeSlot>();
        m.set(s.periodNumber, s);
        dayGroups.set(s.dayOfWeek, m);
      }
      for (const [day, m] of dayGroups.entries()) {
        const isSat = day.toLowerCase() === 'saturday';
        for (const [p1, p2] of VALID_LAB_PAIRS) {
          if (isSat && p2 > 5) continue;
          const s1 = m.get(p1);
          const s2 = m.get(p2);
          if (s1 && s2) validPairs.push([s1, s2]);
        }
      }
      const labRooms = rooms.filter((r) => r.hasLabEquipment || r.lab);
      const roomPool = labRooms.length > 0 ? labRooms : rooms;
      const pickedRoom = roomPool[Math.floor(Math.random() * roomPool.length)];
      if (validPairs.length > 0) {
        const [ns1, ns2] = validPairs[Math.floor(Math.random() * validPairs.length)];
        if (partner) {
          const isFirst = (gene.timeSlot?.periodNumber || 0) <= (partner.timeSlot?.periodNumber || 0);
          gene.timeSlot = isFirst ? ns1 : ns2;
          partner.timeSlot = isFirst ? ns2 : ns1;
          gene.classroom = pickedRoom;
          partner.classroom = pickedRoom;
        } else {
          gene.timeSlot = ns1;
          gene.classroom = pickedRoom;
        }
      }
      return;
    }

    const pickedSlots = slots.filter((s) => !s.breakSlot);
    const poolSlots = pickedSlots.length > 0 ? pickedSlots : slots;
    gene.timeSlot = poolSlots[Math.floor(Math.random() * poolSlots.length)];

    const candidateRooms = rooms.filter((r) => !(r.hasLabEquipment || r.lab));
    const pool = candidateRooms.length > 0 ? candidateRooms : rooms;
    gene.classroom = pool[Math.floor(Math.random() * pool.length)];
  }
}
