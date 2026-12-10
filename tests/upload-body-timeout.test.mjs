import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { limitRequestBodyTime } from '../body-timeout.mjs';
import { createGate } from '../src/lib/server/uploadGate.ts';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('three stalled bodies time out, release slots and permit later uploads', async () => {
	const acquire = createGate(3, 20, 500);
	let active = 0;
	const server = http.createServer(async (req, res) => {
		limitRequestBodyTime(req, res, 120);
		const abort = new AbortController();
		req.on('close', () => {
			if (!req.complete) abort.abort();
		});
		const release = await acquire(abort.signal);
		if (!release) return;
		active++;
		try {
			for await (const _ of req) {
				/* consume */
			}
			if (!res.writableEnded) res.end('ok');
		} catch {
			/* timeout or client disconnected */
		} finally {
			active--;
			release();
		}
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const port = server.address().port;
	try {
		const sockets = await Promise.all(
			Array.from({ length: 3 }, async () => {
				const socket = net.connect(port, '127.0.0.1');
				await once(socket, 'connect');
				socket.write(
					'POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: 50000\r\nConnection: close\r\n\r\nx'
				);
				return socket;
			})
		);
		const responses = sockets.map(async (socket) => {
			let data = '';
			socket.on('data', (part) => {
				data += part;
			});
			socket.on('error', () => {});
			await once(socket, 'close');
			return data;
		});
		await delay(30);
		assert.equal(active, 3);
		for (const response of await Promise.all(responses)) assert.equal(response, '');
		await delay(30);
		assert.equal(active, 0);
		const response = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: 'hello' });
		assert.equal(await response.text(), 'ok');
	} finally {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	}
});

test('queued cancellation and repeated release do not leak capacity', async () => {
	const acquire = createGate(1, 1, 50);
	const first = await acquire();
	const controller = new AbortController();
	const waiting = acquire(controller.signal);
	controller.abort();
	assert.equal(await waiting, null);
	assert.equal(await acquire(), null, 'queue timeout');
	first();
	first();
	const next = await acquire();
	assert.ok(next);
	next();
});

test('queue saturation and cancellation recover without taking another waiter', async () => {
	const acquire = createGate(1, 2, 1000);
	const first = await acquire();
	const abort = new AbortController();
	const leaving = acquire(abort.signal);
	const waiting = acquire();
	assert.equal(await acquire(), null);
	abort.abort();
	assert.equal(await leaving, null);
	let entered = false;
	const replacement = acquire().then((release) => {
		entered = true;
		return release;
	});
	first();
	const second = await waiting;
	assert.ok(second);
	assert.equal(entered, false);
	second();
	const third = await replacement;
	assert.ok(third);
	third();
});

// Starts a server that rejects every body unread, as the declared-length hook does.
async function rejectingServer(bounds) {
	const server = http.createServer((req, res) => {
		limitRequestBodyTime(req, res, 5_000, bounds);
		res.writeHead(413, { connection: 'close' }).end('too large');
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	return server;
}

// Sends `send` bytes of a `declared`-byte body and reports what the client saw.
async function sendBody(server, declared, send) {
	// allowHalfOpen: keep sending after the server's FIN, like a sender that has
	// not looked at the response yet.
	const socket = net.connect({
		port: server.address().port,
		host: '127.0.0.1',
		allowHalfOpen: true
	});
	await once(socket, 'connect');
	const result = { text: '', error: null, sent: 0 };
	socket.on('data', (part) => {
		result.text += part;
	});
	socket.on('error', (error) => {
		result.error = error.code;
	});
	const closed = new Promise((resolve) => socket.once('close', resolve));
	socket.write(`POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: ${declared}\r\n\r\n`);
	const chunk = Buffer.alloc(64 * 1024);
	while (result.sent < send && socket.writable) {
		const size = Math.min(chunk.length, send - result.sent);
		result.sent += size;
		if (!socket.write(chunk.subarray(0, size)))
			await Promise.race([new Promise((resolve) => socket.once('drain', resolve)), closed]);
	}
	socket.end();
	await closed;
	return result;
}

const stop = (server) => {
	server.closeAllConnections();
	return new Promise((resolve) => server.close(resolve));
};

test('an unread oversized body still delivers 413 to a client that is sending', async () => {
	const server = await rejectingServer();
	try {
		const size = 13 * 1024 * 1024;
		for (let i = 0; i < 5; i++) {
			const result = await sendBody(server, size, size);
			assert.match(result.text, /^HTTP\/1\.1 413/);
			assert.equal(result.error, null);
			assert.equal(result.sent, size);
		}
		for (let i = 0; i < 10; i++) {
			const response = await fetch(`http://127.0.0.1:${server.address().port}/`, {
				method: 'POST',
				body: new Uint8Array(size)
			});
			assert.equal(response.status, 413);
			await response.text();
		}
	} finally {
		await stop(server);
	}
});

test('discarding a rejected body stops at the byte bound', async () => {
	const server = await rejectingServer({ maxBytes: 1024 * 1024, maxMs: 30_000 });
	try {
		const started = Date.now();
		const result = await sendBody(server, 256 * 1024 * 1024, 256 * 1024 * 1024);
		assert.ok(result.sent < 64 * 1024 * 1024, `sent ${result.sent}`);
		assert.ok(Date.now() - started < 10_000);
	} finally {
		await stop(server);
	}
});

test('a stalled rejected body is closed at the time bound', async () => {
	const server = await rejectingServer({ maxMs: 200 });
	try {
		const socket = net.connect({
			port: server.address().port,
			host: '127.0.0.1',
			allowHalfOpen: true
		});
		await once(socket, 'connect');
		let text = '';
		socket.on('data', (part) => {
			text += part;
		});
		socket.on('error', () => {});
		socket.write('POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: 50000\r\n\r\nx');
		await delay(600);
		assert.match(text, /^HTTP\/1\.1 413/);
		const connections = await new Promise((resolve) =>
			server.getConnections((_, count) => resolve(count))
		);
		assert.equal(connections, 0);
		socket.destroy();
	} finally {
		await stop(server);
	}
});

test('a keep-alive rejection with an unread body is also bounded', async () => {
	const server = http.createServer((req, res) => {
		limitRequestBodyTime(req, res, 5_000, { maxMs: 200 });
		res.writeHead(413).end('too large');
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const socket = net.connect({
			port: server.address().port,
			host: '127.0.0.1',
			allowHalfOpen: true
		});
		await once(socket, 'connect');
		socket.on('data', () => {});
		socket.on('error', () => {});
		const started = Date.now();
		socket.write('POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: 50000\r\n\r\nx');
		await once(socket, 'end');
		await delay(400);
		assert.ok(Date.now() - started < 2_000);
		const connections = await new Promise((resolve) =>
			server.getConnections((_, count) => resolve(count))
		);
		assert.equal(connections, 0);
		socket.destroy();
	} finally {
		await stop(server);
	}
});

test('reused keep-alive connections do not accumulate close wrappers', async () => {
	const seen = [];
	const server = http.createServer((req, res) => {
		seen.push(req.socket.destroySoon);
		limitRequestBodyTime(req, res);
		req.resume();
		req.once('end', () => res.end('ok'));
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
	try {
		for (let i = 0; i < 5; i++) {
			await new Promise((resolve, reject) => {
				const request = http.request(
					{ port: server.address().port, host: '127.0.0.1', method: 'POST', agent },
					(response) => response.resume().on('end', resolve)
				);
				request.on('error', reject);
				request.end('hello');
			});
		}
		assert.equal(new Set(seen).size, 1);
	} finally {
		agent.destroy();
		await stop(server);
	}
});
