import { addDays } from './dates.ts';
import type { Measurement, SettingsValues } from './db.ts';
import { longDate } from './format.ts';

/** Measurements older than this many days are due again. */
const MEASURE_EVERY_DAYS = 30;

export interface Reminder {
	title: string;
	detail: string;
	/** Where to act on it. */
	href: string;
}

/** What the profile asks the user to do; the Profile tab has a dot while there is any. checkIns are oldest first. */
export function dueReminders(settings: SettingsValues, checkIns: Measurement[], today: string): Reminder[] {
	const out: Reminder[] = [];
	const last = checkIns.at(-1)?.date;
	if (settings.remind_measurements && (!last || last < addDays(today, -MEASURE_EVERY_DAYS))) {
		out.push({
			title: last ? 'Update your measurements' : 'Log your measurements',
			detail: last ? `Last check-in ${longDate(last)}` : 'No check-ins yet',
			href: '/profile/body/new'
		});
	}
	// Always asked for, unlike the measurements: they only need filling in once.
	const missing = [!settings.height_cm && 'height', !settings.birthday && 'birthday'].filter(Boolean);
	if (missing.length > 0) {
		out.push({
			title: `Add your ${missing.join(' and ')}`,
			detail: 'Not filled in yet',
			href: '/profile/settings'
		});
	}
	return out;
}
