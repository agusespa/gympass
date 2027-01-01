import { readFileSync } from 'node:fs';
import {
	addExercise,
	addSet,
	exercise,
	exerciseId,
	exerciseMenu,
	expect,
	fillSet,
	finishWorkout,
	folded,
	newWorkout,
	saveRoutine,
	serverData,
	setText,
	test,
	uid,
	unfold
} from './helpers';

const catalog: unknown[] = JSON.parse(
	readFileSync(new URL('../internal/store/catalog.json', import.meta.url), 'utf8')
);

test("log a workout, start from last time's values, edit and delete", async ({ page, request }) => {
	const id = uid();
	const bench = 'Bench Press';

	await newWorkout(page, `Push ${id}`);
	// Focused screen: no tab bar, just the back button.
	await expect(page.getByRole('link', { name: 'Profile', exact: true })).toHaveCount(0);
	await addExercise(page, bench);
	await fillSet(page, bench, 1, '80', '8');
	await addSet(page, bench);
	// A new set copies the previous one.
	await expect(exercise(page, bench).getByLabel('Weight set 2')).toHaveValue('80');
	await fillSet(page, bench, 2, '82,5', '6'); // decimal comma from the iPhone keyboard
	await unfold(page, bench);
	await expect(exercise(page, bench).getByLabel('Weight set 2')).toHaveValue('82.5');

	// Finish opens a summary of the session; warm-ups aside, every logged set counts.
	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page).toHaveURL(/\/finish$/);
	await expect(page.getByText('Sets', { exact: true }).locator('..')).toContainText('2');
	await expect(page.getByRole('list', { name: 'Exercises done' })).toContainText(
		`${bench} 2 sets · best 82.5 kg × 6`
	);

	// Saving goes to history; the workout is no longer in progress.
	await page.getByRole('button', { name: 'Save workout' }).click();
	await expect(page).toHaveURL('/profile');
	const entry = page.getByRole('link', { name: new RegExp(`Push ${id}`) });
	await expect(entry).not.toContainText('In progress');
	await entry.click();
	await expect(page.getByRole('button', { name: 'Finish', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Delete workout' })).toBeVisible();

	// Next workout with the same exercise shows last time's numbers.
	await newWorkout(page, `Push again ${id}`);
	await addExercise(page, bench);
	const again = exercise(page, bench);
	// The sets start as last time's, still to do.
	await expect(again.getByLabel('Weight set 1')).toHaveValue('80');
	await expect(again.getByLabel('Reps set 2')).toHaveValue('6');
	await expect(again.getByRole('button', { name: 'Complete set 2', exact: true })).toHaveAttribute(
		'aria-pressed',
		'false'
	);

	// Delete a set (from its set menu) and the exercise.
	await again.getByRole('button', { name: 'Set 2 type: normal' }).click();
	await again.getByRole('menuitem', { name: 'Delete set 2' }).click();
	await expect(again.getByLabel('Reps set 2')).toHaveCount(0);
	await again.getByRole('button', { name: 'Exercise options' }).click();
	await again.getByRole('menuitem', { name: 'Delete exercise' }).click();
	// Nothing is deleted until it is confirmed.
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(again).toHaveCount(1);
	await again.getByRole('button', { name: 'Exercise options' }).click();
	await again.getByRole('menuitem', { name: 'Delete exercise' }).click();
	await page
		.getByRole('dialog', { name: 'Delete exercise?' })
		.getByRole('button', { name: 'Delete', exact: true })
		.click();
	await expect(again).toHaveCount(0);

	// The running screen has no bottom buttons; discarding is on the Finish screen.
	await expect(page.getByRole('button', { name: 'Discard workout' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await page.getByRole('button', { name: 'Discard workout' }).click();
	const confirmDiscard = page.getByRole('dialog', { name: 'Discard workout?' });
	await expect(confirmDiscard).toBeVisible();
	await confirmDiscard.getByRole('button', { name: 'Discard', exact: true }).click();
	await expect(page).toHaveURL('/');
	// The dialog's closing animation outlives the page it was on; that must not error.
	await page.waitForTimeout(300);
	await expect(page.getByText('Something went wrong')).toHaveCount(0);
	await page.getByRole('link', { name: 'Profile', exact: true }).click();
	await expect(page.getByRole('link', { name: new RegExp(`Push ${id}`) })).toBeVisible();
	await expect(page.getByRole('link', { name: new RegExp(`Push again ${id}`) })).toHaveCount(0);

	// Everything reached the server, including the delete as a tombstone.
	await expect
		.poll(async () => {
			const data = await serverData(request);
			const again = data.workouts?.find((r) => r.name === `Push again ${id}`);
			const first = data.workouts?.find((r) => r.name === `Push ${id}`);
			const ex = data.workout_exercises?.find((e) => e.workout_id === first?.id);
			const sets = (data.sets ?? [])
				.filter((s) => s.workout_exercise_id === ex?.id && !s.deleted)
				.sort((x, y) => Number(x.position) - Number(y.position))
				.map((s) => [s.weight_kg, s.reps]);
			return {
				deleted: again?.deleted,
				finished: typeof first?.finished_at === 'number',
				timed: Number(first?.finished_at) >= Number(first?.started_at),
				sets
			};
		})
		.toEqual({
			deleted: true,
			finished: true,
			timed: true,
			sets: [
				[80, 8],
				[82.5, 6]
			]
		});
});

test('rename a workout and change its date', async ({ page }) => {
	const id = uid();
	await newWorkout(page, `Legs ${id}`);
	// A running workout is today, so there is no date to change yet.
	await expect(page.getByLabel('Workout date')).toHaveCount(0);
	await page.getByLabel('Workout name').fill(`Legs day ${id}`);
	await page.getByLabel('Workout name').blur();
	await addExercise(page, 'Squat');
	await fillSet(page, 'Squat', 1, '60', '5');

	// Once finished, name and date can be fixed from history, after tapping Edit.
	await finishWorkout(page);
	await page.getByRole('link', { name: new RegExp(`Legs day ${id}`) }).click();
	await page.getByRole('button', { name: 'Edit', exact: true }).click();
	await page.getByLabel('Workout date').fill('2026-01-02');
	await page.getByLabel('Workout date').blur();
	await setText(page.getByLabel('Workout name'), `Leg day ${id}`);
	await page.getByRole('button', { name: 'Done', exact: true }).click();
	await expect(page.getByRole('heading', { name: `Leg day ${id}` })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: `Leg day ${id}` })).toBeVisible();
	await expect(page.locator('time')).toHaveAttribute('datetime', '2026-01-02');
});

test('a finished workout is only to read until Edit is tapped', async ({ page }) => {
	const id = uid();
	const squat = 'Squat';
	await newWorkout(page, `A rather long name for a leg day ${id}`);
	await addExercise(page, squat);
	await addSet(page, squat);
	await fillSet(page, squat, 1, '60', '5');
	await addExercise(page, 'Dip');
	await finishWorkout(page);
	await page.getByRole('link', { name: new RegExp(id) }).click();

	// What was done, and nothing that was skipped.
	const sets = exercise(page, squat).getByRole('listitem');
	await expect(sets).toHaveText([/^1\s*60 kg × 5$/]);
	await expect(exercise(page, 'Dip')).toHaveCount(0);
	// Nothing to type in, check off or add.
	await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Complete set/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Exercise options' })).toHaveCount(0);

	// Back, name and date share one line, without overlapping, even with a long name.
	const boxes = await Promise.all(
		[
			page.getByRole('button', { name: 'Back', exact: true }),
			page.getByRole('heading', { name: new RegExp(id) }),
			page.locator('time')
		].map(async (l) => (await l.boundingBox())!)
	);
	const middle = (b: (typeof boxes)[0]) => b.y + b.height / 2;
	for (const [i, b] of boxes.entries()) {
		expect(Math.abs(middle(b) - middle(boxes[0]))).toBeLessThan(2);
		if (i > 0) expect(boxes[i - 1].x + boxes[i - 1].width).toBeLessThanOrEqual(b.x);
	}

	// Edit brings the editor back, skipped sets included; a fix shows in the summary.
	await page.getByRole('button', { name: 'Edit', exact: true }).click();
	await expect(exercise(page, 'Dip')).toBeVisible();
	await expect(exercise(page, squat).getByLabel('Weight set 2')).toBeVisible();
	await setText(exercise(page, squat).getByLabel('Weight set 1'), '62,5');
	await page.getByRole('button', { name: 'Done', exact: true }).click();
	await expect(sets).toHaveText([/^1\s*62\.5 kg × 5$/]);
});

test('exercises are picked from the catalogue', async ({ page, request }) => {
	const id = uid();
	await newWorkout(page, `Core ${id}`);
	const find = page.getByLabel('Find exercise');
	const matches = page.getByRole('list', { name: 'Matching exercises' });

	// Tapping the box lists the whole catalogue; tapping elsewhere puts it away.
	await find.click();
	await expect(matches.getByRole('button')).toHaveCount(catalog.length);
	// Each match says what equipment it takes.
	await expect(matches.getByRole('button').first()).toHaveAccessibleName('Ab Crunch');
	await expect(matches.getByRole('button').first()).toHaveAccessibleDescription('Machine');
	await page.getByLabel('Workout name').click();
	await expect(matches).toHaveCount(0);

	// Typing narrows it: any part of the name, in any case.
	await find.fill('PLANK');
	await expect(matches.locator('.match-name')).toHaveText(['Plank', 'Side Plank']);

	// Or the equipment, and every word typed has to match.
	await find.fill('crunch');
	await expect(matches.locator('.match-name')).toHaveText(['Ab Crunch', 'Cable Crunch', 'Cable Oblique Crunch', 'Crunch']);
	await find.fill('crunch machine');
	await expect(matches.locator('.match-name')).toHaveText(['Ab Crunch']);
	await find.fill('zercher');
	await expect(page.getByText('No exercise with that name.')).toBeVisible();
	await expect(matches).toHaveCount(0);

	// The catalogue knows a side plank is timed.
	await addExercise(page, 'Side Plank');
	await expect(find).toHaveValue('');
	await expect(exercise(page, 'Side Plank').getByLabel('Time set 1')).toBeVisible();
	await expect
		.poll(async () => {
			const data = await serverData(request);
			const w = data.workouts?.find((r) => r.name === `Core ${id}`);
			return data.workout_exercises?.find((e) => e.workout_id === w?.id)?.exercise_id;
		})
		.toBe('side-plank');
});

test('a running workout takes over the app until it is finished', async ({ page, request }) => {
	const id = uid();
	await newWorkout(page, `Arms ${id}`);
	await addExercise(page, 'Barbell Curl');
	const workoutUrl = page.url();

	// No back button and no tab bar: it is left by finishing or discarding it.
	await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
	// The top bar shows how long it has been running, and keeps ticking.
	const clock = page.getByRole('timer', { name: 'Elapsed time' });
	await expect(clock).toHaveText(/^0:\d\d$/);
	const first = await clock.textContent();
	await expect(clock).not.toHaveText(first ?? '');
	// Reopening the app goes straight back to it.
	await page.goto('/');
	await expect(page).toHaveURL(workoutUrl);
	await expect(page.getByLabel('Workout name')).toHaveValue(`Arms ${id}`);

	// Saving with nothing filled in offers to discard or keep logging.
	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await page.getByRole('button', { name: 'Save workout' }).click();
	const empty = page.getByRole('dialog', { name: 'Nothing logged yet' });
	await expect(empty).toBeVisible();
	await empty.getByRole('button', { name: 'Keep logging' }).click();
	await expect(page).toHaveURL(/\/workouts\/[^/]+$/);
	await fillSet(page, 'Barbell Curl', 1, '12', '10');

	// Saving needs no confirmation; the toast's Undo puts the workout back in progress.
	await finishWorkout(page);
	await expect(page).toHaveURL('/profile');
	await expect(page.getByRole('status')).toContainText('Workout finished');
	const serverFinishedAt = async () => {
		const data = await serverData(request);
		const w = data.workouts?.find((r) => r.name === `Arms ${id}`);
		return w ? w.finished_at : 'missing';
	};
	await expect.poll(serverFinishedAt).toEqual(expect.any(Number));
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page).toHaveURL(/\/workouts\//);
	await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeVisible();
	// The undo reaches the server too, so the webhook won't send a running workout.
	await expect.poll(serverFinishedAt).toBeNull();

	// Once finished, the start screen is back.
	await finishWorkout(page);
	await page.getByRole('link', { name: 'Workout', exact: true }).click();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('button', { name: 'Start empty workout' })).toBeVisible();
	await page.goto(workoutUrl);
	await expect(page.getByRole('heading', { name: `Arms ${id}` })).toBeVisible();
	await expect(page.getByRole('timer')).toHaveCount(0);
});

test('only checked-off sets count', async ({ page, request }) => {
	const id = uid();
	const row = 'Barbell Row';
	const dips = 'Dip';

	// A routine with three planned sets of rows and some dips.
	await page.goto('/');
	await page.getByRole('button', { name: 'New routine' }).click();
	await setText(page.getByLabel('Routine name'), `Pull ${id}`);
	await addExercise(page, row);
	await setText(exercise(page, row).getByLabel('Reps set 1'), '10');
	await exercise(page, row).getByRole('button', { name: 'Add set' }).click();
	await exercise(page, row).getByRole('button', { name: 'Add set' }).click();
	await addExercise(page, dips);
	await setText(exercise(page, dips).getByLabel('Reps set 1'), '12');
	// Routines are plans, so they have no checkmarks.
	await expect(page.getByRole('button', { name: /^Complete set/ })).toHaveCount(0);
	await saveRoutine(page);
	await page.getByRole('button', { name: `Start Pull ${id}` }).click();
	await expect(page).toHaveURL(/\/workouts\//);

	// The plan is copied in, but nothing is checked off yet.
	const checks = exercise(page, row).getByRole('button', { name: /^Complete set/ });
	await expect(checks).toHaveCount(3);
	for (const c of await checks.all()) await expect(c).toHaveAttribute('aria-pressed', 'false');
	// Did two sets of rows, the second heavier; skipped the third and the dips.
	await fillSet(page, row, 1, '60', '10');
	await fillSet(page, row, 2, '65', '8');
	// A check can be undone: the last one folds the exercise, so open it again first.
	const third = exercise(page, row).getByRole('button', { name: 'Complete set 3', exact: true });
	await third.click();
	await expect(folded(page, row)).toBeVisible();
	await unfold(page, row);
	await expect(third).toHaveAttribute('aria-pressed', 'true');
	await third.click();
	await expect(third).toHaveAttribute('aria-pressed', 'false');

	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page.getByText('Exercises', { exact: true }).locator('..')).toContainText('1');
	await expect(page.getByText('Sets', { exact: true }).locator('..')).toContainText('2');
	await expect(page.getByRole('list', { name: 'Exercises done' })).not.toContainText(dips);
	await expect(page.getByTestId('unchecked')).toHaveText('2 unchecked sets won\'t count.');
	await page.getByRole('button', { name: 'Save workout' }).click();
	await expect(page).toHaveURL('/profile');

	// Next time starts from what was done, not the skipped plan.
	await newWorkout(page, `Pull again ${id}`);
	await addExercise(page, row);
	// Only the two done sets are copied in, not the skipped third.
	await expect(exercise(page, row).getByLabel('Weight set 2')).toHaveValue('65');
	await expect(exercise(page, row).getByLabel('Weight set 1')).toHaveValue('60');
	await expect(exercise(page, row).getByLabel('Weight set 3')).toHaveCount(0);

	// The server has the checkmarks too.
	await expect
		.poll(async () => {
			const data = await serverData(request);
			const w = data.workouts?.find((r) => r.name === `Pull ${id}`);
			const ex = data.workout_exercises?.find((e) => e.workout_id === w?.id && e.exercise_id === exerciseId(row));
			return (data.sets ?? [])
				.filter((s) => s.workout_exercise_id === ex?.id && !s.deleted)
				.sort((x, y) => Number(x.position) - Number(y.position))
				.map((s) => s.done);
		})
		.toEqual([true, true, false]);
});

test('tapping outside an exercise menu closes it', async ({ page }) => {
	const id = uid();
	const curl = 'Barbell Curl';
	await newWorkout(page, `Arms ${id}`);
	await addExercise(page, curl);

	await exercise(page, curl).getByRole('button', { name: 'Exercise options' }).click();
	await expect(exercise(page, curl).getByRole('menu')).toBeVisible();
	await page.getByLabel('Workout name').click();
	await expect(exercise(page, curl).getByRole('menu')).toHaveCount(0);
});

test('an exercise menu near the bottom of the screen opens upward', async ({ page }) => {
	const id = uid();
	await newWorkout(page, `Long ${id}`);
	for (const n of ['Squat', 'Deadlift', 'Hip Thrust']) await addExercise(page, n);
	const last = exercise(page, 'Hip Thrust');
	const button = last.getByRole('button', { name: 'Exercise options' });
	// Put the last exercise's ⋯ button just above the bottom edge.
	await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight + 20));
	await button.click();
	const menu = last.getByRole('menu');
	// Let the grow-in animation finish before measuring.
	await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
	const box = (await menu.boundingBox())!;
	const anchor = (await last.locator('.ex-menu').boundingBox())!;
	// It grows up from over the ⋯ button, so its bottom edge lines up with the button's.
	expect(Math.abs(box.y + box.height - (anchor.y + anchor.height))).toBeLessThan(1);
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test('a finished exercise folds away in a running workout', async ({ page }) => {
	const id = uid();
	const curl = 'Barbell Curl';
	await newWorkout(page, `Arms ${id}`);
	await addExercise(page, curl);
	// In a workout, extra sets come from the exercise menu.
	await expect(exercise(page, curl).getByRole('button', { name: 'Add set', exact: true })).toHaveCount(0);
	await addSet(page, curl);
	await fillSet(page, curl, 1, '12', '10');
	await expect(exercise(page, curl).getByLabel('Weight set 2')).toBeVisible();
	await expect(page.getByLabel('0 of 1 exercises done')).toHaveText('0/1');
	// The line along the top bar follows the sets: one of two is checked.
	await expect(page.getByTestId('progress-line')).toHaveAttribute('style', /width: 50%/);

	// Checking off the last set folds the exercise down to its name.
	await fillSet(page, curl, 2, '12', '9');
	const fold = exercise(page, curl).getByRole('button', { name: new RegExp(curl) });
	await expect(fold).toHaveAttribute('aria-expanded', 'false');
	await expect(fold).toContainText('2 sets');
	await expect(page.getByLabel('1 of 1 exercises done')).toHaveText('1/1');
	await expect(page.getByTestId('progress-line')).toHaveAttribute('style', /width: 100%/);
	await expect(exercise(page, curl).getByLabel('Weight set 1')).toHaveCount(0);

	// Tapping the name opens it again.
	await fold.click();
	await expect(fold).toHaveAttribute('aria-expanded', 'true');
	await expect(exercise(page, curl).getByLabel('Weight set 2')).toHaveValue('12');
});

test('a changed weight or rep count carries on to the sets after it', async ({ page, request }) => {
	const id = uid();
	const bench = 'Bench Press';
	await newWorkout(page, `Carry ${id}`);
	await addExercise(page, bench);
	const ex = exercise(page, bench);
	const values = (label: RegExp) => () =>
		ex.getByLabel(label).evaluateAll((inputs) => inputs.map((i) => (i as HTMLInputElement).value));
	const weights = values(/^Weight set \d$/);
	const reps = values(/^Reps set \d$/);
	await setText(ex.getByLabel('Weight set 1'), '60');
	await setText(ex.getByLabel('Reps set 1'), '8');
	await addSet(page, bench, 4);
	await expect.poll(weights).toEqual(['60', '60', '60', '60', '60']);

	// Raising a set raises the ones after it; weight and reps carry on separately.
	await setText(ex.getByLabel('Weight set 2'), '65');
	await expect.poll(weights).toEqual(['60', '65', '65', '65', '65']);
	await setText(ex.getByLabel('Reps set 2'), '6');
	await expect.poll(reps).toEqual(['8', '6', '6', '6', '6']);
	await expect.poll(weights).toEqual(['60', '65', '65', '65', '65']);

	// A set already done keeps what was done.
	await ex.getByRole('button', { name: 'Complete set 3', exact: true }).click();
	await setText(ex.getByLabel('Weight set 2'), '67,5');
	await expect.poll(weights).toEqual(['60', '67.5', '65', '67.5', '67.5']);

	// A set given its own number (a drop set) keeps it.
	await setText(ex.getByLabel('Weight set 5'), '50');
	await setText(ex.getByLabel('Weight set 4'), '70');
	await expect.poll(weights).toEqual(['60', '67.5', '65', '70', '50']);

	await expect
		.poll(async () => {
			const data = await serverData(request);
			const workout = data.workouts?.find((r) => r.name === `Carry ${id}`);
			const we = data.workout_exercises?.find((e) => e.workout_id === workout?.id);
			return (data.sets ?? [])
				.filter((s) => s.workout_exercise_id === we?.id && !s.deleted)
				.sort((x, y) => Number(x.position) - Number(y.position))
				.map((s) => [s.weight_kg, s.reps]);
		})
		.toEqual([
			[60, 8],
			[67.5, 6],
			[65, 6],
			[70, 6],
			[50, 6]
		]);
});

test('a long workout can be saved from the Finish screen without scrolling', async ({ page }) => {
	const id = uid();
	const names = ['Bench Press', 'Barbell Row', 'Arnold Press', 'Cable Fly', 'Face Pull', 'Barbell Curl', 'Cable Crunch'];
	await newWorkout(page, `Long ${id}`);
	for (const name of names) {
		await addExercise(page, name);
		await fillSet(page, name, 1, '20', '10');
	}
	// Added but never checked off, so there is a warning to show.
	await addExercise(page, 'Dip');

	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	const save = page.getByRole('button', { name: 'Save workout' });
	const discard = page.getByRole('button', { name: 'Discard workout' });
	const last = page.getByRole('list', { name: 'Exercises done' }).getByText('Cable Crunch');
	await expect(last).toBeAttached();
	// The buttons float over the list, and the warning is above it, where it can't be missed.
	await expect(save).toBeInViewport({ ratio: 1 });
	await expect(discard).toBeInViewport({ ratio: 1 });
	await expect(page.getByTestId('unchecked')).toBeInViewport({ ratio: 1 });
	const panel = page.getByTestId('bottom-actions');
	const before = await panel.boundingBox();

	// Scrolling to the end moves the list clear of the buttons, which stay where they were.
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
	expect(await panel.boundingBox()).toEqual(before);
	const lastBox = (await last.boundingBox())!;
	expect(lastBox.y + lastBox.height).toBeLessThan(before!.y);

	await page.evaluate(() => window.scrollTo(0, 0));
	await save.click();
	await expect(page).toHaveURL('/profile');

	// Opened from history, its buttons are at the bottom too, and the last exercise scrolls clear of them.
	await page.getByRole('link', { name: new RegExp(`Long ${id}`) }).click();
	const inView = async () => {
		for (const name of ['Edit', 'Save as routine', 'Delete workout']) {
			await expect(panel.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
		}
	};
	await inView();
	// The "Workout finished" message, still showing, doesn't cover them.
	await expect
		.poll(async () => {
			const toast = (await page.getByRole('status').boundingBox())!;
			return toast.y + toast.height < (await panel.boundingBox())!.y;
		})
		.toBe(true);
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
	await inView();
	const lastExercise = (await exercise(page, 'Cable Crunch').boundingBox())!;
	expect(lastExercise.y + lastExercise.height).toBeLessThan((await panel.boundingBox())!.y);
});

test('the Finish screen keeps its buttons at the bottom after a short workout', async ({ page }) => {
	await newWorkout(page, `Short ${uid()}`);
	await addExercise(page, 'Bench Press');
	await fillSet(page, 'Bench Press', 1, '20', '10');
	await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page.getByRole('list', { name: 'Exercises done' })).toBeVisible();

	for (const name of ['Save workout', 'Discard workout']) {
		await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
	}
	// Only the panel's own padding is left below the last button, and nothing scrolls.
	const box = (await page.getByRole('button', { name: 'Discard workout' }).boundingBox())!;
	const { height, scrollable } = await page.evaluate(() => ({
		height: window.innerHeight,
		scrollable: document.documentElement.scrollHeight - window.innerHeight
	}));
	expect(height - (box.y + box.height)).toBeLessThan(40);
	expect(scrollable).toBe(0);
});
