import { createApiClient } from '#lib/api.js';
import { uploadAsset } from '#lib/server/assets.js';
import { loadAllTags } from '#lib/server/tags.js';
import { articleProblem, REQUEST_TOO_LARGE_MESSAGE } from '#lib/upload-limits.js';
import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, locals }) => {
	return { tags: await loadAllTags(fetch, locals.user?.accessToken) };
};

export const actions = {
	default: async ({ request, fetch, locals }) => {
		let formData: FormData;
		try {
			formData = await request.formData();
		} catch {
			// The adapter aborts the body stream once BODY_SIZE_LIMIT is exceeded.
			return fail(413, { message: REQUEST_TOO_LARGE_MESSAGE });
		}
		const client = createApiClient({
			fetch,
			accessToken: locals.user?.accessToken
		});

		const title = formData.get('title') as string;
		const slug = formData.get('slug') as string;
		const section = formData.get('section') as string;
		const status = formData.get('status') as 'draft' | 'published' | 'archived';
		const excerpt = (formData.get('excerpt') as string) || '';
		const content = (formData.get('content') as string) || '';
		const type = formData.get('type') as string;
		const eventDateStr = formData.get('eventDate') as string;
		const eventDate = eventDateStr ? new Date(eventDateStr).toISOString() : null;
		const externalLink = (formData.get('externalLink') as string) || null;
		const coverImageFile = formData.get('coverImage') as File | null;

		const isFeatured = formData.get('isFeatured') === 'on';
		const tagsStr = formData.get('tags') as string;
		const tags = tagsStr
			? tagsStr
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean)
			: [];

		if (!title || !slug || !section || !type || !excerpt || !content) {
			return fail(400, {
				missing: true,
				message: 'Title, slug, section, type, excerpt, and content are required.'
			});
		}

		const problem = articleProblem(formData);
		if (problem) return fail(400, { message: problem });

		let coverImageId: string;

		try {
			if (!coverImageFile || coverImageFile.size === 0) {
				return fail(400, { message: 'Cover Image is required' });
			}

			// 1. Upload the image first
			const uploadedAsset = await uploadAsset(
				fetch,
				coverImageFile,
				locals.user?.accessToken
			);
			coverImageId = uploadedAsset.id;

			// 2. Create the post
			const { data, error } = await client.POST('/posts', {
				body: {
					title,
					slug,
					section: section as 'news' | 'education' | 'research' | 'activity',
					type: type as 'article' | 'webinar' | 'video' | 'headline',
					status: status || 'draft',
					coverImageId,
					isFeatured,
					eventDate,
					externalLink,
					tags,
					excerpt,
					content
				}
			});

			if (error || !data) {
				console.error('API Error:', error || data);
				return fail(400, { message: 'Failed to create post via API' });
			}
		} catch (error: any) {
			console.error('Error creating post:', error);
			if (error instanceof Response) throw error; // handle redirect if thrown inside try
			return fail(500, { message: error.message || 'Failed to create post.' });
		}

		throw redirect(303, '/posts');
	}
} satisfies Actions;
