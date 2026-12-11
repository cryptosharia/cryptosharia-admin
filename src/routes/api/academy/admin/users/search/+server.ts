import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireAdminAcademyAuth } from '#lib/server/academyAuth.js';
import { createApiClient } from '#lib/api.js';
import { GRANT_ELIGIBLE_ROLES } from '#lib/server/grantPolicy.js';

export const GET: RequestHandler = async ({ url, locals, fetch }) => {
	const auth = requireAdminAcademyAuth(locals);
	if (!auth.ok) return auth.response;

	const search = url.searchParams.get('q')?.trim() || '';
	const limit = Math.min(Math.max(Math.trunc(Number(url.searchParams.get('limit'))) || 10, 1), 50);

	const client = createApiClient({
		fetch,
		accessToken: auth.accessToken
	});

	try {
		const query: Record<string, unknown> = {
			limit,
			roles: [...GRANT_ELIGIBLE_ROLES],
			statuses: ['active']
		};
		if (search) {
			query.search = search;
		}

		const { data, error } = await client.GET('/users', {
			params: { query: query as any }
		});

		if (error) {
			return json(
				{ error: 'FETCH_USERS_FAILED', message: 'Gagal mengambil data pengguna.' },
				{ status: 502, headers: { 'cache-control': 'no-store' } }
			);
		}

		const students = (data || []).map((u) => ({
			id: u.id,
			name: u.name,
			email: u.email,
			role: u.role,
			avatarUrl: u.avatar?.url
		}));

		return json(students, {
			headers: { 'cache-control': 'private, no-cache' }
		});
	} catch (err) {
		return json(
			{ error: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server saat mencari pengguna.' },
			{ status: 500, headers: { 'cache-control': 'no-store' } }
		);
	}
};
