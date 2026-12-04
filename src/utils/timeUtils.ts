export const WORKING_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const REGULAR_PERIODS = [
  { period: 1, start: '08:20 AM', end: '09:00 AM', label: 'P1' },
  { period: 2, start: '09:20 AM', end: '10:10 AM', label: 'P2' },
  { period: 3, start: '10:10 AM', end: '11:00 AM', label: 'P3' },
  { period: 4, start: '11:00 AM', end: '11:55 AM', label: 'P4' },
  { period: 5, start: '11:55 AM', end: '12:50 PM', label: 'P5' },
  { period: 6, start: '01:40 PM', end: '02:30 PM', label: 'P6' },
  { period: 7, start: '02:30 PM', end: '03:20 PM', label: 'P7' },
  { period: 8, start: '03:20 PM', end: '04:10 PM', label: 'P8' },
];

export function parseTimeToMinutes(timeStr?: string): number {
  if (!timeStr || !timeStr.trim()) return 0;
  const s = timeStr.trim().toUpperCase();
  const isPm = s.includes('PM');
  const isAm = s.includes('AM');
  const cleaned = s.replace(/[^0-9:]/g, '').trim();
  const parts = cleaned.split(':');
  if (parts.length >= 2) {
    let hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    if (Number.isNaN(hours) || Number.isNaN(minutes)) return 0;
    if (isPm && hours < 12) hours += 12;
    if (isAm && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }
  return 0;
}

export function deducePeriodNumber(startTime?: string): number {
  if (!startTime) return 0;
  const s = startTime.trim();
  if (s.includes('8:20')) return 1;
  if (s.includes('9:20')) return 2;
  if (s.includes('10:10')) return 3;
  if (s.includes('11:00')) return 4;
  if (s.includes('11:55')) return 5;
  if (s.includes('1:40') || s.includes('13:40')) return 6;
  if (s.includes('2:30') || s.includes('14:30')) return 7;
  if (s.includes('3:20') || s.includes('15:20')) return 8;
  const mins = parseTimeToMinutes(s);
  if (mins >= 490 && mins < 550) return 1;
  if (mins >= 550 && mins < 610) return 2;
  if (mins >= 610 && mins < 660) return 3;
  if (mins >= 660 && mins < 715) return 4;
  if (mins >= 715 && mins < 775) return 5;
  if (mins >= 810 && mins < 870) return 6;
  if (mins >= 870 && mins < 920) return 7;
  if (mins >= 920) return 8;
  return 0;
}

export function getDayOrder(day?: string): number {
  if (!day) return 7;
  const d = day.trim().toLowerCase();
  if (d.startsWith('mon')) return 1;
  if (d.startsWith('tue')) return 2;
  if (d.startsWith('wed')) return 3;
  if (d.startsWith('thu')) return 4;
  if (d.startsWith('fri')) return 5;
  if (d.startsWith('sat')) return 6;
  if (d.startsWith('sun')) return 7;
  return 8;
}

export function getIstNow(): Date {
  // Always compute date/time in college timezone Asia/Kolkata
  const nowStr = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  return new Date(nowStr);
}

export function getTodayIsoIst(): string {
  const ist = getIstNow();
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getEffectiveAcademicDay(date: Date = getIstNow()): string {
  const dow = date.getDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (dow >= 1 && dow <= 5) return dayNames[dow];
  if (dow === 6) {
    // week of month for Saturday
    const weekNumber = Math.ceil(date.getDate() / 7);
    if (weekNumber === 2) return 'Monday'; // 2nd Saturday mirrors Monday
    if (weekNumber === 4) return 'Tuesday'; // 4th Saturday mirrors Tuesday
    return 'Holiday'; // 1st & 3rd Saturday are holidays
  }
  return 'Sunday';
}

export function formatSemesterOrdinal(semNumber: number): string {
  switch (semNumber) {
    case 1: return '1st Semester';
    case 2: return '2nd Semester';
    case 3: return '3rd Semester';
    case 4: return '4th Semester';
    case 5: return '5th Semester';
    case 6: return '6th Semester';
    case 7: return '7th Semester';
    case 8: return '8th Semester';
    default: return `${semNumber}th Semester`;
  }
}

export function extractSemesterNumber(semRaw: any): number {
  if (typeof semRaw === 'number') return semRaw;
  if (!semRaw) return 0;
  const digits = String(semRaw).replace(/[^0-9]/g, '');
  if (digits) return parseInt(digits, 10);
  const up = String(semRaw).toUpperCase();
  if (up.includes('VIII')) return 8;
  if (up.includes('VII')) return 7;
  if (up.includes('VI')) return 6;
  if (up.includes('IV')) return 4;
  if (up.includes('V')) return 5;
  if (up.includes('III')) return 3;
  if (up.includes('II')) return 2;
  if (up.includes('I')) return 1;
  return 0;
}

export function normalizeSection(sec?: string): string {
  if (!sec) return '';
  let s = sec.trim();
  if (s.toLowerCase().startsWith('section')) s = s.slice(7).trim();
  else if (s.toLowerCase().startsWith('sec')) s = s.slice(3).trim();
  return s.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function getWorkloadForDesignation(designation?: string): number {
  if (!designation || !designation.trim()) return 14;
  const d = designation.trim().toLowerCase().replace(/\./g, '');
  if (d.includes('associate professor') || d === 'associate') return 16;
  if (d.includes('assistant professor') || d.includes('assistant')) return 14;
  if (d === 'professor' || d.includes('professor') || d.includes('hod') || d.includes('principal')) return 10;
  return 14;
}

/**
 * Dynamic time-based greeting using local clock:
 * 5:00 AM - 11:59 AM  -> Good Morning
 * 12:00 PM - 4:59 PM  -> Good Afternoon
 * 5:00 PM - 8:59 PM   -> Good Evening
 * 9:00 PM - 4:59 AM   -> Good Night
 */
export function getGreetingText(now: Date = new Date()): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'Good Morning';
  if (h >= 12 && h < 17) return 'Good Afternoon';
  if (h >= 17 && h < 21) return 'Good Evening';
  return 'Good Night';
}

export function formatTimeGreeting(name?: string, now: Date = new Date()): string {
  const cleanName = (name || '').trim();
  const greet = getGreetingText(now);
  return cleanName ? `${greet}, ${cleanName}!` : `${greet}!`;
}
