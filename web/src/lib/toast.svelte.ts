/**
 * One short message at a time at the bottom of the screen, with an optional action (e.g. Undo).
 * Most go away by themselves. A sticky one (an error you shouldn't miss) stays until closed;
 * a passing toast shown over it hides it only for a moment.
 */
export interface Toast {
	message: string;
	action?: { label: string; run: () => unknown };
	/** Stays until closed instead of going away after a few seconds. */
	sticky?: boolean;
}

const DURATION_MS = 5000;

export const toast = $state<{ current: Toast | null }>({ current: null });

let timer: ReturnType<typeof setTimeout> | undefined;
/** The sticky toast waiting to come back when the current one goes. */
let pinned: Toast | null = null;

export function showToast(t: Toast) {
	clearTimeout(timer);
	toast.current = t;
	// The state's own (proxied) copy, so dismissToast can tell it is the one showing.
	if (t.sticky) pinned = toast.current;
	else timer = setTimeout(dismissToast, DURATION_MS);
}

/** Close the current toast; a sticky one hidden behind it comes back. */
export function dismissToast() {
	clearTimeout(timer);
	if (toast.current === pinned) pinned = null;
	toast.current = pinned;
}

/** Run the current toast's action, dismissing the toast first. */
export function runToastAction() {
	const action = toast.current?.action;
	dismissToast();
	void action?.run();
}
