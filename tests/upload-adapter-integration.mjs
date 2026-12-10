import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const api = http.createServer(async (req, res) => {
	let count = 0;
	for await (const chunk of req) count += chunk.length;
	res.setHeader('content-type', 'application/json');
	if (req.url === '/auth/me')
		res.end(JSON.stringify({ id: '1', name: 'Test', email: 'test@invalid', role: 'admin' }));
	else if (req.url === '/imgbb')
		res.end(JSON.stringify({ url: 'https://example.invalid/test.png' }));
	else {
		res.statusCode = 404;
		res.end('{}');
	}
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const apiPort = api.address().port;
const portProbe = net.createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const adminPort = portProbe.address().port;
await new Promise((resolve) => portProbe.close(resolve));
const token = [
	Buffer.from('{}').toString('base64url'),
	Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'),
	'x'
].join('.');
const child = spawn(process.execPath, ['server.mjs'], {
	cwd: process.cwd(),
	env: {
		...process.env,
		HOST: '127.0.0.1',
		PORT: String(adminPort),
		PUBLIC_CS_API_URL: `http://127.0.0.1:${apiPort}`,
		CS_API_KEY: 'test',
		BODY_SIZE_LIMIT: '12M',
		ORIGIN: `http://127.0.0.1:${adminPort}`,
		NODE_ENV: 'production'
	},
	stdio: 'pipe'
});
let logs = '';
child.stdout.on('data', (x) => (logs += x));
child.stderr.on('data', (x) => (logs += x));
try {
	let ready = false;
	for (let i = 0; i < 100; i++) {
		try {
			const r = await fetch(`http://127.0.0.1:${adminPort}/api/health`);
			if (r.ok) {
				ready = true;
				break;
			}
		} catch {}
		await new Promise((r) => setTimeout(r, 100));
	}
	assert.ok(ready, logs);
	const rejected = net.connect(adminPort, '127.0.0.1');
	await once(rejected, 'connect');
	let rejectText = '';
	rejected.on('data', (x) => (rejectText += x));
	rejected.on('error', () => {});
	rejected.write(
		`POST /login HTTP/1.1\r\nHost: 127.0.0.1:${adminPort}\r\nOrigin: http://127.0.0.1:${adminPort}\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: 1048576\r\nConnection: keep-alive\r\n\r\nx`
	);
	await once(rejected, 'close');
	assert.match(rejectText, /^HTTP\/1\.1 413/);
	console.log('PASS stalled anonymous body promptly rejected 413');
	const oversizedForm = new FormData();
	oversizedForm.set(
		'image',
		new File([new Uint8Array(13 * 1024 * 1024)], 'oversized.png', { type: 'image/png' })
	);
	// A reset races the response, so one lucky pass proves nothing: repeat it.
	for (let i = 0; i < 20; i++) {
		const oversized = await fetch(`http://127.0.0.1:${adminPort}/api/imgbb`, {
			method: 'POST',
			headers: { cookie: `access_token=${token}`, origin: `http://127.0.0.1:${adminPort}` },
			body: oversizedForm
		});
		assert.equal(oversized.status, 413);
		assert.match((await oversized.json()).message, /dipertahankan/);
	}
	console.log('PASS authenticated 13 MiB receives controlled JSON 413 without socket reset');
	async function stalled() {
		const s = net.connect(adminPort, '127.0.0.1');
		await once(s, 'connect');
		s.write(
			`POST /api/imgbb HTTP/1.1\r\nHost: 127.0.0.1:${adminPort}\r\nOrigin: http://127.0.0.1:${adminPort}\r\nCookie: access_token=${token}\r\nContent-Type: multipart/form-data; boundary=test\r\nContent-Length: 2097152\r\nConnection: close\r\n\r\nx`
		);
		return s;
	}
	const sockets = await Promise.all([stalled(), stalled(), stalled()]);
	const results = sockets.map(async (s) => {
		let text = '';
		s.on('data', (x) => (text += x));
		s.on('error', () => {});
		await once(s, 'close');
		return text;
	});
	await new Promise((r) => setTimeout(r, 500));
	const cancel = await stalled();
	cancel.destroy();
	console.log('Three authenticated requests stalled; awaiting body deadline');
	for (const text of await Promise.all(results)) assert.equal(text, '');
	const form = new FormData();
	form.set('image', new File([new Uint8Array(1100000)], 'test.png', { type: 'image/png' }));
	const res = await fetch(`http://127.0.0.1:${adminPort}/api/imgbb`, {
		method: 'POST',
		headers: { cookie: `access_token=${token}`, origin: `http://127.0.0.1:${adminPort}` },
		body: form
	});
	const text = await res.text();
	assert.equal(res.status, 200, text);
	assert.match(text, /example.invalid/);
	console.log(
		'PASS 3 stalled bodies were disconnected; cancelled queued request; subsequent 1.1 MB upload succeeded'
	);
} finally {
	child.kill('SIGTERM');
	api.closeAllConnections();
	api.close();
}
