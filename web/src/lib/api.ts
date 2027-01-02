/**
 * POST to our API. Null when Cloudflare Access answered instead (a redirect, 401/403 or its
 * HTML login page): the login has expired. Throws when the server can't be reached.
 */
export async function apiPost(path: string, body?: unknown): Promise<Response | null> {
	const res = await fetch(path, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body),
		redirect: 'manual',
		cache: 'no-store'
	});
	const fromAccess =
		res.type === 'opaqueredirect' ||
		res.status === 401 ||
		res.status === 403 ||
		!(res.headers.get('content-type') ?? '').includes('application/json');
	return fromAccess ? null : res;
}
