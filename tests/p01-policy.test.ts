import test from 'node:test';
import assert from 'node:assert/strict';
import { GRANT_ELIGIBLE_ROLES } from '../src/lib/server/grantPolicy.ts';
import { createGate } from '../src/lib/server/uploadGate.ts';
import {
	articleProblem,
	COVER_MAX_BYTES,
	EDITOR_IMAGE_MAX_BYTES,
	imageProblem
} from '../src/lib/upload-limits.ts';
import { ROLE_PERMISSIONS } from '../src/lib/permissions.ts';

test('P01: every known role is grant-eligible, and only known roles', () => {
	assert.deepEqual([...GRANT_ELIGIBLE_ROLES].sort(), Object.keys(ROLE_PERMISSIONS).sort());
});

test('P01: image limits and types', () => {
	const image = (size: number, type = 'image/png') => ({ size, type });
	assert.equal(imageProblem(image(COVER_MAX_BYTES), COVER_MAX_BYTES, 'x'), null);
	assert.match(imageProblem(image(COVER_MAX_BYTES + 1), COVER_MAX_BYTES, 'x')!, /4 MB/);
	assert.match(imageProblem(image(1, 'application/pdf'), COVER_MAX_BYTES, 'x')!, /harus berupa gambar/);
});

test('P01: article text limit counts bytes', () => {
	const form = (content: string) => {
		const data = new FormData();
		data.set('content', content);
		return data;
	};
	assert.equal(articleProblem(form('a'.repeat(900_000))), null);
	assert.match(articleProblem(form('é'.repeat(600_000)))!, /terlalu besar/);
});

test('P01: configured body limit covers uploads and stays under the 20m edge proxy', async () => {
	const { readFile } = await import('node:fs/promises');
	const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
	const limit = Number(dockerfile.match(/BODY_SIZE_LIMIT=(\d+)M/)![1]) * 1024 * 1024;
	assert.ok(limit > EDITOR_IMAGE_MAX_BYTES + 64 * 1024);
	assert.ok(limit < 20 * 1024 * 1024);
});

test('P01: upload gate bounds concurrency, queues, and refuses overflow', async () => {
	const acquire = createGate(2, 1, 50);
	const first = (await acquire())!;
	const second = (await acquire())!;
	let entered = false;
	const queued = acquire().then((release) => ((entered = true), release!));
	assert.equal(await acquire(), null, 'queue full');
	assert.equal(entered, false, 'still waiting');
	first();
	first(); // a double release must not free a second slot
	const third = await queued;
	assert.equal(await acquire(), null, 'waits, then times out');
	const aborted = new AbortController();
	const leaving = acquire(aborted.signal);
	aborted.abort();
	assert.equal(await leaving, null);
	second();
	third();
	assert.ok(await acquire(), 'slots come back');
});
