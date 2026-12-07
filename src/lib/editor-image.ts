import { toast } from 'svelte-sonner';
import { EDITOR_IMAGE_MAX_BYTES, imageProblem, REQUEST_TOO_LARGE_MESSAGE } from './upload-limits';

/** Toast UI `addImageBlobHook`: uploads the image, and inserts nothing if that fails. */
export async function uploadEditorImage(
	blob: Blob,
	callback: (url: string, altText: string) => void
) {
	const problem = imageProblem(blob, EDITOR_IMAGE_MAX_BYTES, 'Gambar');
	if (problem) {
		toast.error(problem);
		return;
	}

	const toastId = toast.loading('Uploading image...');
	const formData = new FormData();
	formData.append('image', blob, (blob as File).name || 'upload.png');
	try {
		const response = await fetch('/api/imgbb', { method: 'POST', body: formData });
		// A proxy may answer 413 with HTML, so the body is not guaranteed to be JSON.
		const res = await response.json().catch(() => null);
		if (res?.success && res.url) {
			const altText =
				(document.getElementById('toastuiAltTextInput') as HTMLInputElement | null)?.value || '';
			callback(res.url, altText);
			toast.success('Image uploaded successfully', { id: toastId });
		} else {
			toast.error(
				response.status === 413
					? REQUEST_TOO_LARGE_MESSAGE
					: res?.message || 'Failed to upload image',
				{ id: toastId }
			);
		}
	} catch (err) {
		console.error(err);
		toast.error('Network error while uploading image', { id: toastId });
	}
}
