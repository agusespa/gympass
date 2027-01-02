import { expect, test } from './helpers';

// page.route can't see requests that pass through a service worker.
test.use({ serviceWorkers: 'block' });

const failure = (id: string, name: string) => ({
	workout_id: id,
	name,
	failed_at: 1_700_000_000_000,
	error: '502 Bad Gateway'
});

test('a webhook the server gave up on shows a toast once, until closed, with Retry', async ({ page }) => {
	let failures = [failure('w1', 'Push')];
	let retried = 0;
	await page.route('**/api/sync', async (route) => {
		const res = await route.fetch();
		const body = await res.json();
		await route.fulfill({ response: res, json: { ...body, webhook_failures: failures } });
	});
	await page.route('**/api/webhook/retry', async (route) => {
		retried++;
		failures = [];
		await route.fulfill({ json: { retried: 1 } });
	});

	await page.clock.install();
	await page.goto('/');
	const toast = page.getByRole('status');
	await expect(toast).toContainText(`Couldn't send "Push" to the webhook: 502 Bad Gateway`);

	// Stays up until closed.
	await page.clock.runFor(30_000);
	await expect(toast).toContainText('"Push"');
	await page.clock.resume(); // let the closing animation run
	await toast.getByRole('button', { name: 'Close' }).click();
	await expect(toast).toHaveCount(0);

	// Already shown: after a reload only the new failure is reported.
	failures = [failure('w1', 'Push'), failure('w2', 'Pull')];
	await page.reload();
	await expect(toast).toContainText(`Couldn't send "Pull" to the webhook: 502 Bad Gateway`);

	await toast.getByRole('button', { name: 'Retry' }).click();
	await expect(toast).toHaveText('Sending to the webhook again.');
	expect(retried).toBe(1);
});

test("Retry doesn't claim success when the login has expired", async ({ page }) => {
	await page.route('**/api/sync', async (route) => {
		const res = await route.fetch();
		await route.fulfill({
			response: res,
			json: { ...(await res.json()), webhook_failures: [failure('w1', 'Push')] }
		});
	});
	// Cloudflare Access answers with its login page, as a success.
	await page.route('**/api/webhook/retry', (route) =>
		route.fulfill({ status: 200, contentType: 'text/html', body: '<html>Sign in</html>' })
	);

	await page.goto('/');
	const toast = page.getByRole('status');
	await toast.getByRole('button', { name: 'Retry' }).click();
	await expect(toast).toContainText('Something went wrong');
});
