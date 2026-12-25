import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db/index.js';
import { createLlm } from '../src/pipeline/llm.js';

test('a paused AI is unavailable and refuses calls until resumed', async () => {
  const db = openDb(':memory:', 'test');
  const llm = createLlm(db, { geminiApiKey: 'AIza' + 'x'.repeat(35), llmTimeoutMs: 1000, llmDailyBudgetUsd: 3, llmMonthlyBudgetUsd: 60 });
  assert.equal(llm.paused, false);
  llm.pause();
  assert.equal(llm.available, false);
  assert.equal(llm.paused, true);
  await assert.rejects(llm.structured({ purpose: 't', system: 's', user: 'u', schema: { type: 'object' } }), /paused/);
  llm.resume();
  assert.equal(llm.paused, false);
});
