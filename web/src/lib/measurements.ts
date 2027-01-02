import type { Measurement } from './db';
import { MAX_BODY_FAT_PCT, MAX_BODY_WEIGHT_KG, MAX_CIRCUMFERENCE_CM } from './limits';
import type { Point } from './stats';

/** A measurement column of a check-in. Mirrors measureCols in internal/store/schema.go. */
export type MeasureKey = Exclude<keyof Measurement, 'id' | 'updated_at' | 'deleted' | 'dirty' | 'date'>;

export interface Measure {
	key: MeasureKey;
	label: string;
	unit: 'kg' | '%' | 'cm';
	max: number;
}

const cm = (key: MeasureKey, label: string): Measure => ({
	key,
	label,
	unit: 'cm',
	max: MAX_CIRCUMFERENCE_CM
});

/** Every measurement, in the order the app shows them. */
export const MEASURES: Measure[] = [
	{ key: 'weight_kg', label: 'Weight', unit: 'kg', max: MAX_BODY_WEIGHT_KG },
	{ key: 'body_fat_pct', label: 'Body fat', unit: '%', max: MAX_BODY_FAT_PCT },
	cm('chest_cm', 'Chest'),
	cm('waist_cm', 'Waist'),
	cm('hips_cm', 'Hips'),
	cm('arm_left_cm', 'Arm (left)'),
	cm('arm_right_cm', 'Arm (right)'),
	cm('forearm_left_cm', 'Forearm (left)'),
	cm('forearm_right_cm', 'Forearm (right)'),
	cm('thigh_left_cm', 'Thigh (left)'),
	cm('thigh_right_cm', 'Thigh (right)'),
	cm('calf_left_cm', 'Calf (left)'),
	cm('calf_right_cm', 'Calf (right)')
];

export const measure = (key: MeasureKey): Measure => MEASURES.find((m) => m.key === key)!;

/** Rows of the log form: a single measurement, or a body part's left and right side by side. */
export const FORM_ROWS: { label: string; keys: MeasureKey[] }[] = [
	{ label: 'Body', keys: ['weight_kg', 'body_fat_pct'] },
	{ label: 'Chest', keys: ['chest_cm'] },
	{ label: 'Waist', keys: ['waist_cm'] },
	{ label: 'Hips', keys: ['hips_cm'] },
	{ label: 'Arm', keys: ['arm_left_cm', 'arm_right_cm'] },
	{ label: 'Forearm', keys: ['forearm_left_cm', 'forearm_right_cm'] },
	{ label: 'Thigh', keys: ['thigh_left_cm', 'thigh_right_cm'] },
	{ label: 'Calf', keys: ['calf_left_cm', 'calf_right_cm'] }
];

/** A value with its unit: "82.4 kg", "14.5 %", "36 cm". */
export function measureLabel(m: Measure, value: number): string {
	return `${Math.round(value * 10) / 10} ${m.unit}`;
}

/** A change with its sign: "+0.5 cm", "−1.2 kg", "±0 cm". */
export function deltaLabel(m: Measure, delta: number): string {
	const d = Math.round(delta * 10) / 10;
	return `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)} ${m.unit}`;
}

/** A typed measurement (a decimal comma is fine), clamped to its bounds; 0 when blank or unreadable. */
export function parseMeasure(m: Pick<Measure, 'max'>, s: string): number {
	const n = parseFloat(s.replace(',', '.'));
	return Number.isFinite(n) && n > 0 ? Math.min(m.max, Math.round(n * 100) / 100) : 0;
}

/** One measurement's values over time, oldest first, skipping check-ins without it. */
export function series(checkIns: Measurement[], key: MeasureKey): Point[] {
	return checkIns.filter((c) => c[key] > 0).map((c) => ({ date: c.date, value: c[key] }));
}

export interface Latest {
	measure: Measure;
	value: number;
	date: string;
	/** Change since the check-in before it that has this measurement; null when there is none. */
	delta: number | null;
}

/** The latest value of each measurement ever taken, in MEASURES order. checkIns are oldest first. */
export function latest(checkIns: Measurement[]): Latest[] {
	const out: Latest[] = [];
	for (const m of MEASURES) {
		const points = series(checkIns, m.key);
		const last = points.at(-1);
		if (!last) continue;
		const prev = points.at(-2);
		out.push({
			measure: m,
			value: last.value,
			date: last.date,
			delta: prev ? last.value - prev.value : null
		});
	}
	return out;
}
