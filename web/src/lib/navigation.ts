import { goto } from '$app/navigation';

/** Go back a screen, or to `fallback` when the app was opened here and there is nothing to go back to. */
export function goBack(fallback: string) {
	if (history.length > 1) history.back();
	else void goto(fallback);
}
