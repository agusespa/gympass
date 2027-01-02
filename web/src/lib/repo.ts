/**
 * All reads and writes of local data. Every write stamps updated_at, marks the
 * row dirty and notifies listeners (the sync loop).
 */
import type { Table } from 'dexie';
import { catalogExercise, type Equipment } from './catalog';
import {
	db,
	DEFAULT_REST_SECONDS,
	DEFAULT_SETTINGS,
	DRAFT_TABLES,
	SETTINGS_ID,
	SYNCED_TABLES,
	type ExerciseEntry,
	type Measurement,
	type Routine,
	type SetRow,
	type Settings,
	type SettingsValues,
	type Synced,
	type Workout,
	type WorkoutExercise,
	type WorkoutSet
} from './db';
import { today } from './dates';
import {
	MAX_DURATION_SECONDS,
	MAX_HEIGHT_CM,
	MAX_REPS,
	MAX_TEXT_LEN,
	MAX_WEEKLY_GOAL,
	MAX_WEIGHT_KG
} from './limits';
import { MEASURES, type MeasureKey } from './measurements';
import { progression, type Progression } from './progression';

/** A draft is a routine being edited (openDraft). */
export type Kind = 'workout' | 'routine' | 'draft';
/** What the exercise editor edits: a routine is edited as a draft. */
export type EditedKind = Exclude<Kind, 'routine'>;

export interface SetView {
	id: string;
	position: number;
	reps: number;
	/** 0 in a routine, whose sets plan no weight. */
	weight_kg: number;
	warmup: boolean;
	rest_seconds: number;
	/** Length of a timed set, seconds; 0 for sets counted in reps. */
	duration_seconds: number;
	/** Target rep range; both 0 when the set has none. */
	rep_min: number;
	rep_max: number;
	/** Checked off as performed. Workout sets only; routine sets are always true. */
	done: boolean;
}

/** Routine sets have no done flag or weight: they are plans, so they count as done. */
function toSetView(s: SetRow & { done?: boolean; weight_kg?: number }): SetView {
	return {
		id: s.id,
		position: s.position,
		reps: s.reps,
		weight_kg: s.weight_kg ?? 0,
		warmup: s.warmup,
		rest_seconds: s.rest_seconds,
		duration_seconds: s.duration_seconds,
		rep_min: s.rep_min,
		rep_max: s.rep_max,
		done: s.done ?? true
	};
}

/** An exercise's entry in a workout or routine, with what the catalogue says about it. */
export interface ExerciseView {
	id: string;
	exercise_id: string;
	name: string;
	position: number;
	superset_id: string | null;
	/** Logged by time instead of reps (the exercise's measure). */
	timed: boolean;
	/** Undefined for an id this version's catalogue does not have. */
	equipment: Equipment | undefined;
	sets: SetView[];
}

/** A single exercise, or two or more adjacent exercises sharing a superset_id. */
export interface Block {
	superset: boolean;
	items: ExerciseView[];
}

// ---------- plumbing ----------

const listeners = new Set<() => void>();

/** Register a callback for local writes. Returns an unsubscribe function. */
export function onLocalChange(fn: () => void): () => void {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

function changed() {
	for (const fn of listeners) fn();
}

let lastStamp = 0;
/** Strictly increasing ms timestamp, so two quick edits of one row never tie. */
function stamp(): number {
	lastStamp = Math.max(Date.now(), lastStamp + 1);
	return lastStamp;
}

function uuid(): string {
	return crypto.randomUUID();
}

/** A user-typed name as the server accepts it: trimmed, at most MAX_TEXT_LEN code points. */
function cleanName(name: string): string {
	return Array.from(name.trim()).slice(0, MAX_TEXT_LEN).join('');
}

function clamp(n: number, max: number): number {
	return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
}

function fresh<T extends object>(row: T): T & Synced {
	return keyed(uuid(), row);
}

/**
 * A row with a fixed id (the settings singleton), so every device writes the
 * same row. Putting it replaces any earlier version, deleted or not.
 */
function keyed<T extends object>(id: string, row: T): T & Synced {
	return { ...row, id, updated_at: stamp(), deleted: false, dirty: 1 } as T & Synced;
}

async function write<T>(fn: () => Promise<T>): Promise<T> {
	const result = await db.transaction('rw', [...SYNCED_TABLES, ...DRAFT_TABLES], fn);
	changed();
	return result;
}

/** Apply a patch to one row, stamping it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function patch(table: Table<any, string>, id: string, changes: Record<string, unknown>) {
	await table.update(id, { ...changes, updated_at: stamp(), dirty: 1 });
}

function live<T extends Synced>(rows: T[]): T[] {
	return rows.filter((r) => !r.deleted);
}

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

/** One row by id, unless it is missing or soft-deleted. */
async function getLive<T extends Synced>(
	table: { get(id: string): PromiseLike<T | undefined> },
	id: string
): Promise<T | undefined> {
	const row = await table.get(id);
	return row && !row.deleted ? row : undefined;
}

/** The numbers a new set copies from an earlier one; rest and done are decided by the caller. */
function numbersOf(
	s: SetView
): Pick<SetView, 'reps' | 'weight_kg' | 'duration_seconds' | 'rep_min' | 'rep_max'> {
	return {
		reps: s.reps,
		weight_kg: s.weight_kg,
		duration_seconds: s.duration_seconds,
		rep_min: s.rep_min,
		rep_max: s.rep_max
	};
}

/** A new set row with defaults; values from `like` (e.g. the set it copies) override them. */
function newSet(
	parentKey: KindTables['setParent'],
	parentId: string,
	like?: Partial<Omit<SetView, 'id'>>
): SetRow & Synced & Record<string, unknown> {
	const { done = false, weight_kg = 0, ...rest } = like ?? {};
	return fresh({
		position: 1,
		reps: 0,
		warmup: false,
		rest_seconds: DEFAULT_REST_SECONDS,
		duration_seconds: 0,
		rep_min: 0,
		rep_max: 0,
		...rest,
		// Only workout sets are weighed and checked off; routine sets are plans.
		...(parentKey === 'workout_exercise_id' ? { weight_kg, done } : {}),
		[parentKey]: parentId
	}) as SetRow & Synced & Record<string, unknown>;
}

// Tables differ per kind only in names; this keeps the rest of the code shared.
interface KindTables {
	ex: Table<ExerciseEntry & Record<string, unknown>, string>;
	sets: Table<SetRow & Record<string, unknown>, string>;
	exParent: 'workout_id' | 'routine_id';
	setParent: 'workout_exercise_id' | 'routine_exercise_id';
}

function tables(kind: Kind): KindTables {
	return kind === 'workout'
		? {
				ex: db.workout_exercises as unknown as KindTables['ex'],
				sets: db.sets as unknown as KindTables['sets'],
				exParent: 'workout_id',
				setParent: 'workout_exercise_id'
			}
		: {
				ex: (kind === 'draft'
					? db.draft_routine_exercises
					: db.routine_exercises) as unknown as KindTables['ex'],
				sets: (kind === 'draft' ? db.draft_routine_sets : db.routine_sets) as unknown as KindTables['sets'],
				exParent: 'routine_id',
				setParent: 'routine_exercise_id'
			};
}

// ---------- workouts ----------

export async function listWorkouts(): Promise<Workout[]> {
	return live(await db.workouts.orderBy('date').reverse().toArray());
}

/** Workouts started but not finished yet, newest first. */
export async function listRunningWorkouts(): Promise<Workout[]> {
	return (await listWorkouts()).filter((w) => w.finished_at == null);
}

/** A set of a finished workout, with its exercise entry and its workout. */
export interface FinishedSet {
	w: Workout;
	e: WorkoutExercise;
	s: WorkoutSet;
}

/** The finished workouts and every live set of theirs, checked off or not, in no particular order. */
export async function loadFinished(): Promise<{ workouts: Workout[]; sets: FinishedSet[] }> {
	const workouts = live(await db.workouts.toArray()).filter((w) => w.finished_at != null);
	const byId = new Map(workouts.map((w) => [w.id, w]));
	const exercises = new Map(
		live(await db.workout_exercises.toArray())
			.filter((e) => byId.has(e.workout_id))
			.map((e) => [e.id, e])
	);
	const sets = live(await db.sets.toArray()).flatMap((s) => {
		const e = exercises.get(s.workout_exercise_id);
		return e ? [{ w: byId.get(e.workout_id)!, e, s }] : [];
	});
	return { workouts, sets };
}

export function getWorkout(id: string): Promise<Workout | undefined> {
	return getLive<Workout>(db.workouts, id);
}

/** A workout row started now. */
function newWorkout(name: string) {
	return fresh({ name: cleanName(name), date: today(), started_at: Date.now(), finished_at: null });
}

export async function createWorkout(name = 'Workout'): Promise<string> {
	const w = newWorkout(name);
	await write(async () => {
		await db.workouts.add(w);
	});
	return w.id;
}

export async function updateWorkout(id: string, changes: Partial<Pick<Workout, 'name' | 'date'>>) {
	if (changes.name !== undefined) changes = { ...changes, name: cleanName(changes.name) };
	await write(() => patch(db.workouts, id, changes));
}

export async function finishWorkout(id: string) {
	await write(() => patch(db.workouts, id, { finished_at: Date.now() }));
}

/** Undo finishWorkout: the workout is in progress again. */
export async function resumeWorkout(id: string) {
	await write(() => patch(db.workouts, id, { finished_at: null }));
}

export async function deleteWorkout(id: string) {
	await write(async () => {
		await patch(db.workouts, id, { deleted: true });
		await deleteExercisesOf('workout', id);
	});
}

// ---------- routines ----------

export interface RoutineSummary extends Routine {
	exercise_count: number;
	/** Dates of the finished workouts with the routine's name, which those started from it get. */
	workoutDates: string[];
}

export async function listRoutines(): Promise<RoutineSummary[]> {
	const routines = live(await db.routines.toArray()).sort((a, b) => a.name.localeCompare(b.name));
	const counts = new Map<string, number>();
	for (const e of live(await db.routine_exercises.toArray())) {
		counts.set(e.routine_id, (counts.get(e.routine_id) ?? 0) + 1);
	}
	const dates = new Map<string, string[]>();
	for (const w of await listWorkouts()) {
		if (w.finished_at == null) continue;
		const list = dates.get(w.name);
		if (list) list.push(w.date);
		else dates.set(w.name, [w.date]);
	}
	return routines.map((r) => ({
		...r,
		exercise_count: counts.get(r.id) ?? 0,
		workoutDates: dates.get(r.name) ?? []
	}));
}

function getRoutine(id: string): Promise<Routine | undefined> {
	return getLive<Routine>(db.routines, id);
}

/** A routine row with no split. */
function newRoutine(name: string) {
	return fresh({ name: cleanName(name), split: '' as const, split_name: '' });
}

export async function deleteRoutine(id: string) {
	await write(async () => {
		await patch(db.routines, id, { deleted: true });
		await deleteExercisesOf('routine', id);
	});
}

/**
 * A routine set as a workout target: it continues from the last session's
 * matching set (same type and order) with exactly its weight, reps and time.
 * Without one (never done, or more sets than last time) it is the routine's
 * numbers as they are. A rep range is kept either way.
 */
function targetFrom(set: SetView, nth: number, last: SetView[]): SetView {
	const prev = last.filter((s) => s.warmup === set.warmup)[nth];
	if (!prev) return set;
	return { ...set, weight_kg: prev.weight_kg, reps: prev.reps, duration_seconds: prev.duration_seconds };
}

/** Copy one workout's or routine's exercises and sets into another parent. */
async function copyExercises(from: Kind, fromId: string, to: Kind, toId: string) {
	const src = await loadExercises(from, fromId);
	// Starting a workout: sets pick up where the last session left off.
	const startDate = to === 'workout' ? (await getWorkout(toId))?.date : undefined;
	const dst = tables(to);
	const supersets = new Map<string, string>();
	for (const e of src) {
		let superset: string | null = null;
		if (e.superset_id) {
			superset = supersets.get(e.superset_id) ?? uuid();
			supersets.set(e.superset_id, superset);
		}
		const ex = fresh({
			exercise_id: e.exercise_id,
			position: e.position,
			superset_id: superset,
			[dst.exParent]: toId
		});
		await dst.ex.add(ex);
		let sets = e.sets;
		if (from === 'routine' && to === 'workout') {
			const last = await lastSetsFor(e.exercise_id, { exclude: toId, before: startDate, workoutsOnly: true });
			const seen = { warm: 0, work: 0 };
			sets = sets.map((s) => targetFrom(s, s.warmup ? seen.warm++ : seen.work++, last));
		}
		// Copied sets are targets to work through, so a new workout starts with none checked off.
		for (const { id: _id, done: _done, ...set } of sets) {
			await dst.sets.add(newSet(dst.setParent, ex.id, set));
		}
	}
}

export async function saveWorkoutAsRoutine(workoutId: string): Promise<string> {
	const w = await getWorkout(workoutId);
	if (!w) throw new Error('workout not found');
	const r = newRoutine(w.name);
	await write(async () => {
		await db.routines.add(r);
		await copyExercises('workout', workoutId, 'routine', r.id);
	});
	return r.id;
}

export async function startWorkoutFromRoutine(routineId: string): Promise<string> {
	const r = await getRoutine(routineId);
	if (!r) throw new Error('routine not found');
	const w = newWorkout(r.name);
	await write(async () => {
		await db.workouts.add(w);
		await copyExercises('routine', routineId, 'workout', w.id);
	});
	return w.id;
}

// ---------- routine drafts ----------

/** Every row of a routine or its draft, deleted ones too. */
async function routineRows(kind: 'routine' | 'draft', id: string) {
	const t = tables(kind);
	const routine = await (kind === 'draft' ? db.draft_routines : db.routines).get(id);
	const exercises = await t.ex.where(t.exParent).equals(id).toArray();
	const sets = await t.sets
		.where(t.setParent)
		.anyOf(exercises.map((e) => e.id))
		.toArray();
	return { routine, exercises, sets };
}

/**
 * Start editing a routine: copy it into the draft tables, where edits stay until saveDraft.
 * Without an id the draft is a new routine, which exists only once saved. Returns the
 * routine's id, or undefined when there is no such routine.
 */
export async function openDraft(id?: string): Promise<string | undefined> {
	return write(async () => {
		if (!id) return db.draft_routines.add(newRoutine('New routine'));
		await clearDraft(id);
		const { routine, exercises, sets } = await routineRows('routine', id);
		if (!routine || routine.deleted) return undefined;
		const t = tables('draft');
		// Copies start clean, so saving writes only the rows that were edited.
		await db.draft_routines.add({ ...routine, dirty: 0 });
		await t.ex.bulkAdd(live(exercises).map((e) => ({ ...e, dirty: 0 as const })));
		await t.sets.bulkAdd(live(sets).map((s) => ({ ...s, dirty: 0 as const })));
		return id;
	});
}

export function getDraft(id: string): Promise<Routine | undefined> {
	return getLive<Routine>(db.draft_routines, id);
}

export async function updateDraft(
	id: string,
	changes: Partial<Pick<Routine, 'name' | 'split' | 'split_name'>>
) {
	if (changes.name !== undefined) changes = { ...changes, name: cleanName(changes.name) };
	await write(() => patch(db.draft_routines, id, changes));
}

/** What the user sees of a draft, as text: equal before and after when nothing really changed. */
export async function draftContent(id: string): Promise<string> {
	const r = await getDraft(id);
	// Order and superset grouping, not the positions and group ids behind them, which
	// change when an exercise is moved away and back.
	const blocks = toBlocks(await loadExercises('draft', id)).map((b) =>
		b.items.map((e) => [e.id, e.sets.map(({ position: _position, ...set }) => set)])
	);
	return JSON.stringify([r?.name, r?.split, r?.split_name, blocks]);
}

/** Write a draft's edits to its routine. */
export async function saveDraft(id: string) {
	await write(async () => {
		const { routine, exercises, sets } = await routineRows('draft', id);
		const save = async <T extends Synced>(table: Table<T, string>, rows: T[]) => {
			for (const row of rows) {
				// Unedited, or added and deleted again before it was ever saved.
				if (!row.dirty || (row.deleted && !(await table.get(row.id)))) continue;
				await table.put({ ...row, updated_at: stamp() });
			}
		};
		const t = tables('routine');
		await save(db.routines as unknown as Table<Routine, string>, routine ? [routine] : []);
		await save(t.ex, exercises);
		await save(t.sets, sets);
	});
}

/** Throw a draft away; the routine keeps what was last saved. */
export async function clearDraft(id: string) {
	await write(async () => {
		const { exercises, sets } = await routineRows('draft', id);
		const t = tables('draft');
		await t.sets.bulkDelete(sets.map((s) => s.id));
		await t.ex.bulkDelete(exercises.map((e) => e.id));
		await db.draft_routines.delete(id);
	});
}

// ---------- exercises & sets ----------

export async function loadExercises(kind: Kind, parentId: string): Promise<ExerciseView[]> {
	const t = tables(kind);
	const exercises = live(await t.ex.where(t.exParent).equals(parentId).toArray()).sort(byPosition);
	if (exercises.length === 0) return [];
	const sets = live(
		await t.sets
			.where(t.setParent)
			.anyOf(exercises.map((e) => e.id))
			.toArray()
	);
	return exercises.map((e) => {
		const c = catalogExercise(e.exercise_id);
		return {
			id: e.id,
			exercise_id: e.exercise_id,
			name: c?.name ?? '',
			position: e.position,
			superset_id: e.superset_id,
			timed: c?.measure === 'time',
			equipment: c?.equipment,
			sets: sets
				.filter((s) => s[t.setParent] === e.id)
				.sort(byPosition)
				.map(toSetView)
		};
	});
}

/** Every set of the exercise is checked off (and it has some). */
export function allSetsDone(ex: ExerciseView): boolean {
	return ex.sets.length > 0 && ex.sets.every((s) => s.done);
}

/** Group exercises into blocks: runs of 2+ adjacent exercises with one superset_id. */
export function toBlocks(exercises: ExerciseView[]): Block[] {
	const blocks: Block[] = [];
	for (const e of exercises) {
		const last = blocks.at(-1);
		const prev = last?.items.at(-1);
		if (last && prev && e.superset_id && prev.superset_id === e.superset_id) {
			last.items.push(e);
			last.superset = true;
		} else {
			blocks.push({ superset: false, items: [e] });
		}
	}
	return blocks;
}

/** The block holding an exercise entry. */
function blockOf(blocks: Block[], exerciseId: string): Block | undefined {
	return blocks.find((b) => b.items.some((e) => e.id === exerciseId));
}

/** Add a catalogue exercise (by its id) to a workout or routine. */
export async function addExercise(kind: Kind, parentId: string, exerciseId: string): Promise<string> {
	const t = tables(kind);
	return write(async () => {
		const existing = await loadExercises(kind, parentId);
		const position = (existing.at(-1)?.position ?? 0) + 1;
		const ex = fresh({ exercise_id: exerciseId, position, superset_id: null, [t.exParent]: parentId });
		await t.ex.add(ex);
		const workout = kind === 'workout' ? await getWorkout(parentId) : undefined;
		// A set added to a running workout is still to do; one added to history already happened.
		const done = workout?.finished_at != null;
		// Start from what was done last time, so only the numbers need changing.
		const last = await lastSetsFor(exerciseId, { exclude: parentId, before: workout?.date });
		const sets = last.length > 0 ? last : [undefined];
		for (const [i, s] of sets.entries()) {
			const isLast = i === sets.length - 1;
			await t.sets.add(
				newSet(t.setParent, ex.id, {
					position: i + 1,
					...(s && { ...numbersOf(s), warmup: s.warmup }),
					// The last set gets no rest; the others keep theirs (or the default).
					rest_seconds: isLast ? 0 : s?.rest_seconds || DEFAULT_REST_SECONDS,
					done
				})
			);
		}
		return ex.id;
	});
}

async function deleteSetsOf(kind: Kind, exerciseIds: string[]) {
	const t = tables(kind);
	const sets = live(await t.sets.where(t.setParent).anyOf(exerciseIds).toArray());
	for (const s of sets) await patch(t.sets, s.id, { deleted: true });
}

async function deleteExercisesOf(kind: Kind, parentId: string) {
	const t = tables(kind);
	const exercises = live(await t.ex.where(t.exParent).equals(parentId).toArray());
	for (const e of exercises) await patch(t.ex, e.id, { deleted: true });
	await deleteSetsOf(
		kind,
		exercises.map((e) => e.id)
	);
}

export async function deleteExercise(kind: Kind, parentId: string, id: string) {
	await write(async () => {
		await patch(tables(kind).ex, id, { deleted: true });
		await deleteSetsOf(kind, [id]);
		await normalizeSupersets(kind, parentId);
	});
}

export async function addSet(kind: Kind, exerciseId: string) {
	const t = tables(kind);
	await write(async () => {
		const sets = live(await t.sets.where(t.setParent).equals(exerciseId).toArray()).sort(byPosition);
		const last = sets.at(-1);
		// The new set is the last one, so it gets no rest. The old last set had none by default;
		// it now needs one, taken from the set before it (or the default).
		if (last && last.rest_seconds === 0) {
			const prev = sets.at(-2)?.rest_seconds ?? DEFAULT_REST_SECONDS;
			await patch(t.sets, last.id, { rest_seconds: prev || DEFAULT_REST_SECONDS });
		}
		// As in addExercise: done when added to a finished workout.
		const ex = kind === 'workout' ? await db.workout_exercises.get(exerciseId) : undefined;
		const done = !!ex && (await getWorkout(ex.workout_id))?.finished_at != null;
		// Copy the last set's numbers; new sets are working sets (warm-ups are marked from the set menu).
		await t.sets.add(
			newSet(
				t.setParent,
				exerciseId,
				last
					? { ...numbersOf(toSetView(last)), position: last.position + 1, rest_seconds: 0, done }
					: { rest_seconds: 0, done }
			)
		);
	});
}

export async function updateSet(
	kind: Kind,
	id: string,
	/** weight_kg and done are for workout sets only. */
	changes: Partial<Omit<SetView, 'id' | 'position'>>
) {
	const bounded = boundNumbers(changes);
	if (bounded.rep_max !== undefined) {
		bounded.rep_max = Math.round(clamp(bounded.rep_max, MAX_REPS));
		// A guide, not a rule: rep_min may pass rep_max (reps raised past the max).
		bounded.rep_min = bounded.rep_max ? Math.round(clamp(bounded.rep_min ?? 0, MAX_REPS)) : 0;
	}
	await write(() => patch(tables(kind).sets, id, bounded));
}

/** A set's logged numbers, rounded and kept within what the server accepts. */
function boundNumbers<T extends Partial<Pick<SetView, CarriedNumber>>>(changes: T): T {
	const bounded = { ...changes };
	if (bounded.reps !== undefined) bounded.reps = Math.round(clamp(bounded.reps, MAX_REPS));
	if (bounded.duration_seconds !== undefined)
		bounded.duration_seconds = Math.round(clamp(bounded.duration_seconds, MAX_DURATION_SECONDS));
	if (bounded.weight_kg !== undefined) bounded.weight_kg = clamp(bounded.weight_kg, MAX_WEIGHT_KG);
	return bounded;
}

type CarriedNumber = 'weight_kg' | 'reps' | 'duration_seconds';

/**
 * Change a workout set's weight, reps or time, and carry the change on to the exercise's later sets
 * that are not done yet and still hold the old value.
 * Raising set 2 from 60 to 65 kg makes an untouched set 3 65 kg too; a planned pyramid or drop set
 * keeps its own numbers.
 */
export async function updateWorkoutSet(id: string, changes: Partial<Pick<SetView, CarriedNumber>>) {
	const bounded = boundNumbers(changes);
	await write(async () => {
		const set = await getLive<WorkoutSet>(db.sets, id);
		if (!set) return;
		const later = live(
			await db.sets.where('workout_exercise_id').equals(set.workout_exercise_id).toArray()
		).filter((s) => s.position > set.position && !s.done);
		await patch(db.sets, id, bounded);
		for (const s of later) {
			const carried = Object.fromEntries(
				(Object.keys(bounded) as CarriedNumber[]).filter((k) => s[k] === set[k]).map((k) => [k, bounded[k]])
			);
			if (Object.keys(carried).length) await patch(db.sets, s.id, carried);
		}
	});
}

export async function deleteSet(kind: Kind, id: string) {
	await write(() => patch(tables(kind).sets, id, { deleted: true }));
}

// ---------- reordering & supersets ----------

/** Positions strictly between lo and hi for n items (hi may be undefined = open end). */
function between(lo: number | undefined, hi: number | undefined, n: number): number[] {
	const a = lo ?? (hi !== undefined ? hi - n - 1 : 0);
	const b = hi ?? a + n + 1;
	const step = (b - a) / (n + 1);
	return Array.from({ length: n }, (_, i) => a + step * (i + 1));
}

async function setPositions(kind: Kind, items: ExerciseView[], positions: number[]) {
	const t = tables(kind);
	for (let i = 0; i < items.length; i++) {
		await patch(t.ex, items[i].id, { position: positions[i] });
	}
}

/** Move the block (single exercise or whole superset) containing exerciseId up or down one block. */
export async function moveBlock(kind: Kind, parentId: string, exerciseId: string, dir: -1 | 1) {
	await write(async () => {
		const blocks = toBlocks(await loadExercises(kind, parentId));
		const block = blockOf(blocks, exerciseId);
		const i = block ? blocks.indexOf(block) : -1;
		const j = i + dir;
		if (i < 0 || j < 0 || j >= blocks.length) return;
		const moving = blocks[i].items;
		const target = blocks[j].items;
		const positions =
			dir === -1
				? between(blocks[j - 1]?.items.at(-1)?.position, target[0].position, moving.length)
				: between(target.at(-1)!.position, blocks[j + 1]?.items[0].position, moving.length);
		await setPositions(kind, moving, positions);
	});
}

/** Swap an exercise with its neighbour inside the same superset. */
export async function moveWithinSuperset(kind: Kind, parentId: string, exerciseId: string, dir: -1 | 1) {
	await write(async () => {
		const block = blockOf(toBlocks(await loadExercises(kind, parentId)), exerciseId);
		if (!block?.superset) return;
		const i = block.items.findIndex((e) => e.id === exerciseId);
		const j = i + dir;
		if (j < 0 || j >= block.items.length) return;
		await setPositions(
			kind,
			[block.items[i], block.items[j]],
			[block.items[j].position, block.items[i].position]
		);
	});
}

/** Join an exercise to the block directly above it, forming or extending a superset. */
export async function linkToAbove(kind: Kind, parentId: string, exerciseId: string) {
	await write(async () => {
		const exercises = await loadExercises(kind, parentId);
		const i = exercises.findIndex((e) => e.id === exerciseId);
		if (i <= 0) return;
		const t = tables(kind);
		const above = exercises[i - 1];
		const me = exercises[i];
		let group = above.superset_id;
		if (!group) {
			group = uuid();
			await patch(t.ex, above.id, { superset_id: group });
		}
		// If this exercise heads a superset of its own, bring the whole group along.
		const blocks = toBlocks(exercises);
		const mine = blocks.find((b) => b.items[0].id === me.id);
		for (const e of mine?.superset ? mine.items : [me]) {
			await patch(t.ex, e.id, { superset_id: group });
		}
	});
}

/** Take an exercise out of its superset. Exercises after it stay grouped among themselves. */
export async function unlink(kind: Kind, parentId: string, exerciseId: string) {
	await write(async () => {
		const block = blockOf(toBlocks(await loadExercises(kind, parentId)), exerciseId);
		if (!block?.superset) return;
		const t = tables(kind);
		const i = block.items.findIndex((e) => e.id === exerciseId);
		await patch(t.ex, exerciseId, { superset_id: null });
		const group = uuid();
		for (const e of block.items.slice(i + 1)) await patch(t.ex, e.id, { superset_id: group });
		// Either side may be left with a single exercise, which is no superset.
		await normalizeSupersets(kind, parentId);
	});
}

/** Clear superset_id on exercises that no longer have a partner next to them. */
async function normalizeSupersets(kind: Kind, parentId: string) {
	const t = tables(kind);
	for (const b of toBlocks(await loadExercises(kind, parentId))) {
		const e = b.items[0];
		if (!b.superset && e.superset_id) await patch(t.ex, e.id, { superset_id: null });
	}
}

// ---------- previous values ----------

/**
 * The sets of the last time an exercise was done: the most recent workout
 * (other than `exclude`, on or before `before`) with done sets of it, else the
 * most recently edited routine (other than `exclude`) that has it. Empty when
 * neither exists (or, with `workoutsOnly`, no workout has it). Warm-ups
 * included; from workouts, only performed sets.
 */
async function lastSetsFor(
	exerciseId: string,
	opts: { exclude?: string; before?: string; workoutsOnly?: boolean } = {}
): Promise<SetView[]> {
	const workouts = new Map(live(await db.workouts.toArray()).map((w) => [w.id, w]));
	const candidates = live(
		await db.workout_exercises.where('exercise_id').equals(exerciseId).toArray()
	).filter((e) => {
		const w = workouts.get(e.workout_id);
		return w && w.id !== opts.exclude && (opts.before === undefined || w.date <= opts.before);
	});
	candidates.sort((a, b) => {
		const wa = workouts.get(a.workout_id)!;
		const wb = workouts.get(b.workout_id)!;
		return wb.date.localeCompare(wa.date) || wb.updated_at - wa.updated_at || b.position - a.position;
	});
	for (const c of candidates) {
		// Only what was actually performed; unchecked sets were plans that didn't happen.
		const sets = live(await db.sets.where('workout_exercise_id').equals(c.id).toArray())
			.filter((s) => s.done)
			.sort(byPosition);
		if (sets.length > 0) return sets.map(toSetView);
	}
	if (opts.workoutsOnly) return [];

	const routines = new Map(live(await db.routines.toArray()).map((r) => [r.id, r]));
	const planned = live(await db.routine_exercises.where('exercise_id').equals(exerciseId).toArray())
		.filter((e) => routines.has(e.routine_id) && e.routine_id !== opts.exclude)
		.sort((a, b) => b.updated_at - a.updated_at);
	for (const p of planned) {
		const sets = live(await db.routine_sets.where('routine_exercise_id').equals(p.id).toArray()).sort(
			byPosition
		);
		if (sets.length > 0) return sets.map(toSetView);
	}
	return [];
}

// ---------- progression ----------

/** What adding a step of weight would do in a running workout, by exercise entry id. */
export async function loadProgressions(workoutId: string): Promise<Record<string, Progression>> {
	const out: Record<string, Progression> = {};
	const workout = await getWorkout(workoutId);
	if (!workout || workout.finished_at != null) return out;
	for (const e of await loadExercises('workout', workoutId)) {
		if (!e.equipment || e.timed || e.sets.every((s) => s.done || s.warmup)) continue;
		const last = await lastSetsFor(e.exercise_id, {
			exclude: workoutId,
			before: workout.date,
			workoutsOnly: true
		});
		const step = progression(e.equipment, last, e.sets);
		if (step) out[e.id] = step;
	}
	return out;
}

export function applyProgression(p: Progression) {
	return write(async () => {
		for (const s of p.sets) {
			await patch(db.sets, s.id, { weight_kg: Math.min(MAX_WEIGHT_KG, s.weight_kg), reps: s.reps });
		}
	});
}

// ---------- body measurements ----------

/** Body measurement check-ins, oldest first. */
export async function listMeasurements(): Promise<Measurement[]> {
	return live(await db.measurements.orderBy('date').toArray()).sort(
		(a, b) => a.date.localeCompare(b.date) || a.updated_at - b.updated_at || a.id.localeCompare(b.id)
	);
}

export function getMeasurement(id: string): Promise<Measurement | undefined> {
	return getLive<Measurement>(db.measurements, id);
}

export type MeasurementValues = Record<MeasureKey, number>;

/** Every measurement clamped to its bounds; missing ones are 0 (not taken). */
function boundedValues(values: Partial<MeasurementValues>): MeasurementValues {
	return Object.fromEntries(
		MEASURES.map((m) => [m.key, clamp(values[m.key] ?? 0, m.max)])
	) as MeasurementValues;
}

/**
 * Save a check-in: replace check-in id's date and values, or add a new one when id is null. When
 * another check-in already has that date (the latest edited, if several), the values are merged
 * into it instead, as the API does: those taken replace its values, the rest keep theirs, and
 * check-in id is deleted. Returns the saved check-in's id.
 */
export async function saveMeasurement(
	id: string | null,
	date: string,
	values: Partial<MeasurementValues>
): Promise<string> {
	const taken = boundedValues(values);
	return write(async () => {
		const [other] = live(await db.measurements.where('date').equals(date).toArray())
			.filter((m) => m.id !== id)
			.sort((a, b) => b.updated_at - a.updated_at || b.id.localeCompare(a.id));
		if (other) {
			await patch(
				db.measurements,
				other.id,
				Object.fromEntries(MEASURES.map((m) => [m.key, taken[m.key] || other[m.key]]))
			);
			if (id) await patch(db.measurements, id, { deleted: true });
			return other.id;
		}
		if (id) {
			await patch(db.measurements, id, { date, ...taken });
			return id;
		}
		const m = fresh({ date, ...taken });
		await db.measurements.add(m);
		return m.id;
	});
}

export async function deleteMeasurement(id: string) {
	await write(() => patch(db.measurements, id, { deleted: true }));
}

// ---------- settings ----------

export async function getSettings(): Promise<SettingsValues> {
	return { ...DEFAULT_SETTINGS, ...(await getLive<Settings>(db.settings, SETTINGS_ID)) };
}

/** Change some settings, keeping the rest. */
export function updateSettings(changes: Partial<SettingsValues>) {
	return write(async () => {
		const next = { ...(await getSettings()), ...changes };
		next.weekly_goal = Math.round(clamp(next.weekly_goal, MAX_WEEKLY_GOAL));
		next.height_cm = clamp(next.height_cm, MAX_HEIGHT_CM);
		await db.settings.put(keyed(SETTINGS_ID, next));
	});
}
