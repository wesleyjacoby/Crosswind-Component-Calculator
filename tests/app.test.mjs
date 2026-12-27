import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('version.js and package.json agree', () => {
	assert.equal(read('js/version.js').match(/VERSION = '([^']+)'/)[1], JSON.parse(read('package.json')).version);
});

test('the offline list names real files and every script', () => {
	const files = [...read('sw.js').match(/const FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
	for (const file of files) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
	for (const script of readdirSync(new URL('../js/', import.meta.url))) assert.ok(files.includes(`js/${script}`), script);
});
