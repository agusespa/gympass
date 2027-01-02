/**
 * Attachment that calls `close` on a tap outside the element or on Escape, for menus that open
 * from it: `{@attach onDismiss(() => (open = false))}`.
 */
export function onDismiss(close: () => void) {
	return (node: HTMLElement) => {
		const click = (e: MouseEvent) => {
			if (!node.contains(e.target as Node)) close();
		};
		const keydown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') close();
		};
		addEventListener('click', click);
		addEventListener('keydown', keydown);
		return () => {
			removeEventListener('click', click);
			removeEventListener('keydown', keydown);
		};
	};
}
