import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-auto';
import nodeAdapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
	// Toast UI ships DOMPurify inside its ESM bundle, so a dependency override
	// alone does not update the sanitizer actually used by the editor. Fail the
	// build if its expected sanitizer marker changes and needs review.
	plugins: [{
		name: 'p01-toast-sanitizer',
		enforce: 'pre',
		transform(code, id) {
			if (!/[/\\]@toast-ui[/\\]editor[/\\]dist[/\\]esm[/\\]index\.js(?:\?.*)?$/.test(id)) return;
			const original = 'var purify = createDOMPurify();';
			if (code.split(original).length !== 2) throw new Error('Toast UI sanitizer bundle changed; review security patch');
			return { code: `import p01DOMPurify from 'dompurify';\n${code.replace(original, 'var purify = p01DOMPurify;')}`, map: null };
		}
	}, tailwindcss(), sveltekit({
		preprocess: vitePreprocess(),
		// ADAPTER=node builds the standalone server used by the Dockerfile.
		adapter: process.env.ADAPTER === 'node' ? nodeAdapter() : adapter()
	})],
	optimizeDeps: { exclude: ['@toast-ui/editor'] },

});
