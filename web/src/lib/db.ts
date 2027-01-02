import Dexie, { type EntityTable } from 'dexie';
import type { Split } from './splits.ts';

/** Fields every synced record has. Mirrors internal/store/schema.go. */
export interface Synced {
	id: string;
	/** Client clock, ms. Newest wins. */
	updated_at: number;
	/** Soft delete so deletes sync. */
	deleted: boolean;
	/** 1 while the change has not been accepted by the server. Local only. */
	dirty: 0 | 1;
}

export interface Workout extends Synced {
	name: string;
	/** YYYY-MM-DD */
	date: string;
	/** ms when the workout was started. */
	started_at: number;
	/** ms when the workout was finished; null while it is in progress. */
	finished_at: number | null;
}

/** An exercise's place in a workout or routine. */
export interface ExerciseEntry extends Synced {
	/** Id of a catalogue entry (catalog.ts). */
	exercise_id: string;
	position: number;
	/** Entries next to each other with the same superset_id form a superset. */
	superset_id: string | null;
}

export interface WorkoutExercise extends ExerciseEntry {
	workout_id: string;
}

export interface RoutineExercise extends ExerciseEntry {
	routine_id: string;
}

export interface SetRow extends Synced {
	position: number;
	reps: number;
	/** Warm-up set; left out of totals. */
	warmup: boolean;
	/** Rest after this set, seconds. */
	rest_seconds: number;
	/** Length of a timed set (e.g. a dead hang), seconds; 0 for sets counted in reps. */
	duration_seconds: number;
	/**
	 * Target rep range, e.g. 8 to 12; both 0 when there is none. A routine set
	 * plans reps = rep_min; a workout set copies the range from its routine
	 * and records the reps actually done.
	 */
	rep_min: number;
	rep_max: number;
}

/** Rest given to new sets, seconds. */
export const DEFAULT_REST_SECONDS = 120;

export interface WorkoutSet extends SetRow {
	workout_exercise_id: string;
	weight_kg: number;
	/** Checked off as performed; only done sets count. */
	done: boolean;
}

/** A planned set. It has no weight: a workout takes that from the last session. */
export interface RoutineSet extends SetRow {
	routine_exercise_id: string;
}

export interface Routine extends Synced {
	name: string;
	/** The split it trains (splits.ts), or '' when not chosen. Its icon follows it. */
	split: Split | '';
	/** The name of a custom split; '' for any other. */
	split_name: string;
}

/** A body measurement check-in. Each measurement is 0 when it was not taken. */
export interface Measurement extends Synced {
	/** YYYY-MM-DD */
	date: string;
	weight_kg: number;
	body_fat_pct: number;
	chest_cm: number;
	waist_cm: number;
	hips_cm: number;
	arm_left_cm: number;
	arm_right_cm: number;
	forearm_left_cm: number;
	forearm_right_cm: number;
	thigh_left_cm: number;
	thigh_right_cm: number;
	calf_left_cm: number;
	calf_right_cm: number;
}

/** User settings: one row with id SETTINGS_ID, so every device edits the same row. */
export interface Settings extends Synced {
	/** Workouts per week to aim for, 0 for no goal. */
	weekly_goal: number;
	/** 0 when not filled in. */
	height_cm: number;
	/** YYYY-MM-DD, or '' when not filled in. */
	birthday: string;
	/** Remind when the last body measurements are old (reminders.ts). */
	remind_measurements: boolean;
}

export type SettingsValues = Omit<Settings, keyof Synced>;

/** What applies until the user changes a setting. */
export const DEFAULT_SETTINGS: SettingsValues = {
	weekly_goal: 0,
	height_cm: 0,
	birthday: '',
	remind_measurements: true
};

/** Mirrors SettingsID in internal/store/schema.go. */
export const SETTINGS_ID = 'user';

interface Meta {
	key: string;
	value: unknown;
}

export const SYNCED_TABLES = [
	'workouts',
	'workout_exercises',
	'sets',
	'routines',
	'routine_exercises',
	'routine_sets',
	'measurements',
	'settings'
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

/** Routines being edited: copies that never sync and are written back when the user saves. */
export const DRAFT_TABLES = ['draft_routines', 'draft_routine_exercises', 'draft_routine_sets'] as const;

export class GymDB extends Dexie {
	workouts!: EntityTable<Workout, 'id'>;
	workout_exercises!: EntityTable<WorkoutExercise, 'id'>;
	sets!: EntityTable<WorkoutSet, 'id'>;
	routines!: EntityTable<Routine, 'id'>;
	routine_exercises!: EntityTable<RoutineExercise, 'id'>;
	routine_sets!: EntityTable<RoutineSet, 'id'>;
	draft_routines!: EntityTable<Routine, 'id'>;
	draft_routine_exercises!: EntityTable<RoutineExercise, 'id'>;
	draft_routine_sets!: EntityTable<RoutineSet, 'id'>;
	measurements!: EntityTable<Measurement, 'id'>;
	settings!: EntityTable<Settings, 'id'>;
	meta!: EntityTable<Meta, 'key'>;

	constructor() {
		super('gym-tracker');
		this.version(3).stores({
			workouts: 'id, date, dirty',
			workout_exercises: 'id, workout_id, exercise_id, dirty',
			sets: 'id, workout_exercise_id, dirty',
			routines: 'id, dirty',
			routine_exercises: 'id, routine_id, exercise_id, dirty',
			routine_sets: 'id, routine_exercise_id, dirty',
			draft_routines: 'id',
			draft_routine_exercises: 'id, routine_id',
			draft_routine_sets: 'id, routine_exercise_id',
			measurements: 'id, date, dirty',
			settings: 'id, dirty',
			meta: 'key'
		});
	}
}

export const db = new GymDB();
