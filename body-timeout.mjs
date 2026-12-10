// Upper bounds for discarding the rest of a rejected body. The byte cap sits just
// above the edge proxy's 20 MiB request limit, so anything larger never gets here.
export const LINGER_MAX_BYTES = 21 * 1024 * 1024;
export const LINGER_MAX_MS = 5_000;

// When a response closes the connection before the request body has arrived, Node
// calls socket.destroySoon(): the socket is closed with unread bytes, the kernel
// sends RST, and a client that is still sending loses the response (EPIPE instead
// of 413). Replace that one close with a bounded half-close: send the response and
// FIN, discard what is still in flight, and destroy as soon as the body ends, the
// peer leaves, or either bound is reached. A keep-alive response with an unread
// body gets the same treatment, because Node would otherwise drain all of it.
function closeAfterRejectedBody(req, res, maxBytes, maxMs) {
	const socket = req.socket;
	const destroySoon = socket.destroySoon;
	if (typeof destroySoon !== 'function') return;
	let closing = false;
	const boundedClose = () => {
		closing = true;
		socket.destroySoon = destroySoon;
		if (req.complete || socket.destroyed) return destroySoon.call(socket);
		const received = socket.bytesRead;
		const done = () => socket.destroy();
		const deadline = setTimeout(done, maxMs);
		const watch = setInterval(() => {
			if (req.complete || socket.bytesRead - received > maxBytes) done();
		}, 10);
		socket.once('close', () => {
			clearTimeout(deadline);
			clearInterval(watch);
		});
		socket.end();
		// Nothing buffers these bytes: the request has no consumer left.
		req.removeAllListeners('data');
		req.resume();
	};
	socket.destroySoon = boundedClose;
	// Node's own finish handler is registered first, so it has already run here.
	res.once('finish', () => {
		if (closing) return;
		if (req.complete) socket.destroySoon = destroySoon;
		else boundedClose();
	});
}

// Limit the entire incoming body, including time spent queued. A sender cannot
// reserve an upload slot indefinitely by trickling bytes below an idle timeout.
export function limitRequestBodyTime(
	req,
	res,
	timeoutMs = 60_000,
	{ maxBytes = LINGER_MAX_BYTES, maxMs = LINGER_MAX_MS } = {}
) {
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
	if (req.complete) return;
	closeAfterRejectedBody(req, res, maxBytes, maxMs);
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
	res.once('finish', clear);
	res.once('close', clear);
}
