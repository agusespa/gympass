/**
 * The server sends finished workouts to a webhook in the background and gives
 * up after a few failed tries. Sync reports those failures; this shows each one
 * once, in a toast that stays until closed, with a Retry that queues them all again.
 */
import { db } from './db';
import { showToast } from './toast.svelte.ts';

/** A workout the webhook gave up sending, from the sync response. */
export interface WebhookFailure {
	workout_id: string;
	name: string;
	/** ms */
	failed_at: number;
	error: string;
}

/** Meta key holding the failures already shown, so each toast appears once. */
const SHOWN_KEY = 'webhook_failures_shown';

const failureKey = (f: WebhookFailure) => `${f.workout_id}@${f.failed_at}`;

export async function reportWebhookFailures(failures: WebhookFailure[]): Promise<void> {
	const shown = new Set((await db.meta.get(SHOWN_KEY))?.value as string[] | undefined);
	const fresh = failures.filter((f) => !shown.has(failureKey(f)));
	// Only keep the current ones: a failure that was retried is gone from the list.
	await db.meta.put({ key: SHOWN_KEY, value: failures.map(failureKey) });
	if (fresh.length === 0) return;
	const f = fresh[0];
	showToast({
		message:
			fresh.length === 1
				? `Couldn't send ${f.name ? `"${f.name}"` : 'a workout'} to the webhook: ${f.error}`
				: `Couldn't send ${fresh.length} workouts to the webhook: ${f.error}`,
		action: { label: 'Retry', run: retryWebhooks },
		sticky: true
	});
}

async function retryWebhooks(): Promise<void> {
	const res = await fetch('/api/webhook/retry', {
		method: 'POST',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		redirect: 'manual',
		cache: 'no-store'
	});
	if (!res.ok) throw new Error(`webhook retry failed (${res.status || 'login expired'})`);
	showToast({ message: 'Sending to the webhook again.' });
}
