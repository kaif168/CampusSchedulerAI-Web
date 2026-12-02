import { Classroom, TimeSlot } from '../types/models';
import { Chromosome, evaluateFitness } from './constraintChecker';

const MAX_REPAIR_ROUNDS = 3;

function isBetter(
  candidateHard: number,
  candidateFitness: number,
  currentHard: number,
  currentFitness: number
): boolean {
  if (candidateHard < currentHard) return true;
  return candidateHard === currentHard && candidateFitness > currentFitness;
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

  for (let round = 0; round < MAX_REPAIR_ROUNDS; round++) {
    let improved = false;

    for (const gene of chromosome.genes) {
      if (!gene || gene.retained) continue;

      let beforeHard = chromosome.hardViolations;
      let beforeFitness = chromosome.fitnessScore;

      // Try TimeSlot repairs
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

      // Try Classroom repairs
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
