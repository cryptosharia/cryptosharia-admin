<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import { Trash2, Save, ArrowLeft, CheckCircle2, ImageIcon, LoaderCircle } from 'lucide-svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		Card,
		CardContent,
		CardHeader,
		CardTitle,
		CardDescription
	} from '#lib/components/ui/card/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import TagSelector from '#lib/components/TagSelector.svelte';
	import ImageUpload from '#lib/components/ImageUpload.svelte';

	let { data, form } = $props();
	let token = $derived(data.token);
	let selectedTags = $state<string[]>([]);
	let isUpdating = $state(false);

	const enhanceUpdate: SubmitFunction = () => {
		isUpdating = true;

		return async ({ update }) => {
			try {
				// Keep entered values visible while the refreshed token data loads.
				await update({ reset: false });
			} finally {
				isUpdating = false;
			}
		};
	};

	$effect(() => {
		if (data.token) {
			selectedTags = data.token.tags?.map((t: any) => t.slug) ?? [];
		}
	});

	let editorContainer: HTMLElement;
	let editor: any;
	let content = $state('');
	let excerpt = $state('');

	// Keep updated when navigation changes
	$effect(() => {
		if (data.token) {
			const nextExcerpt = data.token.excerpt || '';
			const nextContent = data.token.content || '';
			excerpt = nextExcerpt;
			content = nextContent;
			if (editor && editor.getMarkdown() !== nextContent) {
				editor.setMarkdown(nextContent);
			}
		}
	});

	$effect(() => {
		const initEditor = async () => {
			const Editor = (await import('@toast-ui/editor')).default;
			await import('@toast-ui/editor/dist/toastui-editor.css');
			await import('@toast-ui/editor/dist/theme/toastui-editor-dark.css');

			editor = new Editor({
				el: editorContainer,
				height: '500px',
				initialEditType: 'markdown',
				previewStyle: 'vertical',
				theme: 'dark',
				initialValue: content,
				events: {
					change: () => {
						content = editor.getMarkdown();
					}
				},
				hooks: {
					addImageBlobHook: async (
						blob: Blob,
						callback: (url: string, altText: string) => void
					) => {
						const formData = new FormData();
						const fileName = (blob as File).name || 'upload.png';
						formData.append('image', blob, fileName);
						try {
							const response = await fetch('/api/imgbb', {
								method: 'POST',
								body: formData
							});
							const res = await response.json();
							if (res.success && res.url) {
								const altText =
									(document.getElementById('toastuiAltTextInput') as HTMLInputElement | null)
										?.value || '';
								callback(res.url, altText);
							} else {
								console.error('Failed to upload image', res);
							}
						} catch (err) {
							console.error(err);
						}
					}
				}
			});
		};

		if (typeof window !== 'undefined' && editorContainer && !editor) {
			initEditor();
		}

		return () => {
			if (editor) editor.destroy();
		};
	});
</script>

<div class="mx-auto max-w-5xl space-y-6">
	<div class="flex items-center justify-between">
		<div class="flex items-center gap-4">
			<Button href="/tokens" variant="outline" size="icon" class="rounded-full">
				<ArrowLeft size={18} />
			</Button>
			<div>
				<h1 class="text-3xl font-bold tracking-tight text-foreground">Edit Token</h1>
				<p class="text-muted-foreground">{token.name} ({token.ticker})</p>
			</div>
		</div>

		<form
			action="?/delete"
			method="POST"
			use:enhance
			onsubmit={(e) =>
				!confirm('Are you sure you want to delete this token? This cannot be undone.') &&
				e.preventDefault()}
		>
			<input type="hidden" name="id" value={token.id} />
			<Button
				type="submit"
				variant="ghost"
				size="icon"
				class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
			>
				<Trash2 size={20} />
			</Button>
		</form>
	</div>

	<form
		action="?/update"
		method="POST"
		enctype="multipart/form-data"
		use:enhance={enhanceUpdate}
		class="space-y-8"
	>
		<input type="hidden" name="id" value={token.id} />
		<div class="grid grid-cols-1 gap-8 lg:grid-cols-3">
			<!-- Main Editor -->
			<div class="space-y-6 lg:col-span-2">
				<Card>
					<CardHeader>
						<CardTitle>Token Information</CardTitle>
						<CardDescription>Update the token details and content.</CardDescription>
					</CardHeader>
					<CardContent class="space-y-6">
						<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
							<div class="space-y-2">
								<label for="name" class="text-sm leading-none font-medium">Name</label>
								<Input
									type="text"
									id="name"
									name="name"
									required
									minlength={1}
									maxlength={100}
									value={token.name}
									class="h-12 text-lg font-bold"
								/>
							</div>

							<div class="space-y-2">
								<label for="ticker" class="text-sm leading-none font-medium">Ticker Symbol</label>
								<Input
									type="text"
									id="ticker"
									name="ticker"
									required
									minlength={1}
									maxlength={20}
									value={token.ticker}
									class="h-12 text-lg font-bold"
								/>
							</div>
						</div>

						<div class="space-y-2">
							<label for="slug" class="text-sm leading-none font-medium">URL Slug</label>
							<div class="flex items-center">
								<div
									class="h-10 rounded-l-md border border-r-0 bg-muted px-3 py-2 text-sm text-muted-foreground"
								>
									/tokens/
								</div>
								<Input
									type="text"
									id="slug"
									name="slug"
									required
									minlength={1}
									maxlength={100}
									value={token.slug}
									class="h-10 rounded-l-none"
								/>
							</div>
						</div>

						<Separator />

						<div class="space-y-4">
							<div>
								<div class="space-y-2">
									<p class="text-sm leading-none font-medium">Tags</p>
									<TagSelector tags={data.tags} bind:selectedTags />
									<p class="text-xs text-muted-foreground">Select relevant tags for this token.</p>
									<input type="hidden" name="tags" value={selectedTags.join(',')} />
								</div>
								<div class="space-y-2">
									<label for="tradingviewSymbol" class="text-sm leading-none font-medium"
										>TradingView Symbol</label
									>
									<Input
										type="text"
										id="tradingviewSymbol"
										name="tradingviewSymbol"
										maxlength={64}
										placeholder="e.g. BINANCE:BTCUSDT"
										value={token.tradingviewSymbol || ''}
									/>
								</div>
							</div>

							<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
								<div class="space-y-2">
									<label for="website" class="text-sm leading-none font-medium">Website</label>
									<Input
										type="url"
										id="website"
										name="website"
										placeholder="https://..."
										value={token.website || ''}
									/>
								</div>
							</div>

							<div class="space-y-2">
								<label for="excerpt" class="text-sm leading-none font-medium">Excerpt</label>
								<Textarea
									id="excerpt"
									name="excerpt"
									rows={3}
									required
									minlength={1}
									class="resize-none"
									bind:value={excerpt}
								/>
							</div>

							<div class="space-y-2">
								<label for="content" class="text-sm leading-none font-medium"
									>Body Content (Markdown)</label
								>
								<div bind:this={editorContainer}></div>
								<input type="hidden" name="content" bind:value={content} />
							</div>
						</div>
					</CardContent>
				</Card>
			</div>

			<!-- Sidebar Settings -->
			<div class="space-y-6">
				<Card>
					<CardHeader>
						<CardTitle class="flex items-center gap-2 text-primary">
							<Save size={18} />
							Settings
						</CardTitle>
					</CardHeader>
					<CardContent class="space-y-6">
						<div class="space-y-4">
							<div class="space-y-2">
								<label
									for="status"
									class="text-[10px] font-bold tracking-wider text-muted-foreground uppercase"
									>Status</label
								>
								<select
									id="status"
									name="status"
									required
									value={token.status}
									class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
								>
									<option value="draft">Draft</option>
									<option value="published">Published</option>
									<option value="archived">Archived</option>
								</select>
							</div>

							<div class="space-y-2">
								<label
									for="shariaStatus"
									class="text-[10px] font-bold tracking-wider text-muted-foreground uppercase"
									>Sharia Status</label
								>
								<select
									id="shariaStatus"
									name="shariaStatus"
									required
									value={token.shariaStatus}
									class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
								>
									<option value="halal">Halal</option>
									<option value="haram">Haram</option>
									<option value="syubhat">Syubhat</option>
								</select>
							</div>
						</div>

						<Separator />

						{#if isUpdating}
							<div class="space-y-2" role="status" aria-live="polite">
								<div
									class="h-1.5 w-full overflow-hidden rounded-full bg-muted"
									role="progressbar"
									aria-label="Saving token changes"
									aria-valuetext="Saving token changes"
								>
									<div class="indeterminate-progress h-full w-2/5 rounded-full bg-primary"></div>
								</div>
								<p class="text-xs text-muted-foreground">Saving token changes…</p>
							</div>
						{/if}

						<Button type="submit" disabled={isUpdating} class="h-12 w-full gap-2 font-bold">
							{#if isUpdating}
								<LoaderCircle size={20} class="animate-spin" />
								Saving Token…
							{:else}
								<Save size={20} />
								Update Token
							{/if}
						</Button>

						{#if form?.message && !form?.success}
							<div
								class="animate-in fade-in slide-in-from-top-2 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm font-medium text-destructive"
							>
								{form.message}
							</div>
						{/if}
						{#if form?.success}
							<div
								class="animate-in fade-in slide-in-from-top-2 rounded-md border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm font-medium text-emerald-600 dark:text-emerald-400"
							>
								<div class="flex items-center gap-2">
									<CheckCircle2 size={16} />
									Token updated successfully!
								</div>
							</div>
						{/if}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle class="flex items-center gap-2 text-foreground/80">
							<ImageIcon size={18} />
							Media
						</CardTitle>
					</CardHeader>
					<CardContent>
						<ImageUpload
							name="logoImage"
							label="Logo"
							currentUrl={token.logoUrl ?? null}
							aspectRatio="square"
						/>
					</CardContent>
				</Card>
			</div>
		</div>
	</form>
</div>

<style>
	.indeterminate-progress {
		animation: token-progress 1.2s ease-in-out infinite alternate;
	}

	@keyframes token-progress {
		from {
			transform: translateX(-110%);
		}
		to {
			transform: translateX(250%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.indeterminate-progress {
			animation: none;
		}
	}
</style>
