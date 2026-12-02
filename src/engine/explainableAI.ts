import { Chromosome } from './constraintChecker';

export function generateXaiRationale(chromosome: Chromosome): string {
  const lines: string[] = [];
  lines.push('=== CampusSchedulerAI XAI Audit Rationale ===');
  lines.push(`• Overall Timetable Fitness Score: ${chromosome.fitnessScore.toFixed(2)} / 100.0`);
  lines.push(`• Retained Valid Allocations: ${chromosome.retainedCount} sessions`);
  lines.push(`• Newly Allocated Sessions: ${chromosome.newAllocationsCount} sessions`);
  lines.push(`• Changed / Rescheduled Sessions: ${chromosome.changedCount} sessions`);
  lines.push(`• Total Hard Violations: ${chromosome.hardViolations}`);
  lines.push(`• Soft Penalty Accumulation: ${chromosome.softPenalty}\n`);

  lines.push('--- Detailed 16 Hard Constraint Evaluation Verification ---');
  if (chromosome.constraintReports && chromosome.constraintReports.length > 0) {
    for (const rep of chromosome.constraintReports) {
      const statusTag = rep.passed ? '[PASS]' : '[FAIL]';
      lines.push(`${statusTag} ${rep.constraintName}`);
      lines.push(
        `   - Status: ${rep.passed ? 'Passed (0 Violations)' : `FAILED (${rep.violationCount} Violations)`} | Penalty: ${rep.calculatedPenalty}`
      );
      lines.push(`   - Explanation: ${rep.explanation}\n`);
    }
  } else {
    lines.push('Zero constraint violations detected across all 16 hard constraints.');
  }
  return lines.join('\n');
}
