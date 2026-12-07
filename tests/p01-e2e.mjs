// P01 end-to-end regression (CS-001 uploads, CS-005 learning grants).
// Needs an ISOLATED API + database with synthetic users; it writes posts and grants.
//   P01_ADMIN_URL, P01_API_URL   loopback only
//   P01_API_KEY, P01_USERS_FILE  synthetic users {key:{id,email,token}}
//   P01_ASSET_DIR                the isolated API's STORAGE_LOCAL_ROOT
//   P01_PLAYWRIGHT_MODULE        installed playwright/index.mjs
//   P01_EVIDENCE_DIR             optional, for screenshots
import assert from 'node:assert/strict';
import { readFileSync, renameSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const env = process.env;
const admin = env.P01_ADMIN_URL;
const api = env.P01_API_URL;
for (const url of [admin, api]) {
	assert.match(url ?? '', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/, 'loopback targets only');
}
const users = JSON.parse(readFileSync(env.P01_USERS_FILE, 'utf8'));
const run = Date.now().toString(36);
const MB = 1024 * 1024;

let passed = 0;
const failures = [];
async function check(name, fn) {
	try {
		await fn();
		passed++;
		console.log(`PASS ${name}`);
	} catch (error) {
		failures.push(name);
		console.log(`FAIL ${name}: ${error.message.split('\n').slice(0, 6).join(' ')}`);
	}
}

const png = (size) => {
	const bytes = Buffer.alloc(size);
	Buffer.from('89504e470d0a1a0a', 'hex').copy(bytes);
	return bytes;
};
const as = (who) => (who ? { cookie: `access_token=${users[who].token}` } : {});

async function apiCall(path, { who = 'superadmin', method = 'GET', body } = {}) {
	const response = await fetch(`${api}${path}`, {
		method,
		headers: {
			'api-key': env.P01_API_KEY,
			...(who ? { authorization: `Bearer ${users[who].token}` } : {}),
			...(body ? { 'content-type': 'application/json' } : {})
		},
		body: body ? JSON.stringify(body) : undefined
	});
	return { status: response.status, data: await response.json().catch(() => null) };
}
const post = (slug) => apiCall(`/posts/${slug}`);

async function submit(path, slug, options = {}) {
	const {
		who = 'superadmin',
		cover = 20_000,
		type = 'image/png',
		content = 'Isi artikel uji.',
		status = 'draft'
	} = options;
	const form = new FormData();
	const fields = {
		title: slug,
		slug,
		section: 'news',
		type: 'article',
		status,
		excerpt: 'Ringkasan',
		content
	};
	for (const [key, value] of Object.entries(fields)) form.set(key, value);
	if (cover) form.set('coverImage', new File([png(cover)], 'cover.png', { type }));
	const response = await fetch(`${admin}${path}`, {
		method: 'POST',
		body: form,
		redirect: 'manual',
		headers: {
			...as(who),
			origin: admin,
			accept: 'application/json',
			'x-sveltekit-action': 'true'
		}
	});
	const text = await response.text();
	let result = null;
	try {
		result = JSON.parse(text);
	} catch {
		/* not an action response */
	}
	return { status: response.status, result, text };
}
const create = (slug, options) => submit('/posts/new', slug, options);
const saved = (r) => assert.equal(r.result?.type, 'redirect', r.text.slice(0, 200));
async function rejected(r, slug, pattern) {
	assert.equal(r.result?.type, 'failure', r.text.slice(0, 200));
	assert.match(r.text, pattern);
	assert.equal((await post(slug)).status, 404, 'a rejected submission must not create a post');
}

async function editorImage(size, { who = 'superadmin', type = 'image/png' } = {}) {
	const form = new FormData();
	form.set('image', new File([png(size)], 'body.png', { type }));
	const response = await fetch(`${admin}/api/imgbb`, {
		method: 'POST',
		body: form,
		redirect: 'manual',
		headers: { ...as(who), origin: admin }
	});
	return { status: response.status, data: await response.json().catch(() => null) };
}

// ---------------- CS-001 ----------------
for (const status of ['draft', 'published']) {
	await check(`CS001 small-cover ${status}`, async () => {
		const slug = `small-${status}-${run}`;
		saved(await create(slug, { status }));
		assert.equal((await post(slug)).data.status, status);
	});
}
await check('CS001 cover above 512 KiB (draft)', async () => saved(await create(`c600-${run}`, { cover: 600_000 })));
await check('CS001 cover exactly 4 MiB (publish)', async () => saved(await create(`c4m-${run}`, { cover: 4 * MB, status: 'published' })));
await check('CS001 cover above 4 MiB rejected clearly', async () =>
	rejected(await create(`c4m1-${run}`, { cover: 4 * MB + 1 }), `c4m1-${run}`, /lebih dari 4 MB/));
await check('CS001 invalid file type rejected', async () =>
	rejected(await create(`pdf-${run}`, { type: 'application/pdf' }), `pdf-${run}`, /harus berupa gambar/));
await check('CS001 request above BODY_SIZE_LIMIT is controlled', async () => {
	const r = await create(`huge-${run}`, { cover: 13 * MB });
	assert.ok([r.status, r.result?.status].includes(413), r.text.slice(0, 200));
	assert.equal((await post(`huge-${run}`)).status, 404);
});
await check('CS001 long Markdown (900 KB)', async () => {
	const content = 'paragraf '.repeat(100_000).trim();
	saved(await create(`long-${run}`, { content }));
	assert.equal((await post(`long-${run}`)).data.content, content);
});
await check('CS001 text above API JSON limit rejected clearly', async () =>
	rejected(await create(`toolong-${run}`, { content: 'x'.repeat(1_100_000) }), `toolong-${run}`, /Isi artikel terlalu besar/));
await check('CS001 WYSIWYG-style Markdown with images', async () =>
	saved(await create(`wysiwyg-${run}`, { content: '## Judul\n\n![a](https://i.ibb.co/a.png)\n\n**tebal**' })));
await check('CS001 draft reopen and edit keeps content, publish edit works', async () => {
	const slug = `edit-${run}`;
	saved(await create(slug, { content: 'versi satu' }));
	const { id } = (await post(slug)).data;
	const reopened = await fetch(`${admin}/posts/${id}`, { headers: as('superadmin') });
	assert.match(await reopened.text(), /versi satu/);
	for (const content of ['versi dua', 'versi tiga']) {
		const r = await submit(`/posts/${id}?/update`, slug, { content, status: 'published', cover: 900_000 });
		assert.equal(r.result?.type, 'success', r.text.slice(0, 200));
	}
	const final = (await post(slug)).data;
	assert.equal(final.content, 'versi tiga');
	assert.equal(final.status, 'published');
});
await check('CS001 repeated/concurrent submission creates one post', async () => {
	const slug = `dup-${run}`;
	const results = await Promise.all([create(slug), create(slug)]);
	assert.equal(results.filter((r) => r.result?.type === 'redirect').length, 1);
	const list = await apiCall(`/posts?search=${slug}&statuses=draft`);
	assert.equal(list.data.length, 1);
});
await check('CS001 anonymous submission rejected', async () => {
	const r = await create(`anon-${run}`, { who: null });
	assert.ok(r.status === 303 || r.result?.location?.startsWith('/login'), r.text.slice(0, 200));
	assert.equal((await post(`anon-${run}`)).status, 404);
});
await check('CS001 member submission rejected', async () => {
	await create(`mem-${run}`, { who: 'member' });
	assert.equal((await post(`mem-${run}`)).status, 404);
});
await check('CS001 anonymous large body refused before parsing', async () => {
	const response = await fetch(`${admin}/login`, {
		method: 'POST',
		redirect: 'manual',
		headers: { origin: admin, 'content-type': 'application/x-www-form-urlencoded' },
		body: 'email=' + 'a'.repeat(600_000)
	});
	assert.equal(response.status, 413);
});
await check('CS001 valid upload after early rejection on a reused connection', async () => {
	for (let i = 0; i < 3; i++) {
		const refused = await editorImage(2 * MB, { who: null }).catch((error) => ({ status: error.message }));
		assert.equal(refused.status, 413);
		assert.equal((await editorImage(2 * MB)).data?.success, true);
	}
});
await check('CS001 storage failure publishes nothing', async () => {
	renameSync(env.P01_ASSET_DIR, `${env.P01_ASSET_DIR}.off`);
	try {
		const r = await create(`nostore-${run}`, { status: 'published' });
		assert.equal(r.result?.type, 'failure', r.text.slice(0, 200));
		assert.equal((await post(`nostore-${run}`)).status, 404);
	} finally {
		renameSync(`${env.P01_ASSET_DIR}.off`, env.P01_ASSET_DIR);
	}
});
await check('CS001 editor image 9.9 MiB accepted', async () => assert.equal((await editorImage(9.9 * MB)).data?.success, true));
await check('CS001 editor image above 10 MiB rejected clearly', async () => {
	const r = await editorImage(10 * MB + 1);
	assert.equal(r.status, 400);
	assert.match(r.data.message, /lebih dari 10 MB/);
});
await check('CS001 editor image invalid type rejected', async () => assert.equal((await editorImage(100, { type: 'text/html' })).status, 400));
await check('CS001 editor image anonymous/member rejected', async () => {
	assert.equal((await editorImage(100, { who: null })).status, 401);
	assert.equal((await editorImage(100, { who: 'member' })).status, 403);
});

// ---------------- CS-005 ----------------
const search = async (q, who = 'superadmin', extra = '') => {
	const response = await fetch(`${admin}/api/academy/admin/users/search?q=${encodeURIComponent(q)}${extra}`, {
		headers: as(who),
		redirect: 'manual'
	});
	return { status: response.status, data: await response.json().catch(() => null) };
};
for (const [key, name, role] of [
	['member', 'Mira', 'member'],
	['admin', 'Adi Admin', 'admin'],
	['superadmin', 'Sinta', 'super_admin'],
	['editor', 'Eka', 'posts_manager']
]) {
	await check(`CS005 search finds active ${role} by email and name`, async () => {
		for (const q of [users[key].email, name]) {
			const hit = (await search(q)).data.find((u) => u.id === users[key].id);
			assert.ok(hit, `not found by ${q}`);
			assert.equal(hit.role, role);
			assert.deepEqual(Object.keys(hit).filter((k) => !['id', 'name', 'email', 'role', 'avatarUrl'].includes(k)), []);
		}
	});
}
await check('CS005 search excludes inactive accounts', async () => assert.deepEqual((await search('nonaktif')).data, []));
await check('CS005 search limit stays bounded', async () => {
	assert.equal((await search('p01.test', 'superadmin', '&limit=1')).data.length, 1);
	assert.equal((await search('p01.test', 'superadmin', '&limit=abc')).status, 200);
	assert.ok((await search('p01.test', 'superadmin', '&limit=9999')).data.length <= 50);
});
await check('CS005 search denied to anonymous, member, posts_manager', async () => {
	assert.equal((await search('a', null)).status, 401);
	assert.equal((await search('a', 'member')).status, 403);
	assert.equal((await search('a', 'editor')).status, 403);
	assert.equal((await apiCall('/users', { who: 'member' })).status, 403);
	assert.equal((await apiCall('/users', { who: 'editor' })).status, 403);
});

const days = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
async function grant(target, { who = 'superadmin', scopeId = 'p01-scope-a', expiresAt = days(30), userId, extendsGrantId } = {}) {
	const response = await fetch(`${admin}/api/academy/admin/grants`, {
		method: 'POST',
		redirect: 'manual',
		headers: { ...as(who), origin: admin, 'content-type': 'application/json' },
		body: JSON.stringify({ userId: userId ?? users[target].id, scopeId, expiresAt, extendsGrantId })
	});
	return { status: response.status, data: await response.json().catch(() => null) };
}
const revoke = async (id) => {
	const response = await fetch(`${admin}/api/academy/admin/grants/${id}/revoke`, {
		method: 'PUT',
		headers: { ...as('superadmin'), origin: admin }
	});
	assert.equal(response.status, 200);
};
const lesson = (who, s = 'a') => apiCall(`/academy/lessons/p01-lesson-${s}`, { who });
const denied = async (who, s) => {
	const r = await lesson(who, s);
	assert.ok(r.status >= 401 && r.status < 500, `expected denial, got ${r.status}`);
	assert.ok(!JSON.stringify(r.data).includes('videoId'));
};
async function clearGrants() {
	for (const g of (await apiCall('/academy/admin/grants')).data) {
		assert.ok(g.scopeId.startsWith('p01-'), 'refusing to touch non-synthetic grants');
		if (g.state === 'active') await revoke(g.id);
	}
}
await clearGrants();

await check('CS005 admin/super admin/member without grant get no learner media', async () => {
	for (const who of ['superadmin', 'admin', 'member2']) await denied(who);
	await denied(null);
});
await check('CS005 unauthorized grant creation and self-grant denied', async () => {
	assert.equal((await grant('member', { who: null })).status, 401);
	assert.equal((await grant('member', { who: 'member' })).status, 403);
	assert.equal((await grant('editor', { who: 'editor' })).status, 403);
	const direct = await apiCall('/academy/admin/grants', {
		who: 'member',
		method: 'POST',
		body: { userId: users.member.id, scopeId: 'p01-scope-a' }
	});
	assert.equal(direct.status, 403);
});
for (const who of ['superadmin', 'admin', 'member']) {
	await check(`CS005 explicit grant to ${who}: only that scope opens, audit recorded`, async () => {
		const r = await grant(who);
		assert.equal(r.status, 201, JSON.stringify(r.data));
		assert.equal((await lesson(who)).data.media.videoId, 'p01videoa');
		await denied(who, 'b');
		const row = (await apiCall(`/academy/admin/grants?userId=${users[who].id}`)).data.find((g) => g.id === r.data.id);
		assert.equal(row.createdBy, users.superadmin.id);
	});
}
await check('CS005 duplicate refused; extension only with confirmation, once', async () => {
	const duplicate = await grant('member');
	assert.equal(duplicate.status, 409, JSON.stringify(duplicate.data));
	assert.equal((await grant('member', { expiresAt: days(90) })).data.error, 'GRANT_ALREADY_ACTIVE');
	const extendsGrantId = duplicate.data.details.grantId;
	assert.equal((await grant('member', { expiresAt: days(90), extendsGrantId })).status, 201);
	const replay = await grant('member', { expiresAt: days(90), extendsGrantId });
	assert.equal(replay.data.error, 'GRANT_EXTENSION_STALE');
});
await check('CS005 concurrent requests through Admin create one grant', async () => {
	await clearGrants();
	const results = await Promise.all(Array.from({ length: 8 }, () => grant('member2', { scopeId: 'p01-scope-b' })));
	assert.equal(results.filter((r) => r.status === 201).length, 1);
	assert.equal(results.filter((r) => r.status === 409).length, 7);
});
await check('CS005 direct API: self-grant allowed, inactive and unknown refused', async () => {
	await clearGrants();
	const direct = (userId) =>
		apiCall('/academy/admin/grants', { method: 'POST', body: { userId, scopeId: 'p01-scope-a', expiresAt: days(30) } });
	assert.equal((await direct(users.superadmin.id)).status, 201);
	assert.equal((await direct(users.inactive.id)).data.error, 'USER_INELIGIBLE');
	assert.equal((await direct(users.inactiveadmin.id)).data.error, 'USER_INELIGIBLE');
	assert.equal((await direct('00000000-0000-4000-8000-000000000000')).data.error, 'USER_NOT_FOUND');
});
await check('CS005 CMS preview works without a learner entitlement', async () => {
	await clearGrants();
	await denied('admin');
	const preview = await apiCall('/academy/admin/content/p01-lesson-a/media', { who: 'admin' });
	assert.equal(preview.status, 200);
	assert.equal(preview.data.videoId, 'p01videoa');
	assert.equal((await apiCall('/academy/admin/content/p01-lesson-a/media', { who: 'member' })).status, 403);
});
await clearGrants();
for (const who of ['superadmin', 'admin', 'member']) assert.equal((await grant(who)).status, 201);
await check('CS005 progress persists for entitled user only', async () => {
	const put = (who) =>
		apiCall('/academy/me/progress/p01-lesson-a', { who, method: 'PUT', body: { version: 1, positionSeconds: 42 } });
	assert.ok((await put('member')).status < 300);
	assert.match(JSON.stringify((await apiCall('/academy/me/progress', { who: 'member' })).data), /42/);
	assert.ok((await put('member2')).status >= 400);
});
await check('CS005 revocation removes access and shows who revoked', async () => {
	const rows = (await apiCall(`/academy/admin/grants?userId=${users.member.id}`)).data;
	const active = rows.find((g) => g.state === 'active');
	await revoke(active.id);
	await denied('member');
	const after = (await apiCall(`/academy/admin/grants?userId=${users.member.id}`)).data.find((g) => g.id === active.id);
	assert.equal(after.updatedBy, users.superadmin.id);
});
await check('CS005 new grant after revocation restores access', async () => {
	assert.equal((await grant('member')).status, 201);
	assert.equal((await lesson('member')).status, 200);
});
await check('CS005 expired grant denied; past period cannot be created', async () => {
	const past = await apiCall('/academy/admin/grants', {
		method: 'POST',
		body: { userId: users.member2.id, scopeId: 'p01-scope-a', startsAt: days(-10), expiresAt: days(-1) }
	});
	assert.equal(past.data.error, 'INVALID_GRANT_PERIOD');
	const r = await grant('member2', { expiresAt: new Date(Date.now() + 2000).toISOString() });
	assert.equal(r.status, 201, JSON.stringify(r.data));
	assert.equal((await lesson('member2')).status, 200);
	await new Promise((done) => setTimeout(done, 2300));
	await denied('member2');
});
await check('CS005 inactive, unknown user and unknown scope refused', async () => {
	assert.equal((await grant('inactive')).status, 422);
	assert.equal((await grant('inactiveadmin')).status, 422);
	assert.equal((await grant(null, { userId: '00000000-0000-4000-8000-000000000000' })).status, 404);
	assert.ok((await grant('member2', { scopeId: 'p01-scope-none' })).status >= 400);
});

// ---------------- Browser ----------------
const { chromium } = await import(pathToFileURL(env.P01_PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch();
const shots = env.P01_EVIDENCE_DIR;
if (shots) mkdirSync(shots, { recursive: true });
const shot = async (page, name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
async function open(path, viewport) {
	const context = await browser.newContext({ viewport });
	await context.addCookies([{ name: 'access_token', value: users.superadmin.token, url: admin }]);
	const page = await context.newPage();
	page.errors = [];
	page.on('pageerror', (error) => page.errors.push(error.message));
	await page.goto(`${admin}${path}`, { waitUntil: 'networkidle' });
	return page;
}
const file = (size, name = 'cover.png') => ({ name, mimeType: 'image/png', buffer: png(size) });
const editorBox = (page) => page.locator('.toastui-editor-md-container .ProseMirror');

for (const [device, viewport] of [
	['desktop', { width: 1366, height: 900 }],
	['mobile', { width: 390, height: 844 }]
]) {
	await check(`CS001 UI ${device}: errors keep content, then save succeeds`, async () => {
		const page = await open('/posts/new', viewport);
		const title = `ui ${device} ${run}`;
		await page.fill('#title', title);
		await page.fill('#excerpt', 'Ringkasan UI');
		await editorBox(page).click();
		await page.keyboard.type('Tulisan yang tidak boleh hilang');
		await page.setInputFiles('#coverImage-input', file(5 * MB));
		const save = page.getByRole('button', { name: /save post/i });
		await save.click();
		await page.getByRole('alert').filter({ hasText: 'lebih dari 4 MB' }).waitFor();
		await shot(page, `cs001-${device}-oversize`);

		await page.setInputFiles('#coverImage-input', file(700_000));
		await page.route('**/posts/new', (route) =>
			route.request().method() === 'POST'
				? route.fulfill({ status: 413, contentType: 'text/html', body: '<h1>413</h1>' })
				: route.continue()
		);
		await save.click();
		await page.getByRole('alert').filter({ hasText: 'tetap dipertahankan' }).waitFor();
		assert.equal(await page.inputValue('#title'), title);
		assert.match(await editorBox(page).innerText(), /tidak boleh hilang/);
		await page.unroute('**/posts/new');
		await save.click();
		await page.waitForURL(`${admin}/posts`);
		assert.equal((await post(`ui-${device}-${run}`)).status, 200);
		assert.deepEqual(page.errors, []);
		await page.context().close();
	});
}
await check('CS001 UI editor image above 512 KiB is uploaded into the body', async () => {
	const page = await open('/posts/new', { width: 1366, height: 900 });
	// A narrow editor moves the image button into the toolbar's overflow menu.
	const image = page.locator('.toastui-editor-toolbar-icons.image');
	if (!(await image.isVisible())) await page.locator('.toastui-editor-toolbar-icons.more').click();
	await image.click();
	await page.setInputFiles('#toastuiImageFileInput', file(2 * MB, 'body.png'));
	await page.locator('.toastui-editor-popup .toastui-editor-ok-button').click();
	await page.getByText('Image uploaded successfully').waitFor();
	assert.match(await editorBox(page).innerText(), /p01-fake\.png/);
	await page.context().close();
});
await check('CS001 UI saving a published post twice keeps its status and fields', async () => {
	const slug = `twice-${run}`;
	saved(await create(slug, { status: 'published' }));
	const page = await open(`/posts/${(await post(slug)).data.id}`, { width: 1366, height: 900 });
	for (let i = 0; i < 2; i++) {
		await page.getByRole('button', { name: /save|update|simpan/i }).first().click();
		await page.getByText('Post updated successfully').waitFor();
		await page.waitForLoadState('networkidle');
	}
	const result = (await post(slug)).data;
	assert.equal(result.status, 'published');
	assert.equal(result.title, slug);
	assert.equal(result.section, 'news');
	await page.context().close();
});

for (const [device, viewport] of [
	['desktop', { width: 1366, height: 900 }],
	['mobile', { width: 390, height: 844 }]
]) {
	await check(`CS005 UI ${device}: search states and grant to super admin`, async () => {
		await clearGrants();
		const page = await open('/academy/grants', viewport);
		await page.getByRole('button', { name: 'Beri Akses Belajar' }).first().click();
		const box = page.getByPlaceholder('Ketik nama atau email pengguna...');
		await box.fill('tidak-ada-orang');
		await page.getByText('Tidak ada pengguna aktif yang cocok').waitFor();
		await page.route('**/users/search**', (route) =>
			route.fulfill({ status: 502, contentType: 'application/json', body: '{"message":"Gagal mengambil data pengguna."}' })
		);
		await box.fill('sinta');
		await page.getByRole('alert').filter({ hasText: 'Gagal mengambil data pengguna' }).waitFor();
		await page.unroute('**/users/search**');
		await box.fill('superadmin@p01');
		await page.getByText('· Super Admin').waitFor();
		await shot(page, `cs005-${device}-search`);
		await page.getByRole('button', { name: /Sinta Superadmin/ }).click();
		await page.getByRole('button', { name: 'Terbitkan Grant' }).click();
		await page.getByText('berhasil diberikan').waitFor();
		assert.equal((await lesson('superadmin')).status, 200);
		await page.getByRole('button', { name: 'Beri Akses Belajar' }).first().click();
		await box.fill('superadmin@p01');
		await page.getByRole('button', { name: /Sinta Superadmin/ }).click();
		await page.getByRole('button', { name: 'Terbitkan Grant' }).click();
		await page.getByText('sudah memiliki hak akses').waitFor();
		assert.equal(await page.getByRole('button', { name: 'Perpanjang Akses' }).count(), 0);
		await shot(page, `cs005-${device}-duplicate`);
		await page.getByRole('button', { name: '365 Hari' }).or(page.getByRole('button', { name: /1 Tahun/ })).first().click();
		await page.getByRole('button', { name: 'Terbitkan Grant' }).click();
		const extend = page.getByRole('button', { name: 'Perpanjang Akses' });
		await extend.waitFor();
		const count = async () => (await apiCall(`/academy/admin/grants?userId=${users.superadmin.id}`)).data.filter((g) => g.state === 'active').length;
		const before = await count();
		await shot(page, `cs005-${device}-extend`);
		await extend.click();
		// The modal closes only after every extension request has been answered.
		await page.getByRole('button', { name: /Terbitkan Grant|Menerbitkan/ }).waitFor({ state: 'hidden' });
		assert.ok((await count()) > before, 'extension recorded only after confirmation');
		assert.deepEqual(page.errors, []);
		await page.context().close();
	});
}
await browser.close();

console.log(`\nP01 E2E: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exitCode = 1;
