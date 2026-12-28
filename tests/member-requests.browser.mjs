// Run after an adapter-node build (see Dockerfile). Browser check for the 6-month grant and lesson materials, against a synthetic loopback API.
//   PLAYWRIGHT_MODULE  installed playwright/index.mjs
//   CHROME_EXECUTABLE  optional
//   EVIDENCE_DIR       optional, for screenshots
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const learner = {
	id: '11111111-1111-4111-8111-111111111111',
	name: 'Member Uji',
	email: 'member.uji@example.test',
	role: 'member',
	status: 'active'
};
const admin = { ...learner, id: '22222222-2222-4222-8222-222222222222', name: 'Admin Uji', email: 'admin@example.test', role: 'super_admin' };
const base = { level: 1, chapterNumber: 1, order: 0, subjectId: 'fundamental', scopeId: 'fundamental-l1', durationSeconds: 0, instructor: '', description: '', syariahRequired: false, rightsConfirmed: true, version: 1, status: 'published' };
const contents = [
	{ ...base, id: 'fundamental', kind: 'subject', parentId: 'root', title: 'Fundamental' },
	{ ...base, id: 'fundamental-l1', kind: 'level', parentId: 'fundamental', title: 'Level 1' },
	{ ...base, id: 'fundamental-l1-c1', kind: 'chapter', parentId: 'fundamental-l1', title: 'Bab 1' },
	{ ...base, id: 'lesson-uji', kind: 'lesson', parentId: 'fundamental-l1-c1', title: 'Pelajaran Uji' },
	{ ...base, id: 'lesson-draf', kind: 'lesson', parentId: 'fundamental-l1-c1', title: 'Pelajaran Draf', status: 'draft' }
];
let media = { videoId: 'synthetic01', version: 1, readingRefs: [], slideRefs: [], subtitleRefs: [], attachmentRefs: [] };
const grants = [];
let searchUrl;

const api = createHttpServer(async (req, res) => {
	let raw = '';
	for await (const chunk of req) raw += chunk;
	const body = raw ? JSON.parse(raw) : null;
	const url = new URL(req.url, 'http://loopback');
	const reply = (status, data) => {
		res.writeHead(status, { 'content-type': 'application/json' });
		res.end(JSON.stringify(data));
	};
	if (url.pathname === '/auth/me') return reply(200, admin);
	if (url.pathname === `/users/${learner.id}`) return reply(200, learner);
	if (url.pathname === '/users') {
		searchUrl = url;
		return reply(200, learner.email.includes(url.searchParams.get('search') ?? '') ? [learner] : []);
	}
	if (url.pathname.endsWith('/scopes')) return reply(200, [{ id: 'fundamental-l1', name: 'Level 1', description: '', isActive: true }]);
	if (url.pathname.endsWith('/grants')) {
		if (req.method === 'POST') {
			grants.push({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), startsAt: new Date().toISOString(), source: 'manual', state: 'active', ...body });
			return reply(201, grants.at(-1));
		}
		return reply(200, grants);
	}
	if (url.pathname.endsWith('/media')) {
		if (req.method === 'PUT') media = { ...media, ...body };
		return reply(200, media);
	}
	if (url.pathname.endsWith('/content')) {
		const filters = ['status', 'kind', 'subjectId'].filter((key) => url.searchParams.has(key));
		return reply(200, contents.filter((c) => filters.every((key) => c[key] === url.searchParams.get(key))));
	}
	const item = contents.find((c) => url.pathname.endsWith(`/content/${c.id}`));
	if (item) return reply(200, req.method === 'PUT' ? Object.assign(item, body) : item);
	return reply(404, { message: `unmocked ${req.method} ${url.pathname}` });
});
await new Promise((done) => api.listen(0, '127.0.0.1', done));

const probe = createHttpServer();
await new Promise((done) => probe.listen(0, '127.0.0.1', done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [process.env.SERVER_ENTRY ?? 'server.mjs'], {
	stdio: 'inherit',
	env: {
		PATH: process.env.PATH,
		HOST: '127.0.0.1',
		PORT: String(port),
		ORIGIN: origin,
		PUBLIC_CS_API_URL: `http://127.0.0.1:${api.address().port}`,
		CS_API_KEY: 'synthetic'
	}
});
let browser;
try {
	for (let i = 0; ; i++) {
		if (await fetch(`${origin}/api/health`).then((r) => r.ok, () => false)) break;
		assert.ok(i < 50, 'server did not start');
		await new Promise((done) => setTimeout(done, 200));
	}
	const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
	browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
	const context = await browser.newContext();
	await context.addCookies([{ name: 'access_token', value: 'synthetic', url: origin }]);
	await context.route((url) => url.origin !== origin, (route) => route.abort());
	const page = await context.newPage();
	page.setDefaultTimeout(10000);
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	const shot = (name) => process.env.EVIDENCE_DIR && page.screenshot({ path: `${process.env.EVIDENCE_DIR}/${name}.png` });

	const open = (path) => page.goto(origin + path, { waitUntil: 'networkidle' });
	await open('/academy/grants');
	await page.getByRole('button', { name: /Beri Hak Akses|Beri Akses|Grant/ }).first().click();
	await page.getByPlaceholder('Ketik nama atau email pengguna...').fill(learner.email);
	await page.getByText(learner.email).last().click();
	assert.ok(searchUrl.search.includes('member'), 'regular members must be searchable');
	await page.getByRole('button', { name: '6 Bulan' }).click();
	await shot('admin-grant-6-bulan');
	await page.setViewportSize({ width: 390, height: 844 });
	await shot('admin-grant-6-bulan-mobile');
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.getByRole('button', { name: 'Terbitkan Grant' }).click();
	for (let i = 0; i < 50 && !grants.length; i++) await page.waitForTimeout(100);
	assert.equal(grants[0]?.userId, learner.id);
	const now = new Date();
	const end = new Date(grants[0].expiresAt);
	assert.equal((end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth(), 6);
	console.log('PASS regular member found by email and granted 6 months');

	await open('/academy/courses?select=lesson-uji');
	await page.locator('#form-desc').fill('Poin pertama\nPoin kedua');
	await shot('admin-ringkasan');
	await page.getByRole('button', { name: 'Media Video YouTube' }).click();
	await page.getByLabel('Judul materi').fill('Slide Bab 1');
	await page.getByLabel('Tautan materi').fill('bukan tautan');
	await page.getByLabel('Tautan materi').locator('xpath=following-sibling::button').click();
	await page.getByRole('alert').filter({ hasText: 'https://' }).waitFor();
	await page.getByLabel('Tautan materi').fill('https://files.example.test/slide.pdf');
	await page.getByLabel('Tautan materi').locator('xpath=following-sibling::button').click();
	await page.getByRole('button', { name: 'Hapus Slide Bab 1' }).scrollIntoViewIfNeeded();
	await shot('admin-materi');
	await page.getByRole('button', { name: /^Simpan/ }).last().click();
	for (let i = 0; i < 50 && !media.attachmentRefs.length; i++) await page.waitForTimeout(100);
	assert.deepEqual(media.attachmentRefs, ['Slide Bab 1 | https://files.example.test/slide.pdf']);
	assert.equal(media.videoId, 'synthetic01');
	assert.equal(contents[3].description, 'Poin pertama\nPoin kedua');
	await open('/academy/courses?select=lesson-uji');
	await page.getByRole('button', { name: 'Media Video YouTube' }).click();
	await page.getByRole('button', { name: 'Hapus Slide Bab 1' }).waitFor();
	console.log('PASS lesson summary and PDF/PPT link saved and reloaded');

	await open('/academy/courses?status=draft');
	await page.getByRole('button', { name: 'Perluas Level: Level 1' }).click();
	await page.getByRole('button', { name: 'Perluas Chapter: Bab 1' }).click();
	await page.getByText('Pelajaran Draf').first().waitFor();
	assert.equal(await page.getByText('Pelajaran Uji').count(), 0);
	console.log('PASS draft filter in the URL keeps the tree above matching lessons');
	assert.deepEqual(errors, []);
} finally {
	await browser?.close();
	server.kill();
	api.close();
}
