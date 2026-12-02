import jsPDF from 'jspdf';
import { Timetable, TimetableSlot } from '../types/models';
import { deducePeriodNumber, WORKING_DAYS } from './timeUtils';
import { formatCollegeName, formatDepartmentName, formatVerifiedAddress } from './collegeIdentity';

function loadImageAsDataUrl(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function normalizeGridMap(slots: TimetableSlot[], batchFilter = 'ALL') {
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
    const period = s.periodIndex && s.periodIndex > 0 ? s.periodIndex : deducePeriodNumber(s.startTime);
    if (period >= 1 && period <= 8) {
      const pMap = dayMap.get(matchedDay)!;
      const list = pMap.get(period) || [];
      list.push(s);
      pMap.set(period, list);
    }
  }
  return dayMap;
}

const COLUMNS = [
  { label: 'DAY', sub: '', isBreak: false, w: 22 },
  { label: 'P1', sub: '08:20-09:00', period: 1, isBreak: false, w: 26 },
  { label: 'TEA', sub: '09:00-09:20', isBreak: true, breakText: 'TEA\nBREAK', w: 11 },
  { label: 'P2', sub: '09:20-10:10', period: 2, isBreak: false, w: 26 },
  { label: 'P3', sub: '10:10-11:00', period: 3, isBreak: false, w: 26 },
  { label: 'P4', sub: '11:00-11:55', period: 4, isBreak: false, w: 26 },
  { label: 'P5', sub: '11:55-12:50', period: 5, isBreak: false, w: 26 },
  { label: 'LUNCH', sub: '12:50-01:40', isBreak: true, breakText: 'LUNCH\nBREAK', w: 12 },
  { label: 'P6', sub: '01:40-02:30', period: 6, isBreak: false, w: 26 },
  { label: 'P7', sub: '02:30-03:20', period: 7, isBreak: false, w: 26 },
  { label: 'P8', sub: '03:20-04:10', period: 8, isBreak: false, w: 26 },
];

export async function exportTimetablePdf(timetable: Timetable, batchFilter = 'ALL'): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const left = 12;
  const usableW = pageW - left * 2; // 273mm

  const colName = formatCollegeName(timetable.collegeName).toUpperCase();
  const colAddr = formatVerifiedAddress(timetable.collegeAddress, colName);
  const deptName = `DEPARTMENT OF ${formatDepartmentName(timetable.departmentName).toUpperCase()} • OFFICIAL CLASS TIMETABLE`;

  // Header Banner
  doc.setFillColor(13, 71, 161);
  doc.rect(left, 10, usableW, 18, 'F');

  const logoData = await loadImageAsDataUrl('/assets/ic_hkbk_logo.png');
  if (logoData) {
    doc.setFillColor(255, 255, 255);
    doc.circle(left + 9, 19, 6.5, 'F');
    doc.addImage(logoData, 'PNG', left + 3.5, 13.5, 11, 11);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(colName, pageW / 2, 17, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`${colAddr} • Affiliated to VTU • Approved by AICTE`, pageW / 2, 23, { align: 'center' });

  // Dept strip
  doc.setFillColor(227, 242, 253);
  doc.rect(left, 28, usableW, 6.5, 'F');
  doc.setTextColor(13, 71, 161);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(deptName, pageW / 2, 32.5, { align: 'center' });

  // Metadata row
  const semStr = timetable.semester > 0 ? `${timetable.semester}TH SEMESTER` : 'SEMESTER';
  const secStr = `SECTION ${timetable.section || 'A'}`.toUpperCase();
  const batchTag = batchFilter !== 'ALL' ? ` - BATCH ${batchFilter.toUpperCase()}` : '';
  const wef = timetable.effectiveStartDate || '01-08-2026';
  const ay = timetable.academicYear || '2026-27';
  const ct = timetable.classTeacherName || 'Assigned Class Teacher';

  doc.setTextColor(38, 50, 56);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`W.E.F.: ${wef}  |  Academic Year: ${ay}`, left, 40.5);
  doc.setTextColor(13, 71, 161);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`TIME TABLE — ${semStr} (${secStr}${batchTag})`, pageW / 2, 40.5, { align: 'center' });
  doc.setTextColor(38, 50, 56);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Class Teacher: ${ct}`, pageW - left, 40.5, { align: 'right' });

  // Scale columns to fit usableW (273mm)
  const rawSum = COLUMNS.reduce((a, c) => a + c.w, 0);
  const scale = usableW / rawSum;
  const colWidths = COLUMNS.map((c) => c.w * scale);

  // Table header
  let curY = 43;
  const headerH = 11;
  let curX = left;
  COLUMNS.forEach((col, idx) => {
    const cw = colWidths[idx];
    doc.setFillColor(col.isBreak ? 21 : 13, col.isBreak ? 101 : 71, col.isBreak ? 192 : 161);
    doc.rect(curX, curY, cw, headerH, 'F');
    doc.setDrawColor(144, 202, 249);
    doc.rect(curX, curY, cw, headerH, 'S');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(col.label, curX + cw / 2, curY + (col.sub ? 4.5 : 6.8), { align: 'center' });
    if (col.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.text(col.sub, curX + cw / 2, curY + 8.5, { align: 'center' });
    }
    curX += cw;
  });

  // Table rows
  curY += headerH;
  const rowH = 19.5;
  const grid = normalizeGridMap(timetable.slots || [], batchFilter);

  WORKING_DAYS.forEach((day, dIdx) => {
    const isSat = day === 'Saturday';
    curX = left;
    const pMap = grid.get(day)!;

    COLUMNS.forEach((col, cIdx) => {
      const cw = colWidths[cIdx];

      if (cIdx === 0) {
        doc.setFillColor(244, 248, 252);
        doc.rect(curX, curY, cw, rowH, 'FD');
        doc.setTextColor(13, 71, 161);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(day.toUpperCase(), curX + cw / 2, curY + rowH / 2 - 1, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        doc.setTextColor(isSat ? 230 : 100, isSat ? 81 : 116, isSat ? 0 : 139);
        doc.text(isSat ? '2nd / 4th Sat' : 'Working Day', curX + cw / 2, curY + rowH / 2 + 3.5, { align: 'center' });
      } else if (col.isBreak) {
        if (dIdx === 0) {
          doc.setFillColor(255, 248, 225);
          doc.rect(curX, curY, cw, rowH * WORKING_DAYS.length, 'FD');
          doc.setTextColor(230, 81, 0);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          const lines = (col.breakText || '').split('\n');
          const midY = curY + (rowH * WORKING_DAYS.length) / 2;
          lines.forEach((ln, li) => {
            doc.text(ln, curX + cw / 2, midY - 2 + li * 4, { align: 'center' });
          });
        }
      } else {
        const pNum = col.period!;
        if (isSat && pNum >= 6) {
          if (pNum === 6) {
            const spanW = colWidths[8] + colWidths[9] + colWidths[10];
            doc.setFillColor(232, 245, 233);
            doc.rect(curX, curY, spanW, rowH, 'FD');
            doc.setTextColor(27, 94, 32);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.text('SATURDAY INSTITUTIONAL SCHEDULE', curX + spanW / 2, curY + rowH / 2 - 1.5, { align: 'center' });
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6);
            doc.text('2nd Sat: Mon Order  •  4th Sat: Tue Order  •  1st & 3rd: Holiday', curX + spanW / 2, curY + rowH / 2 + 3, { align: 'center' });
          }
        } else {
          const cellSlots = pMap.get(pNum) || [];
          const hasLab = cellSlots.some((s) => s.isLab || s.lab || s.classType?.toLowerCase() === 'lab');
          doc.setFillColor(hasLab ? 236 : 255, hasLab ? 253 : 255, hasLab ? 245 : 255);
          doc.rect(curX, curY, cw, rowH, 'FD');

          if (cellSlots.length === 0) {
            doc.setTextColor(180, 180, 180);
            doc.setFontSize(8);
            doc.text('—', curX + cw / 2, curY + rowH / 2 + 1, { align: 'center' });
          } else if (cellSlots.length === 1) {
            const s = cellSlots[0];
            const isLabSlot = !!(s.isLab || s.lab || s.classType?.toLowerCase() === 'lab');
            const subText = s.subjectName || s.subjectCode || 'Class';
            doc.setTextColor(isLabSlot ? 6 : 13, isLabSlot ? 95 : 71, isLabSlot ? 70 : 161);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.5);
            const wrapped = doc.splitTextToSize(subText, cw - 3).slice(0, 2);
            doc.text(wrapped, curX + cw / 2, curY + 5, { align: 'center' });

            doc.setTextColor(60, 70, 80);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(5.5);
            doc.text((s.teacherName || s.facultyName || 'Faculty').slice(0, 22), curX + cw / 2, curY + 12.5, { align: 'center' });

            const bTag = s.batch && s.batch.toUpperCase() !== 'ALL' ? ` • ${s.batch}` : '';
            const roomStr = s.roomName || s.roomNumber || '101';
            doc.setTextColor(isLabSlot ? 4 : 30, isLabSlot ? 120 : 64, isLabSlot ? 87 : 175);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(5.2);
            doc.text(isLabSlot ? `[LAB ${roomStr}${bTag}]` : `[ROOM ${roomStr}]`, curX + cw / 2, curY + 16.8, { align: 'center' });
          } else {
            // Parallel B1 / B2 slots rendered split top/bottom
            cellSlots.slice(0, 2).forEach((s, si) => {
              const offsetY = curY + si * (rowH / 2);
              if (si === 1) {
                doc.setDrawColor(167, 243, 208);
                doc.line(curX + 1, offsetY, curX + cw - 1, offsetY);
              }
              const bPrefix = s.batch && s.batch.toUpperCase() !== 'ALL' ? `[${s.batch}] ` : '';
              doc.setTextColor(6, 95, 70);
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(5.5);
              doc.text(`${bPrefix}${s.subjectName}`.slice(0, 24), curX + cw / 2, offsetY + 4, { align: 'center' });
              doc.setTextColor(55, 65, 81);
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(4.8);
              doc.text(`${(s.teacherName || 'Faculty').slice(0, 14)} • ${s.roomName || s.roomNumber || ''}`, curX + cw / 2, offsetY + 7.6, { align: 'center' });
            });
          }
        }
      }
      doc.setDrawColor(203, 213, 225);
      doc.rect(curX, curY, cw, rowH, 'S');
      curX += cw;
    });
    curY += rowH;
  });

  // Signatures footer
  const sigY = 186;
  doc.setDrawColor(100, 116, 139);
  const sigs = [
    { title: 'TIMETABLE COORDINATOR', name: timetable.coordinatorName || 'Dr. Sivarajan', x: left + 35 },
    { title: 'HEAD OF DEPARTMENT (HOD)', name: timetable.hodName || 'Dr. Vilasini M', x: pageW / 2 },
    { title: 'PRINCIPAL', name: timetable.principalName || 'Dr. Pushpa Mohan', x: pageW - left - 35 },
  ];
  sigs.forEach((sig) => {
    doc.line(sig.x - 28, sigY - 5, sig.x + 28, sigY - 5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(sig.title, sig.x, sigY, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(sig.name, sig.x, sigY + 4, { align: 'center' });
  });

  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('CampusSchedulerAI Institutional Timetable System • Certified VTU & AICTE Compliance Standards • Bengaluru', pageW / 2, 202, { align: 'center' });

  const semTag = timetable.semester > 0 ? `Sem${timetable.semester}` : 'Sem';
  const secTag = `Sec${timetable.section || 'A'}`;
  const bFileTag = batchFilter !== 'ALL' ? `_${batchFilter}` : '';
  doc.save(`Official_Timetable_${semTag}_${secTag}${bFileTag}.pdf`);
}

export async function exportTeacherSchedulePdf(
  teacherName: string,
  facultyId: string,
  designation: string,
  collegeName: string,
  deptName: string,
  slots: TimetableSlot[]
): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const left = 12;
  const usableW = pageW - left * 2;

  const colName = formatCollegeName(collegeName).toUpperCase();
  const dName = `DEPARTMENT OF ${formatDepartmentName(deptName).toUpperCase()} • FACULTY ACADEMIC TIMETABLE`;

  doc.setFillColor(13, 71, 161);
  doc.rect(left, 10, usableW, 18, 'F');
  const logoData = await loadImageAsDataUrl('/assets/ic_hkbk_logo.png');
  if (logoData) {
    doc.setFillColor(255, 255, 255);
    doc.circle(left + 9, 19, 6.5, 'F');
    doc.addImage(logoData, 'PNG', left + 3.5, 13.5, 11, 11);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(colName, pageW / 2, 17, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Nagawara, Bengaluru, Karnataka 560045 • Affiliated to VTU • Approved by AICTE', pageW / 2, 23, { align: 'center' });

  doc.setFillColor(227, 242, 253);
  doc.rect(left, 28, usableW, 6.5, 'F');
  doc.setTextColor(13, 71, 161);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(dName, pageW / 2, 32.5, { align: 'center' });

  doc.setTextColor(38, 50, 56);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Faculty ID: ${facultyId || 'N/A'}`, left, 40.5);
  doc.setTextColor(13, 71, 161);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`FACULTY SCHEDULE — ${teacherName.toUpperCase()} (${designation.toUpperCase()})`, pageW / 2, 40.5, { align: 'center' });
  doc.setTextColor(38, 50, 56);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Academic Year: 2026-27`, pageW - left, 40.5, { align: 'right' });

  const rawSum = COLUMNS.reduce((a, c) => a + c.w, 0);
  const scale = usableW / rawSum;
  const colWidths = COLUMNS.map((c) => c.w * scale);

  let curY = 43;
  const headerH = 11;
  let curX = left;
  COLUMNS.forEach((col, idx) => {
    const cw = colWidths[idx];
    doc.setFillColor(col.isBreak ? 21 : 13, col.isBreak ? 101 : 71, col.isBreak ? 192 : 161);
    doc.rect(curX, curY, cw, headerH, 'F');
    doc.setDrawColor(144, 202, 249);
    doc.rect(curX, curY, cw, headerH, 'S');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(col.label, curX + cw / 2, curY + (col.sub ? 4.5 : 6.8), { align: 'center' });
    if (col.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.text(col.sub, curX + cw / 2, curY + 8.5, { align: 'center' });
    }
    curX += cw;
  });

  curY += headerH;
  const rowH = 19.5;
  const grid = normalizeGridMap(slots, 'ALL');

  WORKING_DAYS.forEach((day, dIdx) => {
    curX = left;
    const pMap = grid.get(day)!;
    COLUMNS.forEach((col, cIdx) => {
      const cw = colWidths[cIdx];
      if (cIdx === 0) {
        doc.setFillColor(244, 248, 252);
        doc.rect(curX, curY, cw, rowH, 'FD');
        doc.setTextColor(13, 71, 161);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(day.toUpperCase(), curX + cw / 2, curY + rowH / 2 + 1, { align: 'center' });
      } else if (col.isBreak) {
        if (dIdx === 0) {
          doc.setFillColor(255, 248, 225);
          doc.rect(curX, curY, cw, rowH * WORKING_DAYS.length, 'FD');
          doc.setTextColor(230, 81, 0);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          const midY = curY + (rowH * WORKING_DAYS.length) / 2;
          (col.breakText || '').split('\n').forEach((ln, li) => {
            doc.text(ln, curX + cw / 2, midY - 2 + li * 4, { align: 'center' });
          });
        }
      } else {
        const list = pMap.get(col.period!) || [];
        const hasLab = list.some((s) => s.isLab || s.lab || s.classType?.toLowerCase() === 'lab');
        doc.setFillColor(hasLab ? 236 : 255, hasLab ? 253 : 255, hasLab ? 245 : 255);
        doc.rect(curX, curY, cw, rowH, 'FD');
        if (list.length === 0) {
          doc.setTextColor(180, 180, 180);
          doc.setFontSize(8);
          doc.text('—', curX + cw / 2, curY + rowH / 2 + 1, { align: 'center' });
        } else {
          const s = list[0];
          const bTag = s.batch && s.batch !== 'ALL' ? ` [${s.batch}]` : '';
          doc.setTextColor(hasLab ? 6 : 13, hasLab ? 95 : 71, hasLab ? 70 : 161);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          const wrapped = doc.splitTextToSize(s.subjectName || 'Class', cw - 3).slice(0, 2);
          doc.text(wrapped, curX + cw / 2, curY + 5, { align: 'center' });
          doc.setTextColor(60, 70, 80);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.5);
          doc.text(`${s.sectionName || s.sectionId || 'Cohort'}${bTag}`, curX + cw / 2, curY + 12.5, { align: 'center' });
          doc.setFont('helvetica', 'bold');
          doc.text(`[${hasLab ? 'LAB' : 'ROOM'} ${s.roomName || s.roomNumber || '101'}]`, curX + cw / 2, curY + 16.8, { align: 'center' });
        }
      }
      doc.setDrawColor(203, 213, 225);
      doc.rect(curX, curY, cw, rowH, 'S');
      curX += cw;
    });
    curY += rowH;
  });

  // 4 Official Signatures for Faculty Schedule
  const sigY = 186;
  doc.setDrawColor(100, 116, 139);
  const sigs = [
    { title: 'FACULTY MEMBER', name: teacherName, x: left + 28 },
    { title: 'TIMETABLE COORDINATOR', name: 'Dr. Sivarajan', x: left + 95 },
    { title: 'HEAD OF DEPARTMENT', name: 'Dr. Vilasini M', x: pageW - left - 95 },
    { title: 'PRINCIPAL', name: 'Dr. Pushpa Mohan', x: pageW - left - 28 },
  ];
  sigs.forEach((sig) => {
    doc.line(sig.x - 24, sigY - 5, sig.x + 24, sigY - 5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text(sig.title, sig.x, sigY, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(sig.name, sig.x, sigY + 4, { align: 'center' });
  });

  const cleanName = teacherName.replace(/[^a-zA-Z0-9]+/g, '_');
  doc.save(`Faculty_Schedule_${cleanName}.pdf`);
}

export function exportAuditReportPdf(summaryLines: string[], collegeName: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(13, 71, 161);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(formatCollegeName(collegeName).toUpperCase(), 105, 12, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('CampusSchedulerAI • Official Institutional Academic Audit Report', 105, 19, { align: 'center' });

  doc.setTextColor(30, 41, 59);
  doc.setFont('courier', 'normal');
  doc.setFontSize(9.5);
  let y = 38;
  for (const line of summaryLines) {
    const split = doc.splitTextToSize(line, 180);
    doc.text(split, 15, y);
    y += split.length * 5.2;
    if (y > 275) {
      doc.addPage();
      y = 20;
    }
  }
  doc.save(`Institutional_Audit_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
