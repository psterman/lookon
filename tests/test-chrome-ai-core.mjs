/** node tests/test-chrome-ai-core.mjs */
import assert from 'node:assert/strict';
import {
  normalizeAvailStatus,
  probeApiAvailability,
  probeCreateFallback,
  lmOptions,
  sumOptions,
  chromeMajorVersion,
  formatChromeAiDiagnose,
  isChromeAiDiskFullError,
  CHROME_AI_MIN_MAJOR,
} from '../src/providers/chrome-ai-core.js';

assert.equal(CHROME_AI_MIN_MAJOR, 138);
assert.equal(chromeMajorVersion('Mozilla/5.0 Chrome/158.0.0.0'), 158);
assert.equal(chromeMajorVersion('Mozilla/5.0'), 0);

assert.equal(normalizeAvailStatus('available'), 'available');
assert.equal(normalizeAvailStatus('readily'), 'available');
assert.equal(normalizeAvailStatus('downloadable'), 'downloadable');
assert.equal(normalizeAvailStatus('after-download'), 'downloadable');
assert.equal(normalizeAvailStatus('downloading'), 'downloading');
assert.equal(normalizeAvailStatus('unavailable'), 'unavailable');
assert.equal(normalizeAvailStatus('no'), 'unavailable');
assert.equal(normalizeAvailStatus(null), 'unavailable');
assert.equal(normalizeAvailStatus({ available: 'readily' }), 'available');
assert.equal(normalizeAvailStatus({ available: 'after-download' }), 'downloadable');

const enOnly = lmOptions({}, ['en']);
assert.deepEqual(enOnly.expectedInputs[0].languages, ['en']);
assert.deepEqual(enOnly.expectedOutputs[0].languages, ['en']);

const sumEn = sumOptions({ type: 'tldr' }, ['en']);
assert.deepEqual(sumEn.expectedInputLanguages, ['en']);
assert.equal(sumEn.outputLanguage, 'en');

// Multi-lang unavailable, en-only available → must pick en-only
{
  const calls = [];
  const api = {
    async availability(opts) {
      calls.push(opts);
      const langs =
        (opts &&
          opts.expectedInputs &&
          opts.expectedInputs[0] &&
          opts.expectedInputs[0].languages) ||
        [];
      if (Array.isArray(langs) && langs.length > 1) return 'unavailable';
      if (Array.isArray(langs) && langs.length === 1 && langs[0] === 'en') return 'available';
      return 'unavailable';
    },
  };
  const probe = await probeApiAvailability(api, () => [
    lmOptions({}, ['en', 'ja', 'es', 'de', 'fr']),
    lmOptions({}, ['en']),
    {},
  ]);
  assert.equal(probe.status, 'available');
  assert.deepEqual(probe.opts.expectedInputs[0].languages, ['en']);
  assert.ok(calls.length >= 2, 'should fall back after multi-lang miss');
}

// Legacy capabilities() path
{
  const api = {
    async capabilities() {
      return { available: 'readily' };
    },
  };
  const probe = await probeApiAvailability(api, () => [lmOptions({}, ['en'])]);
  assert.equal(probe.status, 'available');
  assert.ok(probe.opts);
}

// Installed model reported as downloadable still counts as ready-ish for probe
{
  const api = {
    async availability() {
      return 'downloadable';
    },
  };
  const probe = await probeApiAvailability(api, () => [null]);
  assert.equal(probe.status, 'downloadable');
}

// create() fallback when availability lies (force gesture for Node)
{
  const api = {
    async availability() {
      return 'unavailable';
    },
    async create() {
      return { destroy() {} };
    },
  };
  assert.equal(
    await probeCreateFallback(api, lmOptions({}, ['en']), null, { hasGesture: false }),
    null
  );
  const created = await probeCreateFallback(api, lmOptions({}, ['en']), null, {
    hasGesture: true,
  });
  assert.ok(created);
  assert.equal(created.status, 'available');
}

assert.match(
  formatChromeAiDiagnose({
    chromeMajor: 158,
    hasLanguageModel: false,
    hasSummarizer: false,
    prompt: 'unavailable',
    summarizer: 'unavailable',
    reason: 'api_missing',
  }),
  /LM:no/
);

assert.equal(
  isChromeAiDiskFullError(
    'The device does not have enough disk space to initialize the on-device model.'
  ),
  true
);
assert.equal(isChromeAiDiskFullError('unsupported language'), false);

console.log('test-chrome-ai-core: ok');
