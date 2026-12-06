import entries from '../../../internal/store/catalog.json';

/** What a set records: reps, or duration_seconds (e.g. a dead hang). */
export type Measure = 'reps' | 'time';
export type Equipment =
	'barbell' | 'dumbbell' | 'machine' | 'plate' | 'cable' | 'kettlebell' | 'smith' | 'bodyweight';

export interface CatalogExercise {
	/** What workout and routine rows refer to. */
	id: string;
	name: string;
	measure: Measure;
	equipment: Equipment;
}

/** How the exercise picker names each kind of equipment. */
export const EQUIPMENT_LABEL: Record<Equipment, string> = {
	barbell: 'Barbell',
	dumbbell: 'Dumbbell',
	machine: 'Machine',
	plate: 'Plate-loaded',
	cable: 'Cable',
	kettlebell: 'Kettlebell',
	smith: 'Smith machine',
	bodyweight: 'Bodyweight'
};

/** Every exercise there is; the server reads the same file. */
export const CATALOG = entries as CatalogExercise[];

const byId = new Map(CATALOG.map((c) => [c.id, c]));

export function catalogExercise(id: string): CatalogExercise | undefined {
	return byId.get(id);
}
