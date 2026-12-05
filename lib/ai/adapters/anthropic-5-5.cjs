'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const tariffRevision55 = 'anthropic-public-2026-12-05';
// USD micros per million tokens: input, output, 5m write, 1h write, read.
const tariffs55 = Object.freeze({
  'claude-haiku-5-5': Object.freeze([100000, 500000, 125000, 200000, 10000]),
  'claude-sonnet-5-5': Object.freeze([2000000, 10000000, 2500000, 4000000, 100000]),
  'claude-opus-5-5': Object.freeze([4000000, 20000000, 5000000, 8000000, 200000]),
});
const haikuLongRates = Object.freeze([500000, 2500000, 625000, 1000000, 50000]);
const isClaude55 = model => Object.hasOwn(tariffs55, model);
const rates55 = (model, promptTokens) => model === 'claude-haiku-5-5' && promptTokens > 100000n
  ? haikuLongRates : isClaude55(model) ? tariffs55[model] : undefined;

function thinking55(model) {
  const type = model === 'claude-haiku-5-5' ? 'disabled'
    : model === 'claude-sonnet-5-5' ? 'between_tools' : 'adaptive';
  return { thinking: { type }, output_config: { effort: 'low' } };
}

const thumbnailTasks = ['public.thumbnail-review', 'youtube.thumbnail-preview', 'youtube.thumbnail-review'];

// Count Tokens accepts embedded images only. Keep the two controlled synthetic
// fixtures identical at count and generation, without fetching a user URL.
function syntheticImage(url, request) {
  if (request.instructionsVersion !== 'synthetic-v1' ||
      !['public.thumbnail-review', 'youtube.thumbnail-review'].includes(request.taskType)) return null;
  const parsed = new URL(url);
  if (parsed.search || parsed.hash) return null;
  let bytes;
  if (parsed.pathname === '/ai-benchmark/clear-v1.png') {
    bytes = readFileSync(join(process.cwd(), 'public', 'ai-benchmark', 'clear-v1.png'));
  } else if (parsed.pathname === '/ai-benchmark/crowded-v1.png') {
    bytes = readFileSync(join(process.cwd(), 'public', 'ai-benchmark', 'crowded-v1.png'));
  } else {
    return null;
  }
  return { type: 'base64', media_type: 'image/png', data: bytes.toString('base64') };
}

module.exports = { tariffRevision55, isClaude55, rates55, thinking55, thumbnailTasks, syntheticImage };
