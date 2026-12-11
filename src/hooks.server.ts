import { PUBLIC_CS_API_URL } from '$app/env/public';
import { BODY_SIZE_LIMIT } from '$app/env/private';
import { REQUEST_TOO_LARGE_MESSAGE } from '#lib/upload-limits.js';
import { redirect } from '@sveltejs/kit';
import type { Handle, HandleFetch } from '@sveltejs/kit/hooks';
import { createApiClient } from '#lib/api.js';
import { ADMIN_ROLES, getRolePermissions } from '#lib/permissions.js';
import { acquireUploadSlot, GATED_BODY_BYTES, UPLOAD_BUSY_MESSAGE } from '#lib/server/uploadGate.js';

function isTokenExpiring(token: string) {
	try {
		const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as {
			exp?: number;
		};
		return typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now() + 30_000;
	} catch {
		return true;
	}
}

export const handleFetch: HandleFetch = async ({ event, request, fetch }) => {
	const apiUrl = PUBLIC_CS_API_URL;
	if (apiUrl && request.url.startsWith(apiUrl)) {
		const headers = new Headers(request.headers);
		try {
			const clientAddress = event.getClientAddress();
			headers.set('Forwarded', `for="${clientAddress.replace(/["\\]/g, '')}"`);
		} catch {
			// Some local adapters do not expose a client address.
		}
		request = new Request(request, { headers });
	}

	return fetch(request);
};

export const handle: Handle = async ({ event, resolve }) => {
	const resolveWithBoundedHeaders = async () => {
		const response = await resolve(event);
		// SvelteKit's Link preload hints can exceed the deployed proxy's default
		// upstream header buffer and cause a 502. Stylesheets remain in the HTML;
		// JavaScript loads normally, without these early preload hints.
		if (response.headers.get('content-type')?.startsWith('text/html')) {
			response.headers.delete('link');
		}
		return response;
	};
	// 1. CSRF Protection for state-changing HTTP methods
	if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(event.request.method)) {
		const origin = event.request.headers.get('origin');
		if (origin) {
			try {
				const originUrl = new URL(origin);
				if (originUrl.origin !== event.url.origin) {
					return new Response(
						JSON.stringify({
							error: 'CSRF_REJECTED',
							message: 'Permintaan ditolak: header origin tidak cocok dengan domain aplikasi.'
						}),
						{
							status: 403,
							headers: {
								'cache-control': 'no-store',
								'content-type': 'application/json; charset=utf-8'
							}
						}
					);
				}
			} catch {
				return new Response(
					JSON.stringify({
						error: 'CSRF_REJECTED',
						message: 'Permintaan ditolak: format origin tidak valid.'
					}),
					{
						status: 403,
						headers: {
							'cache-control': 'no-store',
							'content-type': 'application/json; charset=utf-8'
						}
					}
				);
			}
		}
	}

	if (event.url.pathname === '/api/health') return resolveWithBoundedHeaders();

	let accessToken = event.cookies.get('access_token');
	const refreshToken = event.cookies.get('refresh_token');
	const isAuthRoute =
		event.url.pathname.startsWith('/login') ||
		event.url.pathname.startsWith('/signup') ||
		event.url.pathname.startsWith('/reset-password') ||
		event.url.pathname.startsWith('/verify');

	// Applies to SSR, navigation data, actions, errors and auth redirects.
	if (accessToken || refreshToken || isAuthRoute) {
		event.setHeaders({ 'cache-control': 'private,no-store' });
	}

	const cookieOptions = {
		path: '/',
		httpOnly: true,
		sameSite: 'strict' as const,
		secure: process.env.NODE_ENV === 'production'
	};

	const clearAuthCookies = () => {
		accessToken = undefined;
		event.locals.accessToken = undefined;
		event.locals.user = undefined;
		event.cookies.delete('access_token', { path: '/' });
		event.cookies.delete('refresh_token', { path: '/' });
		event.cookies.delete('user_session', { path: '/' });
	};

	const tryRefresh = async (): Promise<string | null> => {
		if (!refreshToken) return null;
		const client = createApiClient({ fetch: event.fetch });
		const { data, error } = await client.POST('/auth/refresh', { body: { refreshToken } });
		if (!error && data?.accessToken) {
			accessToken = data.accessToken;
			event.cookies.set('access_token', accessToken, {
				...cookieOptions,
				maxAge: 60 * 15
			});
			event.cookies.set('refresh_token', refreshToken, {
				...cookieOptions,
				maxAge: 60 * 60 * 24 * 15
			});
			event.cookies.delete('user_session', { path: '/' });
			return accessToken;
		}
		clearAuthCookies();
		return null;
	};

	// 2. If access token is missing or expiring soon, but refresh token exists, refresh it
	if (refreshToken && (!accessToken || isTokenExpiring(accessToken))) {
		accessToken = (await tryRefresh()) ?? undefined;
	}

	// 3. Fetch current user if we have an access token
	if (accessToken) {
		let client = createApiClient({ fetch: event.fetch, accessToken });
		let { data } = await client.GET('/auth/me');

		// Fallback: if /auth/me failed (e.g. token expired/invalid) and we have a refreshToken, try refresh once
		if (!data && refreshToken) {
			const refreshedToken = await tryRefresh();
			if (refreshedToken) {
				accessToken = refreshedToken;
				client = createApiClient({ fetch: event.fetch, accessToken });
				const retry = await client.GET('/auth/me');
				data = retry.data;
			}
		}

		if (data) {
			event.locals.accessToken = accessToken;
			event.locals.user = {
				id: data.id,
				name: data.name,
				email: data.email,
				role: data.role,
				permissions: getRolePermissions(data.role),
				accessToken
			};
		} else {
			clearAuthCookies();
		}
	}

	// Only signed-in admins need large uploads; BODY_SIZE_LIMIT is raised for them,
	// so anonymous requests (login, reset password) keep the former 512 KiB ceiling.
	if (
		!event.locals.user &&
		['POST', 'PUT', 'DELETE', 'PATCH'].includes(event.request.method) &&
		(Number(event.request.headers.get('content-length') ?? 0) > 512 * 1024 ||
			event.request.headers.has('transfer-encoding'))
	) {
		// Do not wait for an untrusted sender to finish a body we will reject.
		// Closing the connection prevents unread bytes becoming a subsequent request.
		return new Response('Payload Too Large', { status: 413, headers: { connection: 'close' } });
	}

	// 4. Protect app routes
	if (!event.locals.user && !isAuthRoute) {
		if (!event.url.pathname.startsWith('/api')) {
			throw redirect(303, '/login');
		}
	}

	// 5. Only administrative roles may access the admin application
	if (event.locals.user && !ADMIN_ROLES.has(event.locals.user.role) && !isAuthRoute) {
		if (!event.url.pathname.startsWith('/api')) {
			throw redirect(303, '/login?pending=true');
		}
		return new Response(
			JSON.stringify({
				error: 'FORBIDDEN',
				message: 'Akses administrator diperlukan.'
			}),
			{
				status: 403,
				headers: {
					'cache-control': 'no-store',
					'content-type': 'application/json; charset=utf-8'
				}
			}
		);
	}

	// 6. Redirect logged-in administrative users away from auth routes
	if (event.locals.user && isAuthRoute && ADMIN_ROLES.has(event.locals.user.role)) {
		throw redirect(303, '/dashboard');
	}

	// Reject declared oversized bodies before formData() can cancel the adapter's
	// already-errored stream and reset the socket. Match adapter-node's byte units
	// and default; the adapter remains the streaming limit for chunked bodies.
	const configuredLimit = BODY_SIZE_LIMIT ?? '512K';
	const units = configuredLimit.match(/^([0-9]+(?:\.[0-9]+)?)([KMG]?)$/i);
	const bodyLimit = units
		? Number(units[1]) * 1024 ** ('KMG'.indexOf(units[2].toUpperCase()) + 1)
		: Number(configuredLimit);
	if (Number(event.request.headers.get('content-length') ?? 0) > bodyLimit) {
		return new Response(
			JSON.stringify({ type: 'error', error: { message: REQUEST_TOO_LARGE_MESSAGE }, success: false, message: REQUEST_TOO_LARGE_MESSAGE }),
			{ status: 413, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', connection: 'close' } }
		);
	}

	const uploading =
		['POST', 'PUT', 'PATCH'].includes(event.request.method) &&
		(Number(event.request.headers.get('content-length') ?? 0) > GATED_BODY_BYTES ||
			event.request.headers.has('transfer-encoding'));
	if (!uploading) return resolveWithBoundedHeaders();

	const release = await acquireUploadSlot(event.request.signal);
	if (!release) {
		// Do not drain: an overloaded or disconnected sender may never finish.
		// The response closes this connection, so unread bytes cannot be reused.
		// Readable by both `use:enhance` (type/error) and the editor upload (message).
		return new Response(
			JSON.stringify({
				type: 'error',
				status: 503,
				error: { message: UPLOAD_BUSY_MESSAGE },
				success: false,
				message: UPLOAD_BUSY_MESSAGE
			}),
			{
				status: 503,
				headers: {
					'cache-control': 'no-store',
					'content-type': 'application/json; charset=utf-8',
					'retry-after': '10',
					connection: 'close'
				}
			}
		);
	}
	try {
		return await resolveWithBoundedHeaders();
	} finally {
		release();
	}
};
