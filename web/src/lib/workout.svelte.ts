import { goto } from '$app/navigation';
import type { Workout } from './db.ts';
import { live, type Live } from './live.svelte.ts';
import { getWorkout, loadExercises, saveWorkoutAsRoutine, type ExerciseView } from './repo.ts';

/** The name a workout is remembered under, see `live`. */
export const workoutName = (id: string) => `workout:${id}`;

/** A workout screen's workout and its exercises, kept current; `id` is read reactively. */
export function liveWorkout(id: () => string): {
	workout: Live<Workout | undefined>;
	exercises: Live<ExerciseView[]>;
} {
	return {
		workout: live({
			key: id,
			query: getWorkout,
			initial: undefined as Workout | undefined,
			name: workoutName
		}),
		exercises: live({
			key: id,
			query: (k) => loadExercises('workout', k),
			initial: [] as ExerciseView[],
			name: (k) => `exercises:${k}`
		})
	};
}

/** Copy a workout into a new routine and open the routine. */
export async function openAsRoutine(workoutId: string) {
	await goto(`/routines/${await saveWorkoutAsRoutine(workoutId)}`);
}
