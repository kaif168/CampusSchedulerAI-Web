import { doc, getDoc, getDocs, query, where, collection } from 'firebase/firestore';
import { db, COLLECTIONS } from '../config/firebase';
import { College } from '../types/models';

const ACRONYMS = new Set([
  'hkbk', 'nhce', 'reva', 'vtu', 'aicte', 'cse', 'ise', 'ece', 'me', 'cv', 'iit', 'iiit', 'nit', 'ugc', 'nba', 'naac'
]);

const LOWERCASE_WORDS = new Set(['of', 'and', 'in', 'for', 'to', 'at', '&']);

export function formatCollegeName(raw?: string): string {
  if (!raw || !raw.trim() || raw.startsWith('COLLEGE_')) {
    return 'HKBK College of Engineering';
  }
  const words = raw.trim().split(/\s+/);
  return words
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      if (i > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

export function formatDepartmentName(raw?: string): string {
  if (!raw || !raw.trim() || raw.startsWith('DEP_') || raw.startsWith('DEPT_')) {
    return 'Computer Science & Engineering';
  }
  return raw.trim();
}

export function formatVerifiedAddress(rawAddress?: string, collegeName?: string): string {
  const cLower = (collegeName || '').toLowerCase();
  const aLower = (rawAddress || '').toLowerCase();
  if (cLower.includes('hkbk') || aLower.includes('nagawara')) {
    return 'Nagawara, Bengaluru, Karnataka 560045';
  }
  if (cLower.includes('nhce') || aLower.includes('marathalli') || aLower.includes('marathahalli')) {
    return 'Marathahalli, Bengaluru, Karnataka 560103';
  }
  if (cLower.includes('reva') || aLower.includes('bagluru') || aLower.includes('bagalur')) {
    return 'Bagalur, Bengaluru, Karnataka 562149';
  }
  if (rawAddress && rawAddress.trim()) {
    const trimmed = rawAddress.trim();
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return 'Nagawara, Bengaluru, Karnataka 560045';
}

export function getCollegeLogoUrl(collegeId?: string, collegeName?: string): string {
  const cId = (collegeId || '').toLowerCase();
  const cName = (collegeName || '').toLowerCase();
  if (cId.includes('hkbk') || cName.includes('hkbk') || cId === 'college_1789406176044') {
    return '/assets/ic_hkbk_logo.png';
  }
  return '/assets/campusscheduler_logo.png';
}

const collegeCache = new Map<string, College>();

export async function resolveCollege(collegeId?: string, skipCache = false): Promise<College> {
  const targetId = collegeId && collegeId.trim() ? collegeId.trim() : 'COLLEGE_1789406176044';
  if (!skipCache && collegeCache.has(targetId)) {
    return collegeCache.get(targetId)!;
  }

  try {
    const docSnap = await getDoc(doc(db, COLLECTIONS.COLLEGES, targetId));
    if (docSnap.exists()) {
      const data = docSnap.data() as College;
      const col: College = {
        ...data,
        id: data.id || docSnap.id,
        name: formatCollegeName(data.name),
        address: formatVerifiedAddress(data.address, data.name),
      };
      collegeCache.set(targetId, col);
      return col;
    }

    const q = query(collection(db, COLLECTIONS.COLLEGES), where('code', '==', targetId.toLowerCase()));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const first = snap.docs[0];
      const data = first.data() as College;
      const col: College = {
        ...data,
        id: first.id,
        name: formatCollegeName(data.name),
        address: formatVerifiedAddress(data.address, data.name),
      };
      collegeCache.set(targetId, col);
      return col;
    }
  } catch {
    // Fallback below
  }

  const fallback: College = {
    id: targetId,
    name: 'HKBK College of Engineering',
    code: 'HKBKCE',
    address: 'Nagawara, Bengaluru, Karnataka 560045',
    contactEmail: 'admin@hkbk.edu.in',
    contactPhone: '080-12345678',
    active: true,
  };
  collegeCache.set(targetId, fallback);
  return fallback;
}
