import {
	addExercise,
	addSet,
	exerciseMenu,
	exerciseOrder,
	expect,
	fillSet,
	finishWorkout,
	newWorkout,
	test,
	uid
} from './helpers';

test('reorder exercises and build supersets', async ({ page }) => {
	const id = uid();
	const [a, b, c] = ['Squat', 'Deadlift', 'Hip Thrust'];
	await newWorkout(page, `Order ${id}`);
	for (const n of [a, b, c]) await addExercise(page, n);

	// Single exercise moves, from the exercise's options menu.
	await exerciseMenu(page, c, `Move ${c} up`);
	await expect.poll(() => exerciseOrder(page)).toEqual([a, c, b]);

	// Superset c + b, then move the superset to the top.
	await exerciseMenu(page, b, 'Superset with above');
	await expect(page.getByText('Superset', { exact: true })).toBeVisible();
	await exerciseMenu(page, b, 'Move superset up');
	await expect.poll(() => exerciseOrder(page)).toEqual([c, b, a]);
	// Rest only after the last exercise of the superset round, and not after the final round.
	for (const n of [c, b]) await addSet(page, n);
	await expect(page.getByRole('region', { name: c }).getByLabel(/^Rest after/)).toHaveCount(0);
	await expect(page.getByRole('region', { name: b }).getByLabel(/^Rest after/)).toHaveCount(1);

	// Reorder inside the superset.
	await exerciseMenu(page, b, `Move ${b} up in superset`);
	await expect.poll(() => exerciseOrder(page)).toEqual([b, c, a]);

	// Survives a reload.
	await page.reload();
	await expect.poll(() => exerciseOrder(page)).toEqual([b, c, a]);
	await expect(page.getByText('Superset', { exact: true })).toBeVisible();

	// Saving as a routine, from the finished workout, keeps the superset.
	await fillSet(page, a, 1, '60', '5');
	await finishWorkout(page);
	await page.getByRole('link', { name: new RegExp(`Order ${id}`) }).click();
	await page.getByRole('button', { name: 'Save as routine' }).click();
	await expect(page).toHaveURL(/\/routines\//);
	await expect.poll(() => exerciseOrder(page)).toEqual([b, c, a]);
	await expect(page.getByText('Superset', { exact: true })).toBeVisible();

	// Unlinking dissolves a two-exercise superset.
	await exerciseMenu(page, c, 'Remove from superset');
	await expect(page.getByText('Superset', { exact: true })).toHaveCount(0);
	await expect.poll(() => exerciseOrder(page)).toEqual([b, c, a]);
});
