import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getAdminGrants, createAdminGrant } from '#lib/server/academyClient.js';
import { requireAdminAcademyAuth } from '#lib/server/academyAuth.js';
import { createGrantSchema } from '#lib/server/academyValidation.js';
import { createApiClient } from '#lib/api.js';

export const GET: RequestHandler = async ({ url, locals }) => {
	const auth = requireAdminAcademyAuth(locals);
	if (!auth.ok) return auth.response;

	const userId = url.searchParams.get('userId') || undefined;
	const scopeId = url.searchParams.get('scopeId') || undefined;

	const res = await getAdminGrants({ userId, scopeId }, auth.accessToken);
	if (!res.ok) {
		return json(
			{ error: res.error, message: res.message },
			{ status: res.status, headers: { 'cache-control': 'no-store' } }
		);
	}

	return json(res.data, { status: 200, headers: { 'cache-control': 'no-store' } });
};

export const POST: RequestHandler = async ({ request, locals, fetch }) => {
	const auth = requireAdminAcademyAuth(locals);
	if (!auth.ok) return auth.response;

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json(
			{ error: 'INVALID_JSON', message: 'Format JSON permintaan tidak valid.' },
			{ status: 400, headers: { 'cache-control': 'no-store' } }
		);
	}

	const parsed = createGrantSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{
				error: 'VALIDATION_ERROR',
				message: 'Data hak akses (grant) tidak valid.',
				issues: parsed.error.issues
			},
			{ status: 400, headers: { 'cache-control': 'no-store' } }
		);
	}

	const reject = (status: number, error: string, message: string) =>
		json({ error, message }, { status, headers: { 'cache-control': 'no-store' } });

	if (parsed.data.state === 'active') {
		// Early, friendly refusal. The API enforces eligibility and overlap rules itself.
		const client = createApiClient({ fetch, accessToken: auth.accessToken });
		const user = await client
			.GET('/users/{id}', { params: { path: { id: parsed.data.userId } } })
			.catch(() => null);
		if (user?.response.status === 404) {
			return reject(404, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan.');
		}
		if (!user?.data) {
			return reject(502, 'USER_CHECK_FAILED', 'Status pengguna belum dapat diverifikasi. Coba lagi.');
		}
		if (user.data.status !== 'active') {
			return reject(422, 'USER_INELIGIBLE', 'Akun pengguna tidak aktif sehingga tidak dapat diberi akses.');
		}
	}

	const res = await createAdminGrant(parsed.data, auth.accessToken);
	if (!res.ok) {
		return json(
			{ error: res.error, message: res.message, details: res.details },
			{ status: res.status, headers: { 'cache-control': 'no-store' } }
		);
	}

	return json(res.data, { status: 201, headers: { 'cache-control': 'no-store' } });
};
