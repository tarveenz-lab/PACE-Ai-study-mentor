import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGeminiError, redactSecrets } from './geminiError';
import { parseModelJson, runWithModelFallback, runWithRetry } from './geminiClient';

test('redactSecrets strips Google API keys and bearer tokens cleanly', () => {
  const sample = 'Request failed for https://example.com?key=AIzaSyDummySecretValue123456789 with Bearer tok_abc123';
  const cleaned = redactSecrets(sample);
  assert.equal(cleaned.includes('AIzaSyDummySecretValue123456789'), false);
  assert.equal(cleaned.includes('tok_abc123'), false);
});

test('classifyGeminiError maps upstream 400, 403, 404, 429, and 503 accurately', () => {
  const e400 = classifyGeminiError(new Error('{"error":{"code":400,"status":"INVALID_ARGUMENT","message":"Unknown name speechMetadata"}}'));
  assert.equal(e400.httpStatus, 400);
  assert.equal(e400.errorCode, 'GEMINI_BAD_REQUEST');

  const e403 = classifyGeminiError(new Error('{"error":{"code":403,"status":"PERMISSION_DENIED","message":"API key not valid"}}'));
  assert.equal(e403.httpStatus, 403);
  assert.equal(e403.errorCode, 'GEMINI_AUTH_ERROR');

  const e404 = classifyGeminiError(new Error('{"error":{"code":404,"status":"NOT_FOUND","message":"models/foo is not found"}}'));
  assert.equal(e404.httpStatus, 502);
  assert.equal(e404.errorCode, 'GEMINI_MODEL_NOT_FOUND');

  const e429 = classifyGeminiError(new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded"}}'));
  assert.equal(e429.httpStatus, 429);
  assert.equal(e429.errorCode, 'GEMINI_RATE_LIMITED');

  const e503 = classifyGeminiError(new Error('{"error":{"code":503,"status":"UNAVAILABLE","message":"High demand"}}'));
  assert.equal(e503.httpStatus, 503);
  assert.equal(e503.errorCode, 'GEMINI_UPSTREAM_UNAVAILABLE');

  const eMissing = classifyGeminiError(new Error('GEMINI_API_KEY is not configured on the server.'));
  assert.equal(eMissing.httpStatus, 503);
  assert.equal(eMissing.errorCode, 'GEMINI_KEY_MISSING');
});

test('parseModelJson parses plain JSON and fenced JSON cleanly', () => {
  assert.deepEqual(parseModelJson<{ ok: boolean }>('{"ok":true}'), { ok: true });
  assert.deepEqual(parseModelJson<{ ok: boolean }>('```json\n{"ok":true}\n```'), { ok: true });
  assert.throws(() => parseModelJson(''), SyntaxError);
});

test('runWithRetry retries transient 503 and succeeds on recovery', async () => {
  let attempts = 0;
  const result = await runWithRetry(
    async () => {
      attempts++;
      if (attempts === 1) {
        throw new Error('{"error":{"code":503,"status":"UNAVAILABLE","message":"Busy"}}');
      }
      return 'recovered';
    },
    { maxRetries: 2, baseDelayMs: 5 },
  );
  assert.equal(result, 'recovered');
  assert.equal(attempts, 2);
});

test('runWithModelFallback falls back to secondary model on persistent 503 but does not swallow 400', async () => {
  const res = await runWithModelFallback(
    async () => {
      throw new Error('{"error":{"code":503,"status":"UNAVAILABLE","message":"High demand"}}');
    },
    async () => 'fallback-ok',
    { maxRetries: 0, baseDelayMs: 5 },
  );
  assert.equal(res.data, 'fallback-ok');
  assert.equal(res.usedFallback, true);

  await assert.rejects(
    () =>
      runWithModelFallback(
        async () => {
          throw new Error('{"error":{"code":400,"status":"INVALID_ARGUMENT","message":"Bad field"}}');
        },
        async () => 'should-not-run',
        { maxRetries: 0, baseDelayMs: 5 },
      ),
  );
});
