// Each upload is buffered whole (several copies of it), so memory grows with the
// number processed at once. Waiting requests keep their body unread on the socket,
// which holds the sender back without costing memory.

export function createGate(limit: number, maxWaiting: number, timeoutMs: number) {
	let active = 0;
	const waiting: (() => void)[] = [];

	const slot = () => {
		let released = false;
		return () => {
			if (released) return;
			released = true;
			const next = waiting.shift();
			if (next) next();
			else active--;
		};
	};

	/** Resolves to a release function, or null when the server should refuse. */
	return function acquire(signal?: AbortSignal): Promise<(() => void) | null> {
		if (signal?.aborted) return Promise.resolve(null);
		if (active < limit) {
			active++;
			return Promise.resolve(slot());
		}
		if (waiting.length >= maxWaiting) return Promise.resolve(null);
		return new Promise((resolve) => {
			const settle = (release: (() => void) | null) => {
				clearTimeout(timer);
				signal?.removeEventListener('abort', leave);
				resolve(release);
			};
			const turn = () => settle(slot());
			const leave = () => {
				waiting.splice(waiting.indexOf(turn), 1);
				settle(null);
			};
			const timer = setTimeout(leave, timeoutMs);
			signal?.addEventListener('abort', leave, { once: true });
			waiting.push(turn);
		});
	};
}

/** Bodies above this size count as uploads. */
export const GATED_BODY_BYTES = 1024 * 1024;
export const acquireUploadSlot = createGate(3, 20, 30_000);

export const UPLOAD_BUSY_MESSAGE =
	'Server sedang memproses unggahan lain. Coba lagi sebentar lagi. Konten yang telah Anda tulis tetap dipertahankan.';
