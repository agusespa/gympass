import { goto } from '$app/navigation';
import type { Workout } from './db.ts';
import { live, type Live } from './live.svelte.ts';
import { getWorkout, loadExercises, saveWorkoutAsRoutine, type ExerciseView } from './repo.ts';

/** A workout screen's workout and its exercises, kept current; `id` is read reactively. */
export function liveWorkout(id: () => string): {
	workout: Live<Workout | undefined>;
	exercises: Live<ExerciseView[]>;
} {
	return {
		workout: live(id, getWorkout, undefined as Workout | undefined),
		exercises: live(id, (k) => loadExercises('workout', k), [] as ExerciseView[])
	};
}

/** Copy a workout into a new routine and open the routine. */
export async function openAsRoutine(workoutId: string) {
	await goto(`/routines/${await saveWorkoutAsRoutine(workoutId)}`);
}
