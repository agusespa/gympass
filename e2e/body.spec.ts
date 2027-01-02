import { expect, openApp, serverData, test } from './helpers';

test('log, chart and edit body measurements', async ({ page, request }) => {
	// An earlier check-in, logged through the API (as the MCP tool does).
	const res = await request.post('/api/measurements', {
		data: { date: '2026-01-07', weight_kg: 84, waist_cm: 86, arm_left_cm: 35 }
	});
	expect(res.ok()).toBe(true);

	await openApp(page, '/profile');
	const card = page.locator('a.card', { hasText: 'Weight' });
	await expect(card).toContainText('84 kg');
	await card.click();
	await expect(page).toHaveURL(/\/profile\/body$/);

	// The Log button's right edge lines up with the cards below it.
	const [log, list] = await Promise.all(
		[page.getByRole('link', { name: 'Log' }), page.getByRole('list', { name: 'Check-ins' })].map(
			async (l) => (await l.boundingBox())!
		)
	);
	expect(Math.abs(log.x + log.width - (list.x + list.width))).toBeLessThan(1);
	await page.getByRole('link', { name: 'Log' }).click();
	await expect(page).toHaveURL(/\/profile\/body\/new$/);
	// A new check-in is today's, so it has no date to pick, and starts empty, hinting at the last values.
	await expect(page.getByLabel('Check-in date')).toHaveCount(0);
	await expect(page.getByLabel('Weight (kg)')).toHaveValue('');
	await expect(page.getByLabel('Weight (kg)')).toHaveAttribute('placeholder', '84');
	await expect(page.getByLabel('Arm (left) (cm)', { exact: true })).toHaveValue('');
	await expect(page.getByLabel('Arm (left) (cm)', { exact: true })).toHaveAttribute('placeholder', '35');
	await page.getByLabel('Weight (kg)').fill('82,5');
	await page.getByLabel('Body fat (%)').fill('14.5');
	await page.getByLabel('Waist (cm)').fill('84');
	await page.getByRole('button', { name: 'Save' }).click();

	await expect(page).toHaveURL(/\/profile\/body$/);
	await expect(page.getByTestId('latest-weight_kg')).toHaveText('82.5 kg');
	await expect(page.getByTestId('latest-body_fat_pct')).toHaveText('14.5 %');
	await expect(page.getByRole('list', { name: 'Latest measurements' })).toContainText('−1.5 kg');
	// Weight has two points, so it has a chart; tapping Waist charts that instead.
	await expect(page.getByRole('region', { name: 'Weight' })).toBeVisible();
	await page.getByRole('button', { name: /^Waist/ }).click();
	await expect(page.getByRole('region', { name: 'Waist' })).toBeVisible();
	// Arm wasn't measured again, so it has one point.
	await page.getByRole('button', { name: /^Arm \(left\)/ }).click();
	await expect(page.getByText('log it at another check-in')).toBeVisible();

	// Today's check-in syncs to the server with the measurements not taken as 0.
	await expect
		.poll(
			async () =>
				(await serverData(request)).measurements?.filter((m) => !m.deleted && m.weight_kg === 82.5).length
		)
		.toBe(1);
	const saved = (await serverData(request)).measurements!.find((m) => m.weight_kg === 82.5)!;
	expect(saved.chest_cm).toBe(0);
	expect(saved.arm_left_cm).toBe(0);

	// Logging again today edits that check-in instead of adding another.
	await page.getByRole('link', { name: 'Edit today' }).click();
	await expect(page.getByLabel('Weight (kg)')).toHaveValue('82.5');
	await page.getByLabel('Chest (cm)').fill('103');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('latest-chest_cm')).toHaveText('103 cm');
	await expect(page.getByRole('list', { name: 'Check-ins' }).getByRole('listitem')).toHaveCount(2);

	// Delete it again.
	await page.getByRole('list', { name: 'Check-ins' }).getByRole('link').first().click();
	await page.getByRole('button', { name: 'Delete check-in' }).click();
	await page
		.getByRole('dialog', { name: 'Delete check-in?' })
		.getByRole('button', { name: 'Delete', exact: true })
		.click();
	await expect(page.getByRole('list', { name: 'Check-ins' }).getByRole('listitem')).toHaveCount(1);
	await expect(page.getByTestId('latest-weight_kg')).toHaveText('84 kg');

	// Moving a check-in to a date that already has one merges it into that one, as the API does.
	await page.getByRole('link', { name: 'Log' }).click();
	await page.getByLabel('Chest (cm)').fill('100');
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByRole('link', { name: 'Edit today' }).click();
	await page.getByLabel('Check-in date').fill('2026-01-07');
	await expect(page.getByText('This date already has a check-in')).toBeVisible();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('latest-chest_cm')).toHaveText('100 cm');
	await expect(page.getByRole('list', { name: 'Check-ins' }).getByRole('listitem')).toHaveCount(1);
	await expect
		.poll(async () => (await serverData(request)).measurements?.find((m) => !m.deleted && m.chest_cm === 100))
		.toMatchObject({ date: '2026-01-07', weight_kg: 84, waist_cm: 86, arm_left_cm: 35 });
});
