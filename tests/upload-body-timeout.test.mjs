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
