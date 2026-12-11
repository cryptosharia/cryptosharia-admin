<script lang="ts">
	import type { PageProps } from './$types';
	import { enhance } from '$app/forms';
	import { Loader2, ArrowRight, CheckCircle2, ArrowLeft } from 'lucide-svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';

	let { form }: PageProps = $props();
	let loading = $state(false);
</script>

<div class="mb-4">
	<Button
		variant="ghost"
		href="/login"
		class="gap-2 text-sm text-muted-foreground hover:text-foreground"
	>
		<ArrowLeft size={16} />
		Back to Login
	</Button>
</div>

{#if form?.success}
	<div class="animate-in fade-in zoom-in-95 space-y-3 py-6 text-center duration-300">
		<div
			class="mb-2 inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500"
		>
			<CheckCircle2 size={32} />
		</div>
		<h2 class="text-xl font-bold text-foreground">Periksa Email Anda</h2>
		<p class="mx-auto max-w-xs text-sm text-muted-foreground">
			Jika email tersebut terdaftar, tautan untuk mengatur ulang kata sandi telah dikirim.
		</p>
		<Button href="/login" variant="outline" class="mt-2">Kembali ke login</Button>
	</div>
{:else}
	<div class="mb-6 space-y-1 text-center">
		<h2 class="text-xl font-bold text-foreground">Lupa kata sandi?</h2>
		<p class="text-sm text-muted-foreground">Masukkan email untuk menerima tautan reset.</p>
	</div>

	<form
		method="POST"
		action="?/requestReset"
		use:enhance={() => {
			loading = true;
			return async ({ update }) => {
				loading = false;
				update();
			};
		}}
		class="space-y-4"
	>
		<div class="space-y-2">
			<label for="email" class="text-sm leading-none font-medium">Email</label>
			<Input
				type="email"
				id="email"
				name="email"
				required
				maxlength={255}
				autocomplete="email"
				placeholder="your@email.com"
				class="h-12"
			/>
		</div>

		{#if form?.message}
			<div
				class="animate-in fade-in slide-in-from-top-2 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-center text-sm font-medium text-destructive"
			>
				{form.message}
			</div>
		{/if}

		<Button
			type="submit"
			disabled={loading}
			class="h-12 w-full gap-2 text-base font-bold shadow-lg shadow-primary/20"
		>
			{#if loading}<Loader2 class="animate-spin" size={20} />Mengirim...{:else}Kirim tautan reset <ArrowRight
					size={20}
				/>{/if}
		</Button>
	</form>
{/if}
