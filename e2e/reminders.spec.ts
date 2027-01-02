import { expect, isoDaysAgo, openApp, pushChanges, serverData, settingsRow, test } from './helpers';

// The settings row is shared by every test, so put it back to the defaults.
test.afterEach(({ request }) => pushChanges(request, { settings: [settingsRow({})] }));

test('old measurements and missing details are reminded of until done', async ({ page, request }) => {
	const log = async (date: string) => {
		const res = await request.post('/api/measurements', { data: { date, weight_kg: 84 } });
		expect(res.ok()).toBe(true);
	};
	const saved = async () => (await serverData(request)).settings?.find((s) => s.id === 'user');
	await pushChanges(request, { settings: [settingsRow({ weekly_goal: 3 })] });
	await log(isoDaysAgo(31));

	await openApp(page);
	const badge = page.getByTestId('reminder-badge');
	const reminders = page.getByRole('list', { name: 'Reminders' });
	await expect(badge).toBeVisible();
	await page.getByRole('link', { name: 'Profile' }).click();
	await expect(reminders.getByRole('link')).toHaveCount(2);

	// Logging measurements clears the first one.
	await reminders.getByRole('link', { name: /Update your measurements/ }).click();
	await page.getByLabel('Weight (kg)').fill('83');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(reminders.getByRole('link')).toHaveCount(1);
	await expect(badge).toBeVisible();

	// Filling in the height leaves the birthday; with both there is nothing left.
	await reminders.getByRole('link', { name: /Add your height and birthday/ }).click();
	await page.getByLabel('Height (cm)').fill('180,5');
	await page.getByLabel('Height (cm)').blur();
	await expect(page.getByLabel('Height (cm)')).toHaveValue('180.5');
	await page.getByRole('button', { name: 'Back' }).click();
	await reminders.getByRole('link', { name: /Add your birthday/ }).click();
	await page.getByLabel('Birthday', { exact: true }).fill('1990-01-07');
	await page.getByLabel('Birthday', { exact: true }).blur();
	// The other settings are kept.
	await expect.poll(saved).toMatchObject({ weekly_goal: 3, height_cm: 180.5, birthday: '1990-01-07' });
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByRole('region', { name: 'Workout calendar' })).toBeVisible();
	await expect(reminders).toHaveCount(0);
	await expect(badge).toHaveCount(0);
});

test('the measurements reminder can be turned off in settings; missing details stay', async ({
	page,
	request
}) => {
	await pushChanges(request, { settings: [settingsRow({})] });
	await openApp(page, '/profile');
	const reminders = page.getByRole('list', { name: 'Reminders' });
	await expect(reminders.getByRole('link')).toHaveCount(2);

	await page.getByRole('link', { name: 'Settings' }).click();
	const measurements = page.getByRole('switch', { name: 'Body measurements' });
	await expect(measurements).toBeChecked();
	await measurements.click();
	await expect(measurements).not.toBeChecked();
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(reminders.getByRole('link')).toHaveText([/Add your height and birthday/]);
	await expect(page.getByTestId('reminder-badge')).toBeVisible();
});

test('measurements from 30 days ago are still recent enough', async ({ page, request }) => {
	await pushChanges(request, { settings: [settingsRow({ height_cm: 180, birthday: '1990-01-07' })] });
	await request.post('/api/measurements', { data: { date: isoDaysAgo(30), weight_kg: 84 } });
	await openApp(page, '/profile');
	await expect(page.locator('a.card', { hasText: 'Weight' })).toContainText('84 kg');
	await expect(page.getByTestId('reminder-badge')).toHaveCount(0);
});
