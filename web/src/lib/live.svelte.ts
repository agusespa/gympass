import { liveQuery } from 'dexie';
import { reportError } from './errors.ts';

export interface Live<T> {
	readonly current: T;
	/** There is a result to show, though it may be the one remembered from the last visit. */
	readonly loaded: boolean;
	/** `current` was read from the database by this screen; wait for it before acting on the value. */
	readonly fresh: boolean;
}

/**
 * The last result of each query that has a name, so going back to a screen shows it filled
 * from the first frame (and the browser can restore its scroll position) while the query
 * runs again. Kept only while the app is open; the least recently updated ones are dropped.
 */
const remembered = new Map<string, unknown>();
const MAX_REMEMBERED = 50;

function remember(name: string, value: unknown) {
	remembered.delete(name);
	remembered.set(name, value);
	if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
}

/** Drop a remembered result that was just made wrong by a change no open screen is watching. */
export function forget(name: string) {
	remembered.delete(name);
}

/**
 * Reactive wrapper around a Dexie live query. `key`, when given, is read
 * reactively; the query re-runs when it changes or when the underlying
 * tables change. `name` remembers the result between visits: use the same name only for
 * the same query, and none for a form that copies the value into its fields.
 */
export function live<T>(query: () => Promise<T>, initial: T, name?: string): Live<T>;
export function live<K, T>(
	key: () => K,
	query: (k: K) => Promise<T>,
	initial: T,
	name?: (k: K) => string | undefined
): Live<T>;
export function live<K, T>(
	...args:
		[() => Promise<T>, T, string?] | [() => K, (k: K) => Promise<T>, T, ((k: K) => string | undefined)?]
): Live<T> {
	type Keyed = [() => K, (k: K) => Promise<T>, T, ((k: K) => string | undefined)?];
	const [key, query, initial, nameOf] = (
		typeof args[1] === 'function' ? args : [() => undefined, args[0], args[1], () => args[2]]
	) as Keyed;
	const firstName = nameOf?.(key());
	const known = firstName !== undefined && remembered.has(firstName);
	let value = $state<T>(known ? (remembered.get(firstName) as T) : initial);
	let loaded = $state(known);
	let fresh = $state(false);
	$effect(() => {
		const k = key();
		const name = nameOf?.(k);
		fresh = false;
		if (name !== undefined && name !== firstName && remembered.has(name)) {
			value = remembered.get(name) as T;
			loaded = true;
		}
		const sub = liveQuery(() => query(k)).subscribe({
			next: (v) => {
				if (name !== undefined) remember(name, v);
				value = v;
				loaded = true;
				fresh = true;
			},
			error: reportError
		});
		return () => sub.unsubscribe();
	});
	return {
		get current() {
			return value;
		},
		get loaded() {
			return loaded;
		},
		get fresh() {
			return fresh;
		}
	};
}
