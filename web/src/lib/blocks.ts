import type { Block, SetView } from './repo';

/** Superset colours (app.css), cycled so neighbouring supersets look different. */
const SUPERSET_COLORS = ['--superset', '--superset-2', '--superset-3'];

/** Each block's superset colour, or undefined for a single exercise. */
export function supersetColors(blocks: Block[]): (string | undefined)[] {
	let n = 0;
	return blocks.map((b) =>
		b.superset ? `var(${SUPERSET_COLORS[n++ % SUPERSET_COLORS.length]})` : undefined
	);
}

/** What a set is called: "W" for a warm-up, else its number among the working sets, from 1. */
export function setTag(sets: SetView[], i: number): string {
	return sets[i].warmup ? 'W' : String(sets.slice(0, i + 1).filter((s) => !s.warmup).length);
}
