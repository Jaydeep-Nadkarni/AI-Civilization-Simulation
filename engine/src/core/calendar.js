// Day 1 is 1 January of a non-leap year. Day 0 is the founding.
const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const YEAR_DAYS = 365;
/** Longest run, and the default: ten years of 365 days. */
export const MAX_DAYS = 10 * YEAR_DAYS;
export const yearOf = (day) => Math.floor((Math.max(1, day) - 1) / YEAR_DAYS) + 1;
export const isYearEnd = (day) => day > 0 && day % YEAR_DAYS === 0;

export function dateOf(day) {
  let d = ((Math.max(1, day) - 1) % YEAR_DAYS) + 1;
  let m = 0;
  while (d > LENGTHS[m]) { d -= LENGTHS[m]; m += 1; }
  return { month: m + 1, monthName: MONTHS[m], dayOfMonth: d, label: `${d} ${MONTHS[m].slice(0, 3)}` };
}
export const isMonthEnd = (day) => { const { month, dayOfMonth } = dateOf(day); return dayOfMonth === LENGTHS[month - 1]; };
export const isQuarterEnd = (day) => isMonthEnd(day) && dateOf(day).month % 3 === 0;
export const isWeekEnd = (day) => day % 7 === 0;
export function nextMonthStart(day) {
  let d = day + 1;
  while (dateOf(d).dayOfMonth !== 1) d += 1;
  return d;
}
export const nextYearStart = (day) => yearOf(day) * YEAR_DAYS + 1;
