<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';

	let { class: className, children, ...props }: HTMLAttributes<HTMLElement> = $props();
</script>

<caption class={cn('mt-4 text-sm text-muted-foreground', className)} {...props}>
	{@render children?.()}
</caption>
