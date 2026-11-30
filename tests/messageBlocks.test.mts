/**
 * Chat bubbles render model output as paragraphs and lists, not one run-on line.
 * No model, no network. Run: npm run test:unit
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlocks } from '../src/lib/messageBlocks.ts';

test('splits dash bullets into a list', () => {
  const b = parseBlocks('- **One**: a\n- **Two**: b\n- **Three**: c');
  assert.equal(b.length, 1);
  assert.equal(b[0].kind, 'ul');
  assert.equal((b[0] as { items: string[] }).items.length, 3);
});

test('keeps an intro paragraph before a list', () => {
  const b = parseBlocks('Here is the plan:\n1. Survey\n2. Prototype');
  assert.deepEqual(b.map((x) => x.kind), ['p', 'ol']);
});

test('blank lines separate paragraphs; plain text stays a paragraph', () => {
  const b = parseBlocks('first\n\nsecond line\nthird line');
  assert.deepEqual(b.map((x) => x.kind), ['p', 'p']);
  assert.equal((b[1] as { text: string }).text, 'second line\nthird line');
});

test('a hyphen inside a sentence is not a bullet', () => {
  assert.equal(parseBlocks('a well-known fix - quick')[0].kind, 'p');
});

test('empty input gives no blocks', () => {
  assert.deepEqual(parseBlocks(''), []);
});
