import * as XLSX from 'xlsx';
import { Classroom, Faculty, Student } from '../types/models';
import { extractSemesterNumber, getWorkloadForDesignation, normalizeSection } from './timeUtils';

function normHeader(h: any): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const c of candidates) {
    const idx = headers.indexOf(c);
    if (idx !== -1) return idx;
  }
  for (let i = 0; i < headers.length; i++) {
    for (const c of candidates) {
      if (headers[i].includes(c)) return i;
    }
  }
  return -1;
}

export async function parseWorkbookRows(file: File, preferredSheet?: string): Promise<string[][]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  let sheetName = wb.SheetNames[0];
  if (preferredSheet) {
    const match = wb.SheetNames.find((s) => s.toLowerCase().includes(preferredSheet.toLowerCase()));
    if (match) sheetName = match;
  }
  const sheet = wb.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
  return aoa.map((row) => row.map((cell) => String(cell ?? '').trim()));
}

export async function parseFacultyImportFile(
  file: File,
  collegeId: string,
  defaultDeptId: string
): Promise<{ records: Faculty[]; skipped: number }> {
  const rows = await parseWorkbookRows(file, 'Faculty Master');
  if (rows.length < 2) return { records: [], skipped: 0 };

  const headers = rows[0].map(normHeader);
  const idxId = findColumnIndex(headers, ['facultyid', 'empid', 'id']);
  const idxName = findColumnIndex(headers, ['facultyname', 'name', 'teachername']);
  const idxShort = findColumnIndex(headers, ['facultyshortname', 'shortname', 'initials']);
  const idxDesig = findColumnIndex(headers, ['designation', 'role', 'position']);
  const idxDept = findColumnIndex(headers, ['department', 'departmentid', 'dept']);
  const idxEmail = findColumnIndex(headers, ['email', 'emailid', 'mail']);
  const idxPhone = findColumnIndex(headers, ['phone', 'phonenumber', 'mobile', 'contact']);
  const idxQual = findColumnIndex(headers, ['qualification', 'degree']);
  const idxExp = findColumnIndex(headers, ['experience', 'exp']);
  const idxSpec = findColumnIndex(headers, ['specialization', 'domain']);
  const idxExpertise = findColumnIndex(headers, ['expertise', 'subjects']);
  const idxLoad = findColumnIndex(headers, ['workloadhours', 'workload', 'maxhours']);

  const records: Faculty[] = [];
  let skipped = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c)) continue;
    const name = idxName >= 0 ? r[idxName] : '';
    const email = idxEmail >= 0 ? r[idxEmail].toLowerCase() : '';
    if (!name || !email || !email.includes('@')) {
      skipped++;
      continue;
    }
    const desig = (idxDesig >= 0 && r[idxDesig]) || 'Assistant Professor';
    const rawId = idxId >= 0 && r[idxId] ? r[idxId].replace(/[^a-zA-Z0-9_-]/g, '') : `FAC_${Date.now()}_${i}`;
    const maxLoad =
      idxLoad >= 0 && parseInt(r[idxLoad], 10) > 0
        ? parseInt(r[idxLoad], 10)
        : getWorkloadForDesignation(desig);

    records.push({
      id: rawId,
      collegeId,
      departmentId: (idxDept >= 0 && r[idxDept]) || defaultDeptId,
      name,
      email,
      phone: idxPhone >= 0 ? r[idxPhone] : '',
      designation: desig,
      shortName: idxShort >= 0 ? r[idxShort] : '',
      qualification: idxQual >= 0 ? r[idxQual] : '',
      experience: idxExp >= 0 ? r[idxExp] : '',
      specialization: idxSpec >= 0 ? r[idxSpec] : '',
      expertise: idxExpertise >= 0 ? r[idxExpertise] : '',
      workloadHours: 0,
      maxWorkloadHours: maxLoad,
      maxLoadPerWeek: maxLoad,
      qualifiedSubjectIds: [],
      status: 'ACTIVE',
    });
  }

  return { records, skipped };
}

export async function parseStudentImportFile(
  file: File,
  collegeId: string,
  defaultDeptId: string
): Promise<{ records: Student[]; skipped: number }> {
  const rows = await parseWorkbookRows(file);
  if (rows.length < 2) return { records: [], skipped: 0 };

  const headers = rows[0].map(normHeader);
  const idxUsn = findColumnIndex(headers, ['usn', 'rollnumber', 'rollno', 'regno']);
  const idxName = findColumnIndex(headers, ['name', 'studentname', 'fullname']);
  const idxDept = findColumnIndex(headers, ['department', 'departmentid', 'branch']);
  const idxPhone = findColumnIndex(headers, ['phonenumber', 'phone', 'mobile']);
  const idxEmail = findColumnIndex(headers, ['emailid', 'email', 'mail']);
  const idxSem = findColumnIndex(headers, ['semester', 'sem']);
  const idxSec = findColumnIndex(headers, ['section', 'sec']);

  const records: Student[] = [];
  let skipped = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c)) continue;
    const usn = idxUsn >= 0 ? r[idxUsn].toUpperCase() : '';
    const name = idxName >= 0 ? r[idxName] : '';
    const email = idxEmail >= 0 ? r[idxEmail].toLowerCase() : '';
    if (!name || !usn) {
      skipped++;
      continue;
    }
    const semNum = extractSemesterNumber(idxSem >= 0 ? r[idxSem] : 7) || 7;
    const secStr = normalizeSection(idxSec >= 0 ? r[idxSec] : 'A') || 'A';
    const docId = `STU_${collegeId}_${usn.replace(/[^a-zA-Z0-9]/g, '')}`;

    records.push({
      id: docId,
      studentId: docId,
      collegeId,
      departmentId: (idxDept >= 0 && r[idxDept]) || defaultDeptId,
      usn,
      rollNumber: usn,
      name,
      email,
      phone: idxPhone >= 0 ? r[idxPhone] : '',
      semester: semNum,
      section: secStr,
      sectionName: secStr,
    });
  }

  return { records, skipped };
}

export async function parseClassroomImportFile(
  file: File,
  collegeId: string
): Promise<{ records: Classroom[]; skipped: number }> {
  const rows = await parseWorkbookRows(file);
  if (rows.length < 2) return { records: [], skipped: 0 };

  const headers = rows[0].map(normHeader);
  const idxRoom = findColumnIndex(headers, ['roomnumber', 'roomno', 'room', 'name']);
  const idxBlock = findColumnIndex(headers, ['buildingblock', 'building', 'block']);
  const idxCap = findColumnIndex(headers, ['capacity', 'seats']);
  const idxType = findColumnIndex(headers, ['type', 'islab', 'haslabequipment', 'lab']);
  const idxProj = findColumnIndex(headers, ['hasprojector', 'projector']);

  const records: Classroom[] = [];
  let skipped = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c)) continue;
    const roomNumber = idxRoom >= 0 ? r[idxRoom] : '';
    if (!roomNumber) {
      skipped++;
      continue;
    }
    const typeVal = idxType >= 0 ? r[idxType].toLowerCase() : '';
    const isLab = typeVal.includes('lab') || typeVal === 'true' || typeVal === 'yes';
    const hasProj = idxProj >= 0 ? ['true', 'yes', '1'].includes(r[idxProj].toLowerCase()) : true;
    const capacity = idxCap >= 0 && parseInt(r[idxCap], 10) > 0 ? parseInt(r[idxCap], 10) : isLab ? 30 : 60;

    records.push({
      id: `CR_${collegeId}_${roomNumber.replace(/[^a-zA-Z0-9]/g, '')}`,
      collegeId,
      roomNumber,
      buildingBlock: (idxBlock >= 0 && r[idxBlock]) || (isLab ? 'Lab Block' : 'Main Block'),
      capacity,
      available: true,
      hasProjector: hasProj,
      hasLabEquipment: isLab,
      lab: isLab,
    });
  }

  return { records, skipped };
}
