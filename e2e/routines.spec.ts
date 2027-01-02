import {
	addExercise,
	addSet,
	entryOf,
	exercise,
	expect,
	fillSet,
	finishWorkout,
	isoDaysAgo,
	newRoutine,
	newWorkout,
	openApp,
	pushChanges,
	row,
	saveRoutine,
	serverData,
	setText,
	test,
	uid
} from './helpers';

test('save a workout as a routine and start a workout from it', async ({ page }) => {
	const id = uid();
	const squat = 'Squat';

	await newWorkout(page, `Legs ${id}`);
	await addExercise(page, squat);
	await fillSet(page, squat, 1, '100', '5');
	await finishWorkout(page);
	await page.getByRole('link', { name: new RegExp(`Legs ${id}`) }).click();
	await page.getByRole('button', { name: 'Save as routine' }).click();
	await expect(page).toHaveURL(/\/routines\//);
	await expect(page.getByLabel('Routine name')).toHaveValue(`Legs ${id}`);
	// A routine plans no weights.
	await expect(exercise(page, squat).getByLabel('Reps set 1')).toHaveValue('5');
	await expect(exercise(page, squat).getByLabel('Weight set 1')).toHaveCount(0);

	// Edit the routine template.
	await setText(exercise(page, squat).getByLabel('Reps set 1'), '3');

	// The editor has no Start button; routines are started from the list.
	await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
	await saveRoutine(page);
	await page.getByRole('button', { name: `Start Legs ${id}` }).click();
	await expect(page).toHaveURL(/\/workouts\//);
	const ex = exercise(page, squat);
	// The workout starts from what was done last time, not the routine's numbers.
	await expect(ex.getByLabel('Weight set 1')).toHaveValue('100');
	await expect(ex.getByLabel('Reps set 1')).toHaveValue('5');
});

test('create a routine from scratch, start it from the list, delete it', async ({ page }) => {
	const id = uid();
	await newRoutine(page, `Arms ${id}`);
	const split = page.getByLabel('Split', { exact: true });
	await expect(split).toHaveValue('');
	await split.selectOption('Custom');
	await setText(page.getByLabel('Split name'), 'Arms');
	await addExercise(page, 'Barbell Curl');
	await setText(exercise(page, 'Barbell Curl').getByLabel('Reps set 1'), '12');

	await saveRoutine(page);
	await page.getByRole('button', { name: `Start Arms ${id}` }).click();
	await expect(page.getByLabel('Workout name')).toHaveValue(`Arms ${id}`);
	await expect(exercise(page, 'Barbell Curl').getByLabel('Reps set 1')).toHaveValue('12');

	// Discarding the workout returns to the start screen.
	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await page.getByRole('button', { name: 'Discard workout' }).click();
	await page
		.getByRole('dialog', { name: 'Discard workout?' })
		.getByRole('button', { name: 'Discard', exact: true })
		.click();
	await expect(page).toHaveURL('/');
	const routine = page.getByRole('list').getByRole('link', { name: `Arms ${id}` });
	await expect(page.getByRole('list').getByText('Arms ·')).toBeVisible();
	await routine.click();
	await expect(split).toHaveValue('custom');
	await expect(page.getByLabel('Split name')).toHaveValue('Arms');
	await page.getByRole('button', { name: 'Delete routine' }).click();
	await page
		.getByRole('dialog', { name: 'Delete routine?' })
		.getByRole('button', { name: 'Delete', exact: true })
		.click();
	await expect(page).toHaveURL('/');
	await expect(routine).toHaveCount(0);
});

test('warm-up sets in a routine carry into the workout', async ({ page, request }) => {
	const id = uid();
	const press = 'Overhead Press';
	await newRoutine(page, `Warm ${id}`);
	await addExercise(page, press);
	const ex = exercise(page, press);
	await setText(ex.getByLabel('Reps set 1'), '10');
	await ex.getByRole('button', { name: 'Add set' }).click();
	await setText(ex.getByLabel('Reps set 2'), '5');

	// Mark the first set as a warm-up; working sets are numbered on their own.
	await ex.getByRole('button', { name: 'Set 1 type: normal' }).click();
	await ex.getByRole('menuitem', { name: 'Warm-up set' }).click();
	await expect(ex.getByRole('button', { name: /^Set \d type/ })).toHaveText(['W', '1']);

	// Sets default to 2:00 of rest, the warm-up gets a shorter one; nothing follows the last set.
	await expect(ex.getByLabel('Rest after set 1')).toHaveValue('120');
	await expect(ex.getByLabel('Rest after set 2')).toHaveCount(0);
	await ex.getByLabel('Rest after set 1').selectOption('60');
	await expect(ex.locator('.rest-pill')).toHaveText(['1:00']);

	// The flag reaches the server.
	await saveRoutine(page);
	await expect
		.poll(async () => {
			const data = await serverData(request);
			return (
				data.routine_sets?.filter((s) => s.reps === 10 && s.warmup === true && s.rest_seconds === 60)
					.length ?? 0
			);
		})
		.toBeGreaterThan(0);

	await page.getByRole('button', { name: `Start Warm ${id}` }).click();
	await expect(page).toHaveURL(/\/workouts\//);
	const w = exercise(page, press);
	await expect(w.getByRole('button', { name: /^Set \d type/ })).toHaveText(['W', '1']);
	// Never done before, so there is no weight to start from yet.
	await expect(w.getByLabel('Weight set 1')).toHaveValue('');
	await expect(w.getByLabel('Reps set 1')).toHaveValue('10');
	await expect(w.getByLabel('Rest after set 1')).toHaveValue('60');
	await expect(w.getByLabel('Rest after set 2')).toHaveCount(0);

	// Turning it back into a normal set renumbers.
	await w.getByRole('button', { name: 'Set 1 type: warm-up' }).click();
	await w.getByRole('menuitem', { name: 'Normal set' }).click();
	await expect(w.getByRole('button', { name: /^Set \d type/ })).toHaveText(['1', '2']);
});

test('a new routine exercise starts from the last workout with it', async ({ page }) => {
	const id = uid();
	const lunge = 'Dumbbell Lunge';
	await newWorkout(page, `Legs ${id}`);
	await addExercise(page, lunge);
	await fillSet(page, lunge, 1, '20', '12');
	await finishWorkout(page);

	await newRoutine(page, `Plan ${id}`);
	await addExercise(page, lunge);
	await expect(exercise(page, lunge).getByLabel('Reps set 1')).toHaveValue('12');
	await expect(exercise(page, lunge).getByLabel('Weight set 1')).toHaveCount(0);
});

test('going back asks whether to save or discard the edits to a routine', async ({ page, request }) => {
	const id = uid();
	const curl = 'Barbell Curl';
	const ex = exercise(page, curl);
	const back = page.getByRole('button', { name: 'Back', exact: true });
	const edit = page.getByRole('button', { name: `Edit Arms ${id}` });
	const dialog = page.getByRole('dialog', { name: 'Save changes?' });
	const deleteSet = ex.getByRole('button', { name: /^Delete set/ });

	await newRoutine(page, `Arms ${id}`);
	await addExercise(page, curl);
	await setText(ex.getByLabel('Reps set 1'), '12');
	await addSet(page, curl);
	await addSet(page, curl);
	await expect(deleteSet).toHaveCount(3);
	await saveRoutine(page);

	// Nothing changed: no question.
	await edit.click();
	await expect(deleteSet).toHaveCount(3);
	await back.click();
	await expect(page).toHaveURL('/');

	// Changed and changed back, still nothing to ask.
	await edit.click();
	await setText(ex.getByLabel('Reps set 1'), '10');
	await setText(ex.getByLabel('Reps set 1'), '12');
	await back.click();
	await expect(page).toHaveURL('/');

	// Deleted sets come back when discarded; until then, tapping outside keeps editing.
	await edit.click();
	await deleteSet.first().click();
	await expect(deleteSet).toHaveCount(2);
	await back.click();
	await expect(dialog).toBeVisible();
	await page.mouse.click(5, 5);
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/routines\//);
	await expect(deleteSet).toHaveCount(2);
	await back.click();
	await dialog.getByRole('button', { name: 'Discard' }).click();
	await expect(page).toHaveURL('/');
	await edit.click();
	await expect(deleteSet).toHaveCount(3);

	// A field still being typed in counts, also with the browser's own back.
	await ex.getByLabel('Reps set 1').fill('8');
	await page.goBack();
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL('/');
	await edit.click();
	await expect(ex.getByLabel('Reps set 1')).toHaveValue('8');
	await expect(deleteSet).toHaveCount(3);

	// Only the saved edit reached the server.
	await expect
		.poll(async () => {
			const data = await serverData(request);
			const entry = entryOf(data, 'routine_exercises', curl)?.id;
			return data.routine_sets
				?.filter((s) => s.routine_exercise_id === entry)
				.sort((a, b) => Number(a.position) - Number(b.position))
				.map((s) => [s.reps, s.deleted]);
		})
		.toEqual([
			[8, false],
			[12, false],
			[12, false]
		]);
});

test('a new routine exists only once it is saved', async ({ page }) => {
	const id = uid();
	const back = page.getByRole('button', { name: 'Back', exact: true });
	await page.goto('/');

	// Backing out of an untouched one leaves nothing behind.
	await page.getByRole('button', { name: 'New routine' }).click();
	await expect(page.getByLabel('Routine name')).toBeVisible();
	await back.click();
	await expect(page.getByText('No routines yet')).toBeVisible();

	await newRoutine(page, `Core ${id}`);
	await back.click();
	const dialog = page.getByRole('dialog', { name: 'Save changes?' });
	await dialog.getByRole('button', { name: 'Discard' }).click();
	await expect(page.getByText('No routines yet')).toBeVisible();
});

test('a routine card shows how often it was trained', async ({ page, request }) => {
	const now = Date.now();
	const id = uid();
	const workout = (name: string, daysAgo: number) =>
		row({ name, date: isoDaysAgo(daysAgo), started_at: now, finished_at: now });
	const routine = (name: string) => row({ name, split: '', split_name: '' });
	await pushChanges(request, {
		routines: ['Push', 'Pull', 'Legs'].map((name) => routine(`${name} ${id}`)),
		workouts: [
			// 27 days ago is the first day of the last 4 weeks; 28 is too old to count.
			...[0, 7, 14, 27, 28].map((n) => workout(`Push ${id}`, n)),
			workout(`Pull ${id}`, 7),
			workout(`Other ${id}`, 7)
		]
	});

	await openApp(page);
	const card = (name: string) => page.getByRole('listitem').filter({ hasText: `${name} ${id}` });
	/** How much of its bar a routine fills. */
	const fill = (name: string) =>
		card(name)
			.locator('.bar span')
			.evaluate((el) => (el as HTMLElement).style.width);
	await expect(card('Push')).toContainText('4 sessions in the last 4 weeks');
	await expect(card('Push')).toContainText('1× a week');
	await expect(card('Push')).toContainText('Today');
	expect(await fill('Push')).toBe('100%');
	// Drawn relative to the most trained routine.
	await expect(card('Pull')).toContainText('1 session in the last 4 weeks');
	await expect(card('Pull')).toContainText('7 days ago');
	expect(await fill('Pull')).toBe('25%');
	await expect(card('Legs')).toContainText('Not trained yet');
	expect(await fill('Legs')).toBe('0%');
});

test('Start stays on the same row as the stats on any phone', async ({ page, request }) => {
	const now = Date.now();
	const name = `Push ${uid()}`;
	await pushChanges(request, {
		routines: [row({ name, split: '', split_name: '' })],
		// The longest "last trained" there is in practice.
		workouts: [row({ name, date: isoDaysAgo(730), started_at: now, finished_at: now })]
	});
	await openApp(page);
	const start = page.getByRole('button', { name: `Start ${name}` });
	const stat = page.getByText('104 weeks ago');
	// A wide font, as some devices have: the stats give way, not the button.
	await page.addStyleTag({ content: "body { font-family: Verdana, 'DejaVu Sans', sans-serif; }" });

	for (const [width, labelled] of [
		[320, false],
		[375, true],
		[390, true]
	] as const) {
		await page.setViewportSize({ width, height: 700 });
		await expect(start.getByText('Start')).toBeVisible({ visible: labelled });
		const button = (await start.boundingBox())!;
		const text = (await stat.boundingBox())!;
		expect(button.y).toBeLessThan(text.y + text.height);
		expect(button.x).toBeGreaterThan(text.x + text.width);
		// Inside the card's padding, not pushed out of it.
		const card = (await page.getByRole('listitem').filter({ hasText: name }).boundingBox())!;
		expect(button.x + button.width).toBeLessThanOrEqual(card.x + card.width - 16);
	}
});

test('only the routines scroll on the start screen', async ({ page, request }) => {
	await pushChanges(request, {
		routines: Array.from({ length: 8 }, (_, i) => row({ name: `Day ${i + 1}`, split: '', split_name: '' }))
	});
	await openApp(page);
	const cards = page.locator('.routines > li');
	await expect(cards).toHaveCount(8);
	await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));

	await expect(cards.last()).toBeInViewport();
	await expect(cards.first()).not.toBeInViewport();
	for (const name of ['Workout', 'Routines']) {
		await expect(page.getByRole('heading', { name, exact: true })).toBeInViewport({ ratio: 1 });
	}
	for (const name of ['Start empty workout', 'New routine']) {
		await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
	}
});
