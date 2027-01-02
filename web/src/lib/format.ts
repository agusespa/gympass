import { addDays, parseIso } from './dates';
import { MAX_DURATION_SECONDS, MAX_REPS, MAX_WEIGHT_KG } from './limits';

/** 82.5 → "82.5", 80 → "80". */
export function kg(n: number): string {
	return String(Math.round(n * 100) / 100);
}

/** A weight rounded to one decimal, for estimates: 101.666 → "101.7". */
export function kg1(n: number): string {
	return kg(Math.round(n * 10) / 10);
}

/** word, or its plural (word + "s") unless n is 1. */
export function plural(n: number, word: string): string {
	return n === 1 ? word : `${word}s`;
}

/** Parse a weight the iPhone keyboard may type with a decimal comma. */
export function parseWeight(s: string): number {
	const n = parseFloat(s.replace(',', '.'));
	return Number.isFinite(n) && n >= 0 ? Math.min(MAX_WEIGHT_KG, Math.round(n * 100) / 100) : 0;
}

export function parseReps(s: string): number {
	const n = parseInt(s, 10);
	return Number.isFinite(n) && n >= 0 ? Math.min(MAX_REPS, n) : 0;
}

/**
 * A routine set's rep target from its reps and max reps boxes: reps and a max plan a range
 * (8 and 12 plan 8–12). The range is a guide, so the max stays as typed even when the reps
 * reach or pass it; only clearing the max box removes it. A max alone is a fixed count.
 * A range always has reps = rep_min; rep_min = rep_max = 0 means no range.
 */
export function repTarget(reps: number, max: number): { reps: number; rep_min: number; rep_max: number } {
	if (reps > 0 && max > 0) return { reps, rep_min: reps, rep_max: max };
	return { reps: reps || max, rep_min: 0, rep_max: 0 };
}

/** A rep range, e.g. "8–12". */
export function repRange(s: { rep_min: number; rep_max: number }): string {
	return `${s.rep_min}–${s.rep_max}`;
}

/** A typed set length in seconds: "45" → 45, "1:30" → 90, "1:02:05" → 3725. 0 when unreadable. */
export function parseDuration(s: string): number {
	const parts = s.trim().replace(/[.,]/g, ':').split(':');
	if (parts.some((p) => !/^\d+$/.test(p)) || parts.length > 3) return 0;
	const n = parts.reduce((total, p) => total * 60 + parseInt(p, 10), 0);
	return Math.min(MAX_DURATION_SECONDS, n);
}

/** A set length or rest, e.g. 45 → "0:45", 90 → "1:30", 3725 → "1:02:05". */
export function durationLabel(seconds: number): string {
	return elapsed(seconds * 1000);
}

/** A set's effort: "0:45" for timed sets, "8" for reps; with the weight when there is one. */
export function setLabel(
	s: { reps: number; weight_kg: number; duration_seconds: number },
	timed: boolean
): string {
	const effort = timed ? durationLabel(s.duration_seconds) : String(s.reps);
	return s.weight_kg ? `${kg(s.weight_kg)} kg × ${effort}` : timed ? effort : `${s.reps} reps`;
}

/** "2026-11-14" → "Sat 14 Nov 2026" in the device locale. */
export function longDate(iso: string): string {
	return parseIso(iso).toLocaleDateString(undefined, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
}

/** Stopwatch time, e.g. 75_000 → "1:15", 3_725_000 → "1:02:05". */
export function elapsed(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = String(total % 60).padStart(2, '0');
	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Rest choices for the picker: 0 to 5 min in 30 s steps. */
export const REST_CHOICES: number[] = Array.from({ length: 11 }, (_, i) => i * 30);

/** Workout length, e.g. 4_320_000 → "1 h 12 min", 1_500_000 → "25 min". Empty when not positive. */
export function duration(ms: number): string {
	const min = Math.round(ms / 60000);
	if (!(min > 0)) return '';
	const h = Math.floor(min / 60);
	const m = min % 60;
	return h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

/** "2026-11-14" → "14 Nov", or "14 Nov 2025" in another year, in the device locale. */
export function compactDate(iso: string): string {
	const date = parseIso(iso);
	return date.toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'short',
		year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
	});
}

/** How long before today a date was: "Today", "Yesterday", "5 days ago", then "3 weeks ago". */
export function agoLabel(iso: string, today: string): string {
	if (iso >= today) return 'Today';
	if (iso === addDays(today, -1)) return 'Yesterday';
	const days = Math.round((parseIso(today).getTime() - parseIso(iso).getTime()) / 86_400_000);
	return days < 14 ? `${days} days ago` : `${Math.floor(days / 7)} weeks ago`;
}

/** "2026-11-09" → "9 Nov" in the device locale. */
export function shortDate(iso: string): string {
	return parseIso(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
