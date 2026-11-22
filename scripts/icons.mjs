// Generates the app icons from the design in scripts/icon.svg: npm run icons
// Writes the favicon SVG and the PNGs in web/static (rendered with Playwright's Chromium).
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const source = readFileSync('scripts/icon.svg', 'utf8').trim();

/** rounded: transparent corners (favicon, manifest "any"); otherwise the full square (iOS, maskable). */
function svg(rounded) {
	if (!rounded) return source + '\n';
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<clipPath id="corners"><rect width="512" height="512" rx="112"/></clipPath>
<g clip-path="url(#corners)">${source.replace('<svg ', '<svg width="512" height="512" ')}</g>
</svg>
`;
}

const outputs = [
	{ file: 'web/static/icon-192.png', size: 192, rounded: true },
	{ file: 'web/static/icon-512.png', size: 512, rounded: true },
	{ file: 'web/static/icon-maskable-512.png', size: 512, rounded: false },
	{ file: 'web/static/apple-touch-icon.png', size: 180, rounded: false }
];

writeFileSync('web/src/lib/assets/favicon.svg', svg(true));

const browser = await chromium.launch();
try {
	for (const { file, size, rounded } of outputs) {
		const page = await browser.newPage({ viewport: { width: size, height: size } });
		const img = svg(rounded).replace('<svg ', `<svg width="${size}" height="${size}" `);
		await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${img}`);
		await page.screenshot({ path: file, omitBackground: rounded });
		await page.close();
		console.log(`wrote ${file}`);
	}
} finally {
	await browser.close();
}
