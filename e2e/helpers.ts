import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';
import { addDays, isoDate, today } from '../web/src/lib/dates.ts';

export { expect, isoDate };

export const isoDaysAgo = (days: number) => addDays(today(), -days);

/**
 * Tests share one server database, and every exercise comes from the same
 * catalogue. So each test starts by deleting what the earlier ones left:
 * otherwise their history would set this test's starting numbers, and a
 * workout left running would take over the start screen.
 */
export const test = base.extend<{ cleanSlate: void }>({
	cleanSlate: [
		async ({ request }, use) => {
			const data = await serverData(request);
			const now = Date.now();
			const changes: Record<string, Row[]> = {};
			for (const table of [
				'workouts',
				'workout_exercises',
				'routines',
				'routine_exercises',
				'measurements'
			]) {
				const rows = (data[table] ?? []).filter((r) => !r.deleted);
				if (rows.length > 0) {
					changes[table] = rows.map((r) => ({
						...r,
						deleted: true,
						updated_at: Math.max(now, Number(r.updated_at) + 1)
					}));
				}
			}
			if (Object.keys(changes).length > 0) {
				await pushChanges(request, changes);
			}
			await use();
		},
		{ auto: true }
	]
});

/** Unique suffix so tests sharing the server database don't see each other's data. */
export function uid(): string {
	return Math.random().toString(36).slice(2, 8);
}

export type Row = Record<string, unknown> & { id: string; deleted: boolean };

/** Everything the server has, by table. */
export async function serverData(request: APIRequestContext): Promise<Record<string, Row[]>> {
	return pushChanges(request, {});
}

/** Sync rows from another device. Returns everything the server then has, by table. */
export async function pushChanges(
	request: APIRequestContext,
	changes: Record<string, object[]>
): Promise<Record<string, Row[]>> {
	const res = await request.post('/api/sync', { data: { cursor: 0, changes } });
	expect(res.ok()).toBe(true);
	const body = await res.json();
	expect(body.rejected ?? []).toEqual([]);
	return body.changes;
}

/** A new row, as another device would sync it. */
export function row<T extends object>(fields: T) {
	return { id: crypto.randomUUID(), updated_at: Date.now(), deleted: false, ...fields };
}

/** The settings row, as another device would sync it. */
export function settingsRow(fields: object) {
	return {
		...row({
			weekly_goal: 0,
			height_cm: 0,
			birthday: '',
			remind_measurements: true,
			...fields
		}),
		id: 'user'
	};
}

/** The rows of a finished workout with one exercise, every set checked off. */
export function finishedWorkout(
	name: string,
	date: string,
	exerciseName: string,
	sets: { reps?: number; weight_kg?: number; duration_seconds?: number }[]
) {
	const now = Date.now();
	const workout = row({ name, date, started_at: now, finished_at: now });
	const exercise = row({
		workout_id: workout.id,
		exercise_id: exerciseId(exerciseName),
		position: 1,
		superset_id: null
	});
	return {
		workouts: [workout],
		workout_exercises: [exercise],
		sets: sets.map((set, i) =>
			row({
				workout_exercise_id: exercise.id,
				position: i + 1,
				reps: 0,
				weight_kg: 0,
				duration_seconds: 0,
				rep_min: 0,
				rep_max: 0,
				rest_seconds: 120,
				warmup: false,
				done: true,
				...set
			})
		)
	};
}

/** Load the app and wait for the service worker to control the page. */
export async function openApp(page: Page, path = '/') {
	await page.goto(path);
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (!navigator.serviceWorker.controller) {
			await new Promise((r) =>
				navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })
			);
		}
	});
}

export async function newWorkout(page: Page, name: string) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Start empty workout' }).click();
	await expect(page).toHaveURL(/\/workouts\//);
	await setText(page.getByLabel('Workout name'), name);
}

export async function setText(input: ReturnType<Page['getByLabel']>, value: string) {
	await input.fill(value);
	await input.blur();
}

/** Open the editor on a new routine with this name. */
export async function newRoutine(page: Page, name: string) {
	await page.goto('/');
	await page.getByRole('button', { name: 'New routine' }).click();
	await setText(page.getByLabel('Routine name'), name);
}

/** Add a catalogue exercise by its name. */
export async function addExercise(page: Page, name: string) {
	await page.getByLabel('Find exercise').fill(name);
	await page
		.getByRole('list', { name: 'Matching exercises' })
		.getByRole('button', { name, exact: true })
		.click();
	await expect(exercise(page, name)).toBeVisible();
}

/** The catalogue id of the exercise with this name. */
export function exerciseId(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** The live entry for an exercise, in the workout or routine called `parent` or, without it, in any. */
export function entryOf(
	data: Record<string, Row[]>,
	table: 'workout_exercises' | 'routine_exercises',
	name: string,
	parent?: string
) {
	const [parents, key] =
		table === 'workout_exercises'
			? (['workouts', 'workout_id'] as const)
			: (['routines', 'routine_id'] as const);
	const parentId = data[parents]?.find((p) => p.name === parent)?.id;
	return data[table]?.find(
		(e) => !e.deleted && e.exercise_id === exerciseId(name) && (parent === undefined || e[key] === parentId)
	);
}

/** The live sets of such an entry, in order. */
export function setsOf(
	data: Record<string, Row[]>,
	exercises: 'workout_exercises' | 'routine_exercises',
	name: string,
	parent?: string
) {
	const id = entryOf(data, exercises, name, parent)?.id;
	const [table, key] =
		exercises === 'workout_exercises'
			? (['sets', 'workout_exercise_id'] as const)
			: (['routine_sets', 'routine_exercise_id'] as const);
	return (data[table] ?? [])
		.filter((s) => s[key] === id && !s.deleted)
		.sort((a, b) => Number(a.position) - Number(b.position));
}

export function exercise(page: Page, name: string) {
	return page.getByRole('region', { name, exact: true });
}

/** Fill set number n (1-based) of an exercise and, in a workout, check it off. */
export async function fillSet(page: Page, ex: string, n: number, kg: string, reps: string) {
	const section = exercise(page, ex);
	await setText(section.getByLabel(`Weight set ${n}`), kg);
	await setText(section.getByLabel(`Reps set ${n}`), reps);
	const check = section.getByRole('button', { name: `Complete set ${n}`, exact: true });
	if ((await check.count()) > 0 && (await check.getAttribute('aria-pressed')) !== 'true') {
		await check.click();
		// Checking off an exercise's last set in a running workout folds the exercise away.
		await expect(check.and(page.locator('[aria-pressed="true"]')).or(folded(page, ex))).toBeVisible();
	}
}

/** The name button of an exercise folded away because all its sets are done. */
export function folded(page: Page, ex: string) {
	return exercise(page, ex).getByRole('button', { expanded: false }).filter({ hasText: ex });
}

/** Open an exercise folded away after all its sets were checked off; no-op if it is open. */
export async function unfold(page: Page, ex: string) {
	const button = folded(page, ex);
	if ((await button.count()) > 0) await button.click();
}

/** Add n sets to an exercise: the button in a routine, the exercise menu in a workout. */
export async function addSet(page: Page, ex: string, n = 1) {
	const button = exercise(page, ex).getByRole('button', { name: 'Add set', exact: true });
	for (let i = 0; i < n; i++) {
		if ((await button.count()) > 0) await button.click();
		else await exerciseMenu(page, ex, 'Add set');
	}
}

/** Open an exercise's ⋯ menu and pick an item; the menu closes after it. */
export async function exerciseMenu(page: Page, ex: string, item: string) {
	const section = exercise(page, ex);
	await section.getByRole('button', { name: 'Exercise options' }).click();
	await section.getByRole('menuitem', { name: item, exact: true }).click();
	await expect(section.getByRole('menu')).toHaveCount(0);
}

/** Exercise names on the page, in display order. */
export async function exerciseOrder(page: Page): Promise<string[]> {
	return page
		.locator('section[aria-label]')
		.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
}

/** Tap Save in the routine editor, which returns to the start screen. */
export async function saveRoutine(page: Page) {
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page).toHaveURL('/');
}

/** Tap Finish on a running workout, then Save on the summary screen. */
export async function finishWorkout(page: Page) {
	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page).toHaveURL(/\/finish$/);
	await page.getByRole('button', { name: 'Save workout' }).click();
	await expect(page).toHaveURL('/profile');
}
