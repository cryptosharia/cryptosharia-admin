// Limit the entire incoming body, including time spent queued. A sender cannot
// reserve an upload slot indefinitely by trickling bytes below an idle timeout.
export function limitRequestBodyTime(req, res, timeoutMs = 60_000) {
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
	if (req.complete) return;
	const timer = setTimeout(() => {
		if (req.complete || res.writableEnded) return;
		// The adapter may already be preparing a response. Writing our own 408
		// races it and can crash Node with ERR_HTTP_HEADERS_SENT. Abort the socket
		// instead; the body consumer receives an error and releases its slot.
		req.once('error', () => {});
		req.destroy(new Error('Request body timed out'));
	}, timeoutMs);
	timer.unref();
	const clear = () => clearTimeout(timer);
	req.once('end', clear);
	req.once('close', clear);
	res.once('finish', () => {
		clear();
		// Early rejections also leave a paused body; flush the response first,
		// then terminate the request so a sender cannot retain the socket.
		if (!req.complete) {
			// Adapter-node forwards this error to the web Request body stream.
			// Add a listener as a fallback for responses served before the adapter.
			req.once('error', () => {});
			req.destroy(new Error('Request body interrupted'));
		}
	});
	res.once('close', clear);
}
