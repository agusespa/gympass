/** The Appearance setting. It belongs to this phone, so it lives in localStorage rather than syncing. */
export type Theme = 'system' | 'light' | 'dark';

// The inline script in app.html reads this key and listens for this event.
const KEY = 'theme';
const EVENT = 'themechange';

export function getTheme(): Theme {
	try {
		const pick = localStorage.getItem(KEY);
		return pick === 'light' || pick === 'dark' ? pick : 'system';
	} catch {
		return 'system';
	}
}

export function setTheme(theme: Theme) {
	try {
		if (theme === 'system') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, theme);
	} catch {
		// Storage blocked: nothing to save, so the app keeps following the system.
	}
	dispatchEvent(new Event(EVENT));
}
