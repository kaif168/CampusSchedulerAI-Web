import * as XLSX from 'xlsx';
import { Timetable, TimetableSlot } from '../types/models';
import { deducePeriodNumber, getDayOrder, parseTimeToMinutes, WORKING_DAYS } from './timeUtils';
import { formatCollegeName, formatDepartmentName } from './collegeIdentity';

function buildGridRows(slots: TimetableSlot[], batchFilter = 'ALL') {
  const dayMap = new Map<string, Map<number, TimetableSlot[]>>();
  for (const d of WORKING_DAYS) {
    dayMap.set(d, new Map<number, TimetableSlot[]>());
  }

  for (const s of slots) {
    if (!s) continue;
    if (batchFilter !== 'ALL') {
      const b = (s.batch || '').trim().toUpperCase();
      if (b && b !== 'ALL' && b !== batchFilter.toUpperCase()) continue;
    }
    const rawDay = (s.day || s.dayOfWeek || 'Monday').trim();
    const matchedDay = WORKING_DAYS.find(
      (d) =>
        d.toLowerCase() === rawDay.toLowerCase() ||
        rawDay.toUpperCase().startsWith(d.slice(0, 3).toUpperCase())
    );
    if (!matchedDay) continue;
    const p = s.periodIndex && s.periodIndex > 0 ? s.periodIndex : deducePeriodNumber(s.startTime);
    if (p >= 1 && p <= 8) {
      const pMap = dayMap.get(matchedDay)!;
      const list = pMap.get(p) || [];
      list.push(s);
      pMap.set(p, list);
    }
  }

  const headerRow = [
    'DAY',
    'PERIOD 1\n(08:20 - 09:00 AM)',
    'TEA BREAK\n(09:00 - 09:20 AM)',
    'PERIOD 2\n(09:20 - 10:10 AM)',
    'PERIOD 3\n(10:10 - 11:00 AM)',
    'PERIOD 4\n(11:00 - 11:55 AM)',
    'PERIOD 5\n(11:55 - 12:50 PM)',
    'LUNCH BREAK\n(12:50 - 01:40 PM)',
    'PERIOD 6\n(01:40 - 02:30 PM)',
    'PERIOD 7\n(02:30 - 03:20 PM)',
    'PERIOD 8\n(03:20 - 04:10 PM)',
  ];

  const rows: any[][] = [headerRow];

  const formatPeriodCell = (list?: TimetableSlot[]) => {
    if (!list || list.length === 0) return '-';
    return list
      .map((s) => {
        const isLab = !!(s.isLab || s.lab || s.classType?.toLowerCase() === 'lab');
        const bTag = s.batch && s.batch.toUpperCase() !== 'ALL' ? ` [${s.batch}]` : '';
        const room = s.roomName || s.roomNumber || '101';
        const teacher = s.teacherName || s.facultyName || 'Faculty';
        return `${s.subjectName || 'Class'}${bTag}\n${teacher}\n[${isLab ? 'LAB' : 'ROOM'} ${room}]`;
      })
      .join('\n---\n');
  };

  for (const day of WORKING_DAYS) {
    const pMap = dayMap.get(day)!;
    const isSat = day === 'Saturday';
    rows.push([
      day.toUpperCase(),
      formatPeriodCell(pMap.get(1)),
      'TEA BREAK\n20 min',
      formatPeriodCell(pMap.get(2)),
      formatPeriodCell(pMap.get(3)),
      formatPeriodCell(pMap.get(4)),
      formatPeriodCell(pMap.get(5)),
      'LUNCH BREAK\n50 min',
      isSat ? 'SATURDAY SCHEDULE' : formatPeriodCell(pMap.get(6)),
      isSat ? '2nd Sat: Mon Order' : formatPeriodCell(pMap.get(7)),
      isSat ? '4th Sat: Tue Order' : formatPeriodCell(pMap.get(8)),
    ]);
  }

  return rows;
}

function buildDetailRows(slots: TimetableSlot[], batchFilter = 'ALL', semester?: number, section?: string) {
  const filtered = slots
    .filter((s) => {
      if (batchFilter === 'ALL') return true;
      const b = (s.batch || '').trim().toUpperCase();
      return !b || b === 'ALL' || b === batchFilter.toUpperCase();
    })
    .sort((a, b) => {
      const da = getDayOrder(a.day || a.dayOfWeek);
      const db = getDayOrder(b.day || b.dayOfWeek);
      if (da !== db) return da - db;
      return parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
    });

  const rows: any[][] = [
    [
      'Sl.',
      'Day',
      'Period',
      'Start Time',
      'End Time',
      'Duration',
      'Subject Code',
      'Subject Name',
      'Type',
      'Faculty Name',
      'Semester',
      'Section',
      'Batch',
      'Room / Laboratory',
    ],
  ];

  filtered.forEach((s, idx) => {
    const isLab = !!(s.isLab || s.lab || s.classType?.toLowerCase() === 'lab');
    rows.push([
      idx + 1,
      s.day || s.dayOfWeek || 'Monday',
      s.periodIndex && s.periodIndex > 0 ? s.periodIndex : deducePeriodNumber(s.startTime),
      s.startTime || '08:20 AM',
      s.endTime || '09:00 AM',
      `${s.duration && s.duration > 0 ? s.duration : isLab ? 2 : 1} hr(s)`,
      s.subjectCode || '',
      s.subjectName || 'Class Session',
      isLab ? 'Lab' : 'Theory',
      s.teacherName || s.facultyName || 'Faculty',
      semester || 7,
      section || s.sectionName || s.sectionId || 'A',
      s.batch && s.batch.trim() ? s.batch : 'ALL',
      s.roomName || s.roomNumber || 'Room 101',
    ]);
  });

  return rows;
}

export function exportTimetableXlsx(timetable: Timetable, batchFilter = 'ALL'): void {
  const colName = formatCollegeName(timetable.collegeName).toUpperCase();
  const deptName = formatDepartmentName(timetable.departmentName).toUpperCase();
  const semStr = timetable.semester > 0 ? `${timetable.semester}TH SEMESTER` : 'SEMESTER';
  const secStr = `SECTION ${timetable.section || 'A'}`.toUpperCase();
  const batchTag = batchFilter !== 'ALL' ? ` - BATCH ${batchFilter.toUpperCase()}` : '';
  const ay = timetable.academicYear || '2026-27';

  const sheet1Data: any[][] = [
    [colName],
    [deptName],
    [`CLASS TIMETABLE - ${semStr} ${secStr}${batchTag} (${ay})`],
    [`Class Teacher: ${timetable.classTeacherName || 'Assigned Class Teacher'} • Academic Year: ${ay} • W.E.F.: ${timetable.effectiveStartDate || '01-08-2026'}`],
    [],
    ...buildGridRows(timetable.slots || [], batchFilter),
    [],
    ['TIMETABLE COORDINATOR', '', '', '', 'HEAD OF DEPARTMENT (HOD)', '', '', '', 'PRINCIPAL'],
    [timetable.coordinatorName || 'Dr. Sivarajan', '', '', '', timetable.hodName || 'Dr. Vilasini M', '', '', '', timetable.principalName || 'Dr. Pushpa Mohan'],
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  ws1['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 10 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 10 } },
  ];
  ws1['!cols'] = [{ wch: 15 }, ...Array(10).fill({ wch: 22 })];

  const ws2 = XLSX.utils.aoa_to_sheet(
    buildDetailRows(timetable.slots || [], batchFilter, timetable.semester, timetable.section)
  );
  ws2['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 8 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 28 },
    { wch: 10 },
    { wch: 24 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
  ];

  XLSX.utils.book_append_sheet(wb, ws1, 'Timetable Grid');
  XLSX.utils.book_append_sheet(wb, ws2, 'Session Details');

  const semTag = timetable.semester > 0 ? `Sem${timetable.semester}` : 'Sem';
  const secTag = `Sec${timetable.section || 'A'}`;
  const bFileTag = batchFilter !== 'ALL' ? `_${batchFilter}` : '';
  XLSX.writeFile(wb, `Official_Timetable_${semTag}_${secTag}${bFileTag}.xlsx`);
}

export function exportTeacherScheduleXlsx(
  teacherName: string,
  facultyId: string,
  designation: string,
  collegeName: string,
  deptName: string,
  slots: TimetableSlot[]
): void {
  const colName = formatCollegeName(collegeName).toUpperCase();
  const dName = formatDepartmentName(deptName).toUpperCase();

  const sheet1Data: any[][] = [
    [colName],
    [`DEPARTMENT OF ${dName}`],
    [`FACULTY ACADEMIC SCHEDULE - ${teacherName.toUpperCase()} (${designation})`],
    [`Faculty ID: ${facultyId || 'N/A'} • Academic Year: 2026-27`],
    [],
    ...buildGridRows(slots, 'ALL'),
    [],
    ['FACULTY MEMBER', '', 'TIMETABLE COORDINATOR', '', '', 'HEAD OF DEPARTMENT (HOD)', '', '', 'PRINCIPAL'],
    [teacherName, '', 'Dr. Sivarajan', '', '', 'Dr. Vilasini M', '', '', 'Dr. Pushpa Mohan'],
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  ws1['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 10 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 10 } },
  ];
  ws1['!cols'] = [{ wch: 15 }, ...Array(10).fill({ wch: 22 })];

  const ws2 = XLSX.utils.aoa_to_sheet(buildDetailRows(slots, 'ALL'));
  ws2['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 8 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 28 },
    { wch: 10 },
    { wch: 24 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
  ];

  XLSX.utils.book_append_sheet(wb, ws1, 'Faculty Schedule Grid');
  XLSX.utils.book_append_sheet(wb, ws2, 'Assigned Sessions');

  const cleanName = teacherName.replace(/[^a-zA-Z0-9]+/g, '_');
  XLSX.writeFile(wb, `Faculty_Schedule_${cleanName}.xlsx`);
}
