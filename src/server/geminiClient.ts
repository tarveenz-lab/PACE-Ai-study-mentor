import { GoogleGenAI } from '@google/genai';
import { classifyGeminiError } from './geminiError.ts';

export const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_TEXT_MODEL = 'gemini-3.1-flash-lite';
export const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

export function createGeminiClient(apiVersion?: 'v1' | 'v1beta'): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isTransientRetryable(err: unknown): boolean {
  const classified = classifyGeminiError(err);
  return (
    classified.errorCode === 'GEMINI_UPSTREAM_UNAVAILABLE' ||
    classified.errorCode === 'GEMINI_NETWORK_ERROR' ||
    classified.errorCode === 'GEMINI_RATE_LIMITED'
  );
}

export function parseModelJson<T>(rawText: string | undefined): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new SyntaxError('Empty response text from Gemini model.');
  }
  // Strip optional ```json ... ``` fence if model wraps JSON output
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const jsonBody = fenceMatch ? fenceMatch[1].trim() : trimmed;
  return JSON.parse(jsonBody) as T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWithRetry<T>(
  operation: () => Promise<T>,
  options: { maxRetries?: number; baseDelayMs?: number } = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 400;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries && isTransientRetryable(err)) {
        await sleep(baseDelayMs * Math.pow(2, attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function runWithModelFallback<T>(
  primaryOp: () => Promise<T>,
  fallbackOp: () => Promise<T>,
  options: { maxRetries?: number; baseDelayMs?: number } = {},
): Promise<{ data: T; usedFallback: boolean }> {
  try {
    const data = await runWithRetry(primaryOp, {
      maxRetries: options.maxRetries ?? 1,
      baseDelayMs: options.baseDelayMs ?? 450,
    });
    return { data, usedFallback: false };
  } catch (primaryErr) {
    const classified = classifyGeminiError(primaryErr);
    if (
      classified.errorCode === 'GEMINI_UPSTREAM_UNAVAILABLE' ||
      classified.errorCode === 'GEMINI_MODEL_NOT_FOUND' ||
      classified.errorCode === 'GEMINI_RATE_LIMITED'
    ) {
      const data = await runWithRetry(fallbackOp, {
        maxRetries: 1,
        baseDelayMs: options.baseDelayMs ?? 450,
      });
      return { data, usedFallback: true };
    }
    throw primaryErr;
  }
}
