import { error, json } from '@sveltejs/kit';
import { createApiClient } from '#lib/api.js';
import {
	EDITOR_IMAGE_MAX_BYTES,
	imageProblem,
	REQUEST_TOO_LARGE_MESSAGE
} from '#lib/upload-limits.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) throw error(401, 'Authentication required');
	let formData: FormData;
	try {
		formData = await request.formData();
	} catch {
		return json({ success: false, message: REQUEST_TOO_LARGE_MESSAGE }, { status: 413 });
	}
	const image = formData.get('image');

	if (!(image instanceof File)) {
		throw error(400, 'Image file is required');
	}

	const problem = imageProblem(image, EDITOR_IMAGE_MAX_BYTES, 'Gambar');
	if (problem) return json({ success: false, message: problem }, { status: 400 });

	const client = createApiClient({ fetch, accessToken: locals.user?.accessToken });
	const uploadForm = new FormData();
	uploadForm.append('file', image);

	console.log(`Uploading image to /imgbb: ${image.name} (${image.size} bytes)`);

	try {
		const res = await client.POST('/imgbb', {
			body: uploadForm,
			signal: AbortSignal.timeout(30_000)
		});
		if (res.error) {
			console.error('Failed to upload image:', res.error);
			return json(
				{ success: false, message: 'Failed to upload image' },
				{ status: res.response?.status || 500 }
			);
		}
		return json({ success: true, url: res.data?.url });
	} catch {
		return json({ success: false, message: 'Upload image failed or timed out' }, { status: 504 });
	}
};
