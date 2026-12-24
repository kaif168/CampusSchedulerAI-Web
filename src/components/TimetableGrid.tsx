import React from 'react';
import { TimetableSlot } from '../types/models';
import { deducePeriodNumber, WORKING_DAYS } from '../utils/timeUtils';

const PERIODS = [
  { num: 1, label: 'P1', time: '08:20 - 09:00' },
  { num: 2, label: 'P2', time: '09:20 - 10:10' },
  { num: 3, label: 'P3', time: '10:10 - 11:00' },
  { num: 4, label: 'P4', time: '11:00 - 11:55' },
  { num: 5, label: 'P5', time: '11:55 - 12:50' },
  { num: 6, label: 'P6', time: '01:40 - 02:30' },
  { num: 7, label: 'P7', time: '02:30 - 03:20' },
  { num: 8, label: 'P8', time: '03:20 - 04:10' },
];

export function TimetableGrid({
  slots,
  batchFilter = 'ALL',
  showCohort = false,
  visibleDays = WORKING_DAYS,
}: {
  slots: TimetableSlot[];
  batchFilter?: string;
  showCohort?: boolean;
  visibleDays?: readonly string[];
}) {
  const activeDays = visibleDays && visibleDays.length > 0 ? visibleDays : WORKING_DAYS;
  const dayMap = new Map<string, Map<number, TimetableSlot[]>>();
  for (const d of activeDays) {
    dayMap.set(d, new Map<number, TimetableSlot[]>());
  }

  for (const s of slots || []) {
    if (!s) continue;
    if (batchFilter !== 'ALL') {
      const b = (s.batch || '').trim().toUpperCase();
      if (b && b !== 'ALL' && b !== batchFilter.toUpperCase()) continue;
    }
    const rawDay = (s.day || s.dayOfWeek || 'Monday').trim();
    const matchedDay = activeDays.find(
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

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full border-collapse text-xs min-w-[980px]">
        <thead>
          <tr className="bg-campus-800 text-white">
            <th className="p-2.5 text-left font-bold border-r border-blue-700 w-28">DAY</th>
            {PERIODS.slice(0, 1).map((p) => (
              <th key={p.num} className="p-2 text-center font-bold border-r border-blue-700">
                <div>{p.label}</div>
                <div className="text-[10px] font-normal text-blue-200">{p.time}</div>
              </th>
            ))}
            <th className="p-1.5 text-center font-bold bg-amber-600/90 text-white w-12 border-r border-blue-700">
              <div className="text-[10px]">TEA</div>
              <div className="text-[9px] font-normal">09:00-09:20</div>
            </th>
            {PERIODS.slice(1, 5).map((p) => (
              <th key={p.num} className="p-2 text-center font-bold border-r border-blue-700">
                <div>{p.label}</div>
                <div className="text-[10px] font-normal text-blue-200">{p.time}</div>
              </th>
            ))}
            <th className="p-1.5 text-center font-bold bg-amber-600/90 text-white w-12 border-r border-blue-700">
              <div className="text-[10px]">LUNCH</div>
              <div className="text-[9px] font-normal">12:50-01:40</div>
            </th>
            {PERIODS.slice(5).map((p) => (
              <th key={p.num} className="p-2 text-center font-bold border-r border-blue-700 last:border-r-0">
                <div>{p.label}</div>
                <div className="text-[10px] font-normal text-blue-200">{p.time}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {activeDays.map((day, dIdx) => {
            const isSat = day === 'Saturday';
            const pMap = dayMap.get(day) || new Map<number, TimetableSlot[]>();

            const slotSignature = (list: TimetableSlot[]) =>
              list
                .map(
                  (s) =>
                    `${(s.subjectName || '').trim().toLowerCase()}|${(s.batch || 'ALL').trim().toUpperCase()}|${(
                      s.teacherName ||
                      s.facultyName ||
                      ''
                    )
                      .trim()
                      .toLowerCase()}|${(s.roomNumber || s.roomName || '').trim().toLowerCase()}`
                )
                .sort()
                .join(';;');

            const isLabSlotList = (list: TimetableSlot[]) =>
              list.length > 0 &&
              list.every((s) => !!(s.isLab || s.lab || s.classType?.toLowerCase() === 'lab'));

            const shouldMergeContinuousPair = (p1: number, p2: number): boolean => {
              const l1 = pMap.get(p1) || [];
              const l2 = pMap.get(p2) || [];
              return isLabSlotList(l1) && isLabSlotList(l2) && slotSignature(l1) === slotSignature(l2);
            };

            const renderCell = (pNum: number, colSpan = 1, endPeriodOverride?: number) => {
              const cellSlots = pMap.get(pNum) || [];
              if (cellSlots.length === 0) {
                return (
                  <td key={pNum} colSpan={colSpan} className="p-2 text-center text-slate-300 border-r border-slate-200">
                    —
                  </td>
                );
              }
              const endSlotTime =
                endPeriodOverride && endPeriodOverride <= 8
                  ? (pMap.get(endPeriodOverride)?.[0]?.endTime || PERIODS[endPeriodOverride - 1]?.time.split(' - ')[1])
                  : null;
              return (
                <td
                  key={pNum}
                  colSpan={colSpan}
                  className={`p-1.5 align-top border-r border-slate-200 ${
                    cellSlots.some((s) => s.isLab || s.lab || s.classType?.toLowerCase() === 'lab')
                      ? 'bg-emerald-50/70'
                      : 'bg-white'
                  }`}
                >
                  <div className="space-y-1">
                    {colSpan === 2 && (
                      <div className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-800 text-center bg-emerald-100/80 rounded py-0.5 px-1">
                        Continuous 2-Hr Lab ({cellSlots[0].startTime} – {endSlotTime || 'Block'})
                      </div>
                    )}
                    {cellSlots.map((s, idx) => {
                      const isLab = !!(s.isLab || s.lab || s.classType?.toLowerCase() === 'lab');
                      const bTag = s.batch && s.batch.toUpperCase() !== 'ALL' ? s.batch : null;
                      return (
                        <div
                          key={idx}
                          className={`rounded p-1.5 text-center border ${
                            isLab
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              : 'bg-blue-50/60 border-blue-100 text-slate-900'
                          }`}
                        >
                          <div className="font-bold text-[11px] leading-tight">
                            {s.subjectName || s.subjectCode || 'Class'}
                          </div>
                          <div className="text-[10px] text-slate-600 mt-0.5 truncate">
                            {showCohort
                              ? `${s.sectionName || s.sectionId || 'Cohort'}`
                              : s.teacherName || s.facultyName || 'Faculty'}
                          </div>
                          <div className="flex items-center justify-center gap-1 mt-1 flex-wrap">
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                isLab ? 'bg-emerald-600 text-white' : 'bg-campus-700 text-white'
                              }`}
                            >
                              {isLab ? 'LAB' : 'ROOM'} {s.roomName || s.roomNumber || '101'}
                            </span>
                            {bTag && (
                              <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                {bTag}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </td>
              );
            };

            const renderPeriodSequence = (periods: number[]) => {
              const els: React.ReactNode[] = [];
              for (let i = 0; i < periods.length; i++) {
                const p = periods[i];
                const nextP = periods[i + 1];
                if (
                  nextP === p + 1 &&
                  ((p === 2 && nextP === 3) ||
                    (p === 4 && nextP === 5) ||
                    (p === 6 && nextP === 7) ||
                    (p === 7 && nextP === 8)) &&
                  shouldMergeContinuousPair(p, nextP)
                ) {
                  els.push(renderCell(p, 2, nextP));
                  i++;
                } else {
                  els.push(renderCell(p, 1));
                }
              }
              return els;
            };

            return (
              <tr key={day} className="border-t border-slate-200 hover:bg-slate-50/50">
                <td className="p-2.5 font-bold text-campus-800 bg-campus-50 border-r border-slate-200">
                  <div>{day.toUpperCase()}</div>
                  <div className={`text-[10px] font-normal ${isSat ? 'text-amber-700' : 'text-slate-500'}`}>
                    {isSat ? '2nd / 4th Sat' : 'Full Working Day'}
                  </div>
                </td>
                {renderCell(1)}
                {dIdx === 0 && (
                  <td
                    rowSpan={activeDays.length}
                    className="bg-amber-50 border-r border-slate-200 text-center align-middle font-bold text-amber-800 text-[10px]"
                  >
                    <div className="[writing-mode:vertical-rl] rotate-180 mx-auto tracking-widest">
                      TEA BREAK (20 MIN)
                    </div>
                  </td>
                )}
                {renderPeriodSequence([2, 3, 4, 5])}
                {dIdx === 0 && (
                  <td
                    rowSpan={activeDays.length}
                    className="bg-amber-50 border-r border-slate-200 text-center align-middle font-bold text-amber-800 text-[10px]"
                  >
                    <div className="[writing-mode:vertical-rl] rotate-180 mx-auto tracking-widest">
                      LUNCH BREAK (50 MIN)
                    </div>
                  </td>
                )}
                {isSat ? (
                  <td
                    colSpan={3}
                    className="p-2 bg-emerald-50/60 text-center text-emerald-800 border-r border-slate-200"
                  >
                    <div className="font-bold text-[11px]">SATURDAY INSTITUTIONAL SCHEDULE</div>
                    <div className="text-[10px] text-emerald-700 mt-0.5">
                      2nd Sat: Monday Order • 4th Sat: Tuesday Order • 1st & 3rd Sat: Holiday
                    </div>
                  </td>
                ) : (
                  renderPeriodSequence([6, 7, 8])
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
