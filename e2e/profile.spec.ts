import {
	addExercise,
	expect,
	fillSet,
	finishedWorkout,
	finishWorkout,
	isoDaysAgo,
	newWorkout,
	openApp,
	pushChanges,
	row,
	serverData,
	test,
	uid
} from './helpers';

test('profile shows stats, records and per-exercise progress', async ({ page, request }) => {
	const id = uid();
	const squat = 'Squat';

	// An earlier session, logged a week ago from another device.
	await pushChanges(
		request,
		finishedWorkout(`Legs ${id}`, isoDaysAgo(8), squat, [{ reps: 5, weight_kg: 100 }])
	);
	await openApp(page);

	// Today's session beats it.
	await newWorkout(page, `Legs again ${id}`);
	await addExercise(page, squat);
	await fillSet(page, squat, 1, '105', '5');
	await finishWorkout(page);

	await expect(page.getByTestId('stat-week')).not.toHaveText('0');
	// The session from last week gives a finished week to average.
	await expect(page.getByTestId('stat-avg')).not.toHaveText('–');
	await expect(page.getByRole('region', { name: 'Weekly workouts' })).toBeVisible();
	const record = page
		.getByRole('list', { name: 'Recent records' })
		.getByRole('link', { name: new RegExp(squat) });
	await expect(record).toContainText('105 kg × 5');
	await expect(record).toContainText('New');
	await expect(
		page.getByRole('list', { name: 'Exercises' }).getByRole('link', { name: new RegExp(squat) })
	).toContainText('2 sessions · best 105 kg × 5');

	// The exercise screen charts both sessions and lists them newest first.
	await record.click();
	await expect(page).toHaveURL(new RegExp('/exercises/squat$'));
	await expect(page.getByTestId('best-weight')).toContainText('105 kg');
	await expect(page.getByTestId('best-e1rm')).toHaveText('122.5 kg');
	await expect(page.getByRole('region', { name: 'Est. 1RM' })).toBeVisible();
	await expect(page.locator('a.session')).toHaveCount(2);
	await expect(page.locator('a.session').first()).toContainText('105 kg × 5');

	// Settings: sync status and export.
	await page.goto('/profile');
	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(page.getByTestId('sync-status')).toHaveText('Up to date');
	await expect(page.getByTestId('pending')).toHaveText('0');
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Sets as CSV' }).click();
	const csv = await (await download).createReadStream();
	let body = '';
	for await (const chunk of csv) body += chunk;
	expect(body).toContain(`${squat},1,105,5,false,true`);
});

test('records of exercises done without weight or for time say so', async ({ page, request }) => {
	const logged: Parameters<typeof finishedWorkout>[] = [
		['Before', isoDaysAgo(8), 'Pull-Up', [{ reps: 8 }]],
		['After', isoDaysAgo(1), 'Pull-Up', [{ reps: 12 }]],
		['Before', isoDaysAgo(8), 'Dead Hang', [{ duration_seconds: 30 }]],
		['After', isoDaysAgo(1), 'Dead Hang', [{ duration_seconds: 45 }]],
		['Before', isoDaysAgo(8), 'Plank', [{ weight_kg: 10, duration_seconds: 60 }]],
		['After', isoDaysAgo(1), 'Plank', [{ weight_kg: 20, duration_seconds: 45 }]]
	];
	for (const workout of logged) await pushChanges(request, finishedWorkout(...workout));

	await openApp(page, '/profile');
	for (const list of ['Recent records', 'Exercises']) {
		const entry = (name: string) =>
			page.getByRole('list', { name: list }).getByRole('link', { name: new RegExp(name) });
		await expect(entry('Pull-Up')).toContainText('12 reps');
		await expect(entry('Dead Hang')).toContainText('0:45');
		await expect(entry('Dead Hang')).not.toContainText('kg');
		await expect(entry('Plank')).toContainText('20 kg × 0:45');
	}

	// A weighted hold has a heaviest set too.
	await page.getByRole('list', { name: 'Exercises' }).getByRole('link', { name: /Plank/ }).click();
	await expect(page.getByTestId('best-weight')).toHaveText('20 kg× 0:45');
	await expect(page.getByTestId('best-time')).toHaveText('1:00');
});

test('weekly goal syncs and flags weeks that fall short', async ({ page, request }) => {
	// Set on another device; the settings row is shared, so this test puts it back to Off.
	await pushChanges(request, { settings: [{ ...row({ weekly_goal: 2 }), id: 'user' }] });
	await openApp(page, '/profile/settings');
	const goal = page.getByTestId('weekly-goal');
	await expect(goal).toHaveText('2');

	await page.getByRole('button', { name: 'More workouts per week' }).click();
	await expect(goal).toHaveText('3');
	await expect
		.poll(async () => (await serverData(request)).settings?.find((x) => x.id === 'user')?.weekly_goal)
		.toBe(3);

	await page.goto('/profile');
	await expect(page.getByTestId('stat-week')).toContainText('/ 3');
	const chart = page.getByRole('region', { name: 'Weekly workouts' });
	await expect(chart.getByRole('button', { name: /goal missed/ }).first()).toBeVisible();
	await chart
		.getByRole('button', { name: /goal missed/ })
		.first()
		.click();
	await expect(chart.getByTestId('week-workouts')).toContainText('/ 3 workouts');

	await page.getByRole('link', { name: 'Settings' }).click();
	const fewer = page.getByRole('button', { name: 'Fewer workouts per week' });
	for (let i = 0; i < 3; i++) await fewer.click();
	await expect(goal).toHaveText('Off');
	await expect(fewer).toBeDisabled();
	await expect
		.poll(async () => (await serverData(request)).settings?.find((x) => x.id === 'user')?.weekly_goal)
		.toBe(0);

	await page.goto('/profile');
	await expect(page.getByTestId('stat-week')).not.toContainText('/');
	await expect(chart.getByRole('button', { name: /goal missed/ })).toHaveCount(0);
});

test('settings shows the running version', async ({ page }) => {
	await openApp(page, '/profile/settings');
	const version = page.getByTestId('app-version');
	await expect(version).toContainText(/Version \S+/);
	await expect(version).toContainText('Built');
});

test('appearance setting overrides the system theme and survives a reload', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await openApp(page, '/profile/settings');
	const html = page.locator('html');
	await expect(html).toHaveAttribute('data-theme', 'light');

	await page.getByRole('radio', { name: 'Dark' }).click();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');
	await page.reload();
	await expect(html).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();

	await page.getByRole('radio', { name: 'System' }).click();
	await expect(html).toHaveAttribute('data-theme', 'light');
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(html).toHaveAttribute('data-theme', 'dark');
});
