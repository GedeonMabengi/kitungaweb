// src/lib/date.ts
import { dateLocale } from '../i18n';

/** Vrai pour une date réelle au format YYYY-MM-DD (refuse 2025-02-30). */
export function isIsoDate(value: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const d = new Date(year, month - 1, day);
    return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/** Date lisible dans la langue active. Accepte "YYYY-MM-DD" et "YYYY-MM-DD HH:MM:SS". */
export function formatDate(value?: string | null, withTime = false): string {
    if (!value) return '-';
    const d = new Date(value.length === 10 ? `${value}T00:00:00` : value.replace(' ', 'T'));
    if (isNaN(d.getTime())) return value;
    return d.toLocaleString(dateLocale(), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
}
