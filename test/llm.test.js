'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const llm = require('../server/llm');

test('no key => LLM layer is off and returns null', async () => {
  assert.equal(llm.provider({}), null);
  assert.equal(await llm.extractProfile('hello', { env: {} }), null);
});

test('with a key, a mocked chat completion is validated and sanitised', async () => {
  const fetchImpl = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ level: 'beginner', city: 'Kanpur', goal: 'bogus', time: { hour: 19 }, budget: { amount: 500, per: 'month' } }) } }] }) });
  const p = await llm.extractProfile('x', { env: { GROQ_API_KEY: 'test' }, fetchImpl });
  assert.deepEqual(p, { level: 'beginner', city: 'Kanpur', time: { hour: 19, minute: 0 }, budget: { amount: 500, per: 'month' } });
});

test('LLM failure falls back silently', async () => {
  const p = await llm.extractProfile('x', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async () => { throw new Error('boom'); } });
  assert.equal(p, null);
});
