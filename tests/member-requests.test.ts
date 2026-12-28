import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCalendarMonths } from '../src/lib/grantDuration.ts';
import { formatLessonMaterial, splitLessonMaterial } from '../src/lib/lessonMaterials.ts';

const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

test('six months keeps the calendar day and time', () => {
	const end = addCalendarMonths(new Date(2026, 11, 28, 18, 10), 6);
	assert.deepEqual(ymd(end), [2027, 6, 28]);
	assert.equal(end.getHours(), 18);
});

test('six months never spills past a shorter month', () => {
	assert.deepEqual(ymd(addCalendarMonths(new Date(2026, 7, 31), 6)), [2027, 2, 28]);
	assert.deepEqual(ymd(addCalendarMonths(new Date(2027, 7, 31), 6)), [2028, 2, 29]);
});

test('lesson material round-trips and rejects unsafe links', () => {
	const ref = formatLessonMaterial('Slide | Bab 1', 'https://drive.google.com/file/d/x/view');
	assert.equal(ref, 'Slide Bab 1 | https://drive.google.com/file/d/x/view');
	assert.deepEqual(splitLessonMaterial(ref!), {
		title: 'Slide Bab 1',
		link: 'https://drive.google.com/file/d/x/view'
	});
	for (const bad of ['', 'drive.google.com/x', 'http://example.com/a.pdf', 'javascript:alert(1)'])
		assert.equal(formatLessonMaterial('Slide', bad), null);
	assert.equal(formatLessonMaterial('  ', 'https://example.com/a.pdf'), null);
});
