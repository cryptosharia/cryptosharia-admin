// Upload limits shared by the article editor and its server actions.
// Keep BODY_SIZE_LIMIT (Dockerfile) above the largest of these and below the edge
// proxy's client_max_body_size (20m).

/** Matches the API's storage limit (`MAX_FILE_SIZE`) for `POST /assets`. */
export const COVER_MAX_BYTES = 4 * 1024 * 1024;
/** Images inserted into the article body (`/api/imgbb`). */
export const EDITOR_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** The API accepts JSON bodies up to 1 MiB; this leaves room for the other post fields. */
export const ARTICLE_TEXT_MAX_BYTES = 1_000_000;

const IMAGE_TYPES = new Set([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
	'image/svg+xml',
	'image/avif'
]);

const KEPT = 'Konten yang telah Anda tulis tetap dipertahankan.';
const mb = (bytes: number) => `${bytes / 1024 / 1024} MB`;

export const REQUEST_TOO_LARGE_MESSAGE = `Ukuran gambar atau konten artikel melebihi batas yang diperbolehkan. Silakan perkecil ukuran gambar, kemudian coba kembali. ${KEPT}`;
export const SAVE_FAILED_MESSAGE = `Artikel belum tersimpan karena gangguan pada server atau jaringan. Jika sesi login berakhir, masuk kembali di tab baru. Periksa daftar artikel sebelum mencoba kembali. ${KEPT}`;

export function imageProblem(
	file: { size: number; type: string },
	maxBytes: number,
	label: string
): string | null {
	if (!IMAGE_TYPES.has(file.type)) {
		return `${label} harus berupa gambar PNG, JPG, WEBP, GIF, SVG, atau AVIF.`;
	}
	if (file.size > maxBytes) {
		return `${label} berukuran lebih dari ${mb(maxBytes)}. Silakan perkecil gambar, kemudian coba kembali. ${KEPT}`;
	}
	return null;
}

/** Returns an actionable message, or null when the article form is within limits. */
export function articleProblem(formData: FormData): string | null {
	const text = JSON.stringify([
		formData.get('title'),
		formData.get('excerpt'),
		formData.get('content')
	]);
	if (new TextEncoder().encode(text).length > ARTICLE_TEXT_MAX_BYTES) {
		return `Isi artikel terlalu besar. Jika ada gambar yang tertempel langsung di dalam teks, unggah lewat tombol gambar pada editor. ${KEPT}`;
	}
	const cover = formData.get('coverImage');
	if (cover instanceof File && cover.size > 0) {
		return imageProblem(cover, COVER_MAX_BYTES, 'Gambar sampul');
	}
	return null;
}
