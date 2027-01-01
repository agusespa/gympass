import { expect, openApp, test } from './helpers';

test('going back shows the screen filled at once, where it was scrolled to', async ({ page, request }) => {
	const now = Date.now();
	const routines = Array.from({ length: 20 }, (_, i) => ({
		id: crypto.randomUUID(),
		name: `Routine ${String(i + 1).padStart(2, '0')}`,
		split: '',
		split_name: '',
		updated_at: now,
		deleted: false
	}));
	const res = await request.post('/api/sync', { data: { cursor: 0, changes: { routines } } });
	expect(res.ok()).toBe(true);

	await openApp(page);
	const row = page.getByRole('link', { name: /Routine 18/ });
	await row.scrollIntoViewIfNeeded();
	const scrolled = await page.evaluate(() => scrollY);
	expect(scrolled).toBeGreaterThan(100);
	await row.click();
	await expect(page.getByLabel('Routine name')).toHaveValue('Routine 18');

	// Observers run before any database read can answer, so this counts the rows the screen
	// was first drawn with.
	await page.evaluate(() => {
		new MutationObserver((_, observer) => {
			if (!document.querySelector('h1.large-title')) return;
			observer.disconnect();
			document.documentElement.dataset.firstRows = String(document.querySelectorAll('ul.routines li').length);
		}).observe(document.body, { childList: true, subtree: true });
	});
	await page.goBack();
	await expect(page).toHaveURL('/');
	await expect(page.locator('html')).toHaveAttribute('data-first-rows', '20');
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(scrolled);
});

test('going back to Profile keeps the day picked on the calendar', async ({ page, request }) => {
	const now = Date.now();
	// The middle of last month, so the month has to be kept too.
	const d = new Date();
	d.setMonth(d.getMonth() - 1, 15);
	const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15`;
	const workouts = Array.from({ length: 6 }, (_, i) => ({
		id: crypto.randomUUID(),
		name: `Session ${i + 1}`,
		date,
		started_at: now,
		finished_at: now,
		updated_at: now,
		deleted: false
	}));
	const res = await request.post('/api/sync', { data: { cursor: 0, changes: { workouts } } });
	expect(res.ok()).toBe(true);

	await openApp(page, '/profile');
	await page.getByRole('button', { name: 'Previous month' }).click();
	const day = page.locator(`[data-date="${date}"]`);
	await day.click();
	const session = page.getByRole('link', { name: 'Session 6' });
	await expect(session).toBeVisible();
	const scrolled = 300;
	await page.evaluate((y) => scrollTo(0, y), scrolled);
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(scrolled);
	// Not click(), which may scroll the page first.
	await session.dispatchEvent('click');
	await expect(page.getByRole('heading', { name: 'Session 6' })).toBeVisible();

	await page.getByRole('button', { name: 'Back' }).click();
	await expect(day).toHaveAttribute('aria-pressed', 'true');
	await expect(session).toBeVisible();
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(scrolled);

	// Opened anew from its tab, it starts at today.
	await page.getByRole('link', { name: 'Workout', exact: true }).click();
	await expect(page).toHaveURL('/');
	await page.getByRole('link', { name: 'Profile' }).click();
	await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
});

test('the tab slide plays for a tap, not for going back', async ({ page }) => {
	await page.addInitScript(() => {
		const start = document.startViewTransition?.bind(document);
		if (!start) return;
		document.startViewTransition = ((update: () => Promise<void>) => {
			const root = document.documentElement;
			root.dataset.slides = String(Number(root.dataset.slides ?? 0) + 1);
			return start(update);
		}) as typeof document.startViewTransition;
	});
	await openApp(page);
	await page.getByRole('link', { name: 'Profile' }).click();
	await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-slides', '1');

	await page.goBack();
	await expect(page.getByRole('button', { name: 'Start empty workout' })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-slides', '1');
});
