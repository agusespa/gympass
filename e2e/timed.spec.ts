import {
	addExercise,
	addSet,
	exercise,
	expect,
	newWorkout,
	serverData,
	setsOf,
	setText,
	test,
	uid
} from './helpers';

test('log a timed exercise such as a dead hang', async ({ page, request }) => {
	const id = uid();
	const hang = 'Dead Hang';

	await newWorkout(page, `Grip ${id}`);
	await addExercise(page, hang);
	const ex = exercise(page, hang);

	// Seconds or m:ss, shown as m:ss.
	await setText(ex.getByLabel('Time set 1'), '45');
	await expect(ex.getByLabel('Time set 1')).toHaveValue('0:45');
	await expect(ex.getByLabel('Reps set 1')).toHaveCount(0);
	await ex.getByRole('button', { name: 'Complete set 1', exact: true }).click();
	await addSet(page, hang);
	await setText(ex.getByLabel('Time set 2'), '1:10');
	await expect(ex.getByLabel('Time set 2')).toHaveValue('1:10');
	await ex.getByRole('button', { name: 'Complete set 2', exact: true }).click();

	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page.getByRole('list', { name: 'Exercises done' })).toContainText(
		`${hang} 2 sets · best 1:10`
	);
	await page.getByRole('button', { name: 'Save workout' }).click();
	await expect(page).toHaveURL('/profile');

	await expect
		.poll(async () =>
			setsOf(await serverData(request), 'workout_exercises', hang).map((s) => s.duration_seconds)
		)
		.toEqual([45, 70]);

	// Next time starts from these times.
	await newWorkout(page, `Grip again ${id}`);
	await addExercise(page, hang);
	const again = exercise(page, hang);
	await expect(again.getByLabel('Time set 1')).toHaveValue('0:45');
	await expect(again.getByLabel('Time set 2')).toHaveValue('1:10');
});
