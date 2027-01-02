import { defineConfig, devices } from '@playwright/test';

// Override when something else already uses it, e.g. another checkout.
const PORT = Number(process.env.PORT ?? 8181);

export default defineConfig({
	testDir: 'e2e',
	// Tests share one server database, so run them one at a time.
	workers: 1,
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
	use: {
		baseURL: `http://localhost:${PORT}`,
		...devices['iPhone 13'],
		// iPhone preset defaults to WebKit; run it in Chromium (what CI installs).
		browserName: 'chromium',
		trace: 'retain-on-failure'
	},
	webServer: {
		command: './scripts/e2e-server.sh',
		url: `http://localhost:${PORT}/`,
		env: { PORT: String(PORT) },
		reuseExistingServer: false,
		timeout: 120_000
	}
});
