const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

export function formatDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return toPersianDigits(date.toISOString().slice(0, 10));
  }
}

export function formatDateShort(date: Date): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return toPersianDigits(date.toISOString().slice(0, 10));
  }
}

export function toISODate(date: Date): string {
  return date.toISOString();
}

export function persianYear(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', { calendar: 'persian', year: 'numeric' }).format(date);
  } catch {
    return toPersianDigits(date.getFullYear());
  }
}
