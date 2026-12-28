// Stored in the API's existing attachmentRefs (string[]) as "Judul | https://...".
// Academy parses the same format in cryptosharia-learning src/lib/lessonMaterials.ts.

export function formatLessonMaterial(title: string, link: string): string | null {
	const name = title.replace(/[|\s]+/g, ' ').trim();
	let url: URL;
	try {
		url = new URL(link.trim());
	} catch {
		return null;
	}
	if (!name || url.protocol !== 'https:' || url.username || url.password) return null;
	return `${name} | ${url.href}`;
}

export function splitLessonMaterial(ref: string): { title: string; link: string } {
	const at = ref.lastIndexOf(' | ');
	return at === -1
		? { title: 'Materi', link: ref }
		: { title: ref.slice(0, at), link: ref.slice(at + 3) };
}
