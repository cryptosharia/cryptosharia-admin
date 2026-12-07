import test from 'node:test';
import assert from 'node:assert/strict';
import { GRANT_ELIGIBLE_ROLES, isAlreadyCovered } from '../src/lib/server/grantPolicy.ts';
import {
	articleProblem,
	COVER_MAX_BYTES,
	EDITOR_IMAGE_MAX_BYTES,
	imageProblem
} from '../src/lib/upload-limits.ts';
import { ROLE_PERMISSIONS } from '../src/lib/permissions.ts';

const now = Date.parse('2026-12-07T00:00:00Z');
const day = (n: number) => new Date(now + n * 86_400_000).toISOString();
const active = { state: 'active', startsAt: day(-1), expiresAt: day(30), createdAt: day(-1) };

test('P01: every known role is grant-eligible, and only known roles', () => {
	assert.deepEqual([...GRANT_ELIGIBLE_ROLES].sort(), Object.keys(ROLE_PERMISSIONS).sort());
});

test('P01: duplicate grant detection', () => {
	assert.equal(isAlreadyCovered([active], day(30), now), true);
	assert.equal(isAlreadyCovered([active], day(30.5), now), true, 'repeat of the same request');
	assert.equal(isAlreadyCovered([active], day(90), now), false, 'extension');
	assert.equal(isAlreadyCovered([], day(30), now), false);
	assert.equal(isAlreadyCovered([{ ...active, expiresAt: day(-0.5) }], day(0.2), now), false, 'expired');
	assert.equal(isAlreadyCovered([{ ...active, startsAt: day(5) }], day(10), now), false, 'not started');
	const revoked = { state: 'revoked', updatedAt: day(-0.5) };
	assert.equal(isAlreadyCovered([active, revoked], day(30), now), false, 'revocation wins');
	assert.equal(isAlreadyCovered([{ ...active, createdAt: day(-0.1) }, revoked], day(30), now), true);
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
