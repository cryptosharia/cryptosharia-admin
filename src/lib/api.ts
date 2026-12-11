import createClient from 'openapi-fetch';
import type { paths } from '#lib/api-types.js';
import { PUBLIC_CS_API_URL } from '$app/env/public';
import { CS_API_KEY } from '$app/env/private';

export const API_BASE_URL = (
	PUBLIC_CS_API_URL || 'https://api.cryptosharia.id'
).replace(/\/$/, '');

/**
 * Factory untuk membuat API Client.
 */
export const createApiClient = (
	options: {
		fetch?: typeof fetch;
		apiKey?: string;
		accessToken?: string;
	} = {}
) => {
	const headers: Record<string, string> = {};

	// Gunakan apiKey dari options, atau fallback ke CS_API_KEY dari .env
	const apiKey = options.apiKey || CS_API_KEY;
	if (apiKey) headers['Api-Key'] = apiKey;

	if (options.accessToken) headers['Authorization'] = `Bearer ${options.accessToken}`;

	return createClient<paths>({
		baseUrl: API_BASE_URL,
		fetch: options.fetch,
		headers
	});
};
