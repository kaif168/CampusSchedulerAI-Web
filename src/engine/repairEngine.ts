import { Classroom, TimeSlot } from '../types/models';
import { Chromosome, evaluateFitness, Gene } from './constraintChecker';

const MAX_REPAIR_ROUNDS = 3;
const VALID_LAB_PAIRS: [number, number][] = [
  [2, 3],
  [4, 5],
  [6, 7],
  [7, 8],
];

function isBetter(
  candidateHard: number,
  candidateFitness: number,
  currentHard: number,
  currentFitness: number
): boolean {
  if (candidateHard < currentHard) return true;
  return candidateHard === currentHard && candidateFitness > currentFitness;
}

function findLabPartner(genes: Gene[], gene: Gene): Gene | null {
  const day = gene.timeSlot?.dayOfWeek;
  const sub = gene.classSession.classAssignmentId || gene.classSession.subjectName;
  const batch = (gene.classSession.batch || 'ALL').toUpperCase();
  const sec = `${gene.classSession.semester}_${gene.classSession.section}`;
  const candidates = genes.filter(
    (g) =>
      g.geneId !== gene.geneId &&
      !g.retained &&
      (g.classSession.isLab || g.classSession.lab) &&
      g.timeSlot?.dayOfWeek === day &&
      (g.classSession.classAssignmentId || g.classSession.subjectName) === sub &&
      (g.classSession.batch || 'ALL').toUpperCase() === batch &&
      `${g.classSession.semester}_${g.classSession.section}` === sec
  );
  if (candidates.length === 0) return null;
  const p = gene.timeSlot?.periodNumber || 0;
  return candidates.find((c) => Math.abs((c.timeSlot?.periodNumber || 0) - p) === 1) || candidates[0];
}

export function repairChromosome(
  chromosome: Chromosome,
  availableSlots: TimeSlot[],
  availableRooms: Classroom[]
): void {
  if (!chromosome || !chromosome.genes) return;
  if ((!availableSlots || availableSlots.length === 0) && (!availableRooms || availableRooms.length === 0)) {
    return;
  }

  evaluateFitness(chromosome);
  if (chromosome.hardViolations === 0) return;

  // Build valid 2-period lab slot pairs grouped by day
  const slotsByDay = new Map<string, Map<number, TimeSlot>>();
  for (const s of availableSlots) {
    if (!s || s.breakSlot) continue;
    const dMap = slotsByDay.get(s.dayOfWeek) || new Map<number, TimeSlot>();
    dMap.set(s.periodNumber, s);
    slotsByDay.set(s.dayOfWeek, dMap);
  }
  const continuousLabPairs: [TimeSlot, TimeSlot][] = [];
  for (const [day, dMap] of slotsByDay.entries()) {
    const isSat = day.toLowerCase() === 'saturday';
    for (const [p1, p2] of VALID_LAB_PAIRS) {
      if (isSat && p2 > 5) continue;
      const s1 = dMap.get(p1);
      const s2 = dMap.get(p2);
      if (s1 && s2) continuousLabPairs.push([s1, s2]);
    }
  }

  for (let round = 0; round < MAX_REPAIR_ROUNDS; round++) {
    let improved = false;
    const processedLabIds = new Set<string>();

    for (const gene of chromosome.genes) {
      if (!gene || gene.retained) continue;
      const isLab = !!(gene.classSession?.isLab || gene.classSession?.lab);

      if (isLab) {
        if (processedLabIds.has(gene.geneId)) continue;
        const partner = findLabPartner(chromosome.genes, gene);
        processedLabIds.add(gene.geneId);
        if (partner) processedLabIds.add(partner.geneId);

        let beforeHard = chromosome.hardViolations;
        let beforeFitness = chromosome.fitnessScore;

        if (partner) {
          // Repair 2-hour continuous lab pair atomically so continuity is never split
          for (const [cand1, cand2] of continuousLabPairs) {
            if (cand1.slotId === gene.timeSlot?.slotId && cand2.slotId === partner.timeSlot?.slotId) continue;
            const orig1 = gene.timeSlot;
            const orig2 = partner.timeSlot;
            const firstHalf = (orig1?.periodNumber || 0) <= (orig2?.periodNumber || 0);
            gene.timeSlot = firstHalf ? cand1 : cand2;
            partner.timeSlot = firstHalf ? cand2 : cand1;
            evaluateFitness(chromosome);

            if (isBetter(chromosome.hardViolations, chromosome.fitnessScore, beforeHard, beforeFitness)) {
              beforeHard = chromosome.hardViolations;
              beforeFitness = chromosome.fitnessScore;
              improved = true;
            } else {
              gene.timeSlot = orig1;
              partner.timeSlot = orig2;
              evaluateFitness(chromosome);
            }
            if (chromosome.hardViolations === 0) return;
          }

          const labRooms = availableRooms.filter((r) => r && r.available !== false && (r.hasLabEquipment || r.lab));
          const roomPool = labRooms.length > 0 ? labRooms : availableRooms;
          for (const candRoom of roomPool) {
            if (!candRoom || candRoom.id === gene.classroom?.id) continue;
            const origR1 = gene.classroom;
            const origR2 = partner.classroom;
            gene.classroom = candRoom;
            partner.classroom = candRoom;
            evaluateFitness(chromosome);

            if (isBetter(chromosome.hardViolations, chromosome.fitnessScore, beforeHard, beforeFitness)) {
              beforeHard = chromosome.hardViolations;
              beforeFitness = chromosome.fitnessScore;
              improved = true;
            } else {
              gene.classroom = origR1;
              partner.classroom = origR2;
              evaluateFitness(chromosome);
            }
            if (chromosome.hardViolations === 0) return;
          }
        }
        continue;
      }

      let beforeHard = chromosome.hardViolations;
      let beforeFitness = chromosome.fitnessScore;

      // Try TimeSlot repairs for non-lab sessions
      for (const candidate of availableSlots) {
        if (!candidate || candidate.slotId === gene.timeSlot?.slotId) continue;

        const original = gene.timeSlot;
        gene.timeSlot = candidate;
        evaluateFitness(chromosome);

        if (isBetter(chromosome.hardViolations, chromosome.fitnessScore, beforeHard, beforeFitness)) {
          beforeHard = chromosome.hardViolations;
          beforeFitness = chromosome.fitnessScore;
          improved = true;
        } else {
          gene.timeSlot = original;
          evaluateFitness(chromosome);
        }

        if (chromosome.hardViolations === 0) return;
      }

      // Try Classroom repairs for non-lab sessions
      for (const candidate of availableRooms) {
        if (!candidate || !candidate.available) continue;
        if (candidate.id === gene.classroom?.id) continue;

        const original = gene.classroom;
        gene.classroom = candidate;
        evaluateFitness(chromosome);

        if (isBetter(chromosome.hardViolations, chromosome.fitnessScore, beforeHard, beforeFitness)) {
          beforeHard = chromosome.hardViolations;
          beforeFitness = chromosome.fitnessScore;
          improved = true;
        } else {
          gene.classroom = original;
          evaluateFitness(chromosome);
        }

        if (chromosome.hardViolations === 0) return;
      }
    }

    if (!improved) break;
  }

  evaluateFitness(chromosome);
}
