// Written out here: the browser's own texts for dates and numbers take 15 to 20 ms to get going, on every visit
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Thursday" */
export const weekday = (date: Date) => WEEKDAYS[date.getDay()];
/** "Jun 4" */
export const dayText = (date: Date) => `${MONTHS[date.getMonth()].slice(0, 3)} ${date.getDate()}`;
/** "Thursday, June 4" */
export const fullDay = (date: Date) => `${weekday(date)}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
/** "1,234" */
export const numberText = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** "Jun 4", or "Jun 4, 2025" when it's another year. */
export function shortDate(value: Date | string | number | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.getFullYear() === new Date().getFullYear() ? dayText(date) : `${dayText(date)}, ${date.getFullYear()}`;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then the date. */
export function timeAgo(value: Date | string | number | null | undefined) {
  if (!value) return '';
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '';
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return shortDate(time);
}

/** "today", "tomorrow", "3 days late", "Jun 4": how a due date reads in a list. */
export function dueText(value: Date | string | null | undefined): {late: boolean; text: string} {
  if (!value) return {late: false, text: ''};
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(new Date(value)) - day(new Date())) / 86_400_000);
  if (Number.isNaN(days)) return {late: false, text: ''};
  if (days < 0) return {late: true, text: days === -1 ? '1 day late' : `${-days} days late`};
  if (days === 0) return {late: false, text: 'today'};
  if (days === 1) return {late: false, text: 'tomorrow'};
  if (days < 7) return {late: false, text: weekday(new Date(value))};
  return {late: false, text: shortDate(value)};
}
