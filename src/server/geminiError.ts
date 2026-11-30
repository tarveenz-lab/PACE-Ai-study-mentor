export type GeminiErrorCode =
  | 'GEMINI_KEY_MISSING'
  | 'GEMINI_AUTH_ERROR'
  | 'GEMINI_MODEL_NOT_FOUND'
  | 'GEMINI_BAD_REQUEST'
  | 'GEMINI_RATE_LIMITED'
  | 'GEMINI_UPSTREAM_UNAVAILABLE'
  | 'GEMINI_NETWORK_ERROR'
  | 'GEMINI_PARSE_ERROR'
  | 'GEMINI_UNKNOWN_ERROR';

export interface ClassifiedApiError {
  httpStatus: number;
  errorCode: GeminiErrorCode;
  userMessage: string;
  upstreamStatus?: number;
  upstreamReason?: string;
  safeDetail: string;
}

export function redactSecrets(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED_KEY]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]');
}

interface ParsedUpstream {
  status?: number;
  reason?: string;
  message: string;
}

function parseUpstreamError(err: unknown): ParsedUpstream {
  const errObj = err as Record<string, unknown> | null;
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');

  let status: number | undefined =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
        ? errObj.code
        : undefined;
  let reason: string | undefined =
    typeof errObj?.status === 'string' ? errObj.status : undefined;
  let extractedMessage = rawMessage;

  // @google/genai ApiError often embeds a JSON payload inside err.message
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; status?: string; message?: string; details?: Array<{ reason?: string }> };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') status = parsed.error.code;
        if (typeof parsed.error.status === 'string') reason = parsed.error.status;
        if (typeof parsed.error.message === 'string') extractedMessage = parsed.error.message;
        const detailReason = parsed.error.details?.find((d) => typeof d?.reason === 'string')?.reason;
        if (detailReason) reason = detailReason;
      }
    } catch {
      // Keep rawMessage
    }
  }

  return {
    status,
    reason,
    message: redactSecrets(extractedMessage),
  };
}

export function classifyGeminiError(err: unknown): ClassifiedApiError {
  if (err instanceof SyntaxError) {
    return {
      httpStatus: 502,
      errorCode: 'GEMINI_PARSE_ERROR',
      userMessage: 'PACE returned an unexpected response format. Please try again.',
      safeDetail: redactSecrets(err.message),
    };
  }

  const parsed = parseUpstreamError(err);
  const haystack = `${parsed.reason ?? ''} ${parsed.message}`.toUpperCase();

  if (haystack.includes('GEMINI_API_KEY IS NOT CONFIGURED')) {
    return {
      httpStatus: 503,
      errorCode: 'GEMINI_KEY_MISSING',
      userMessage:
        'PACE mentor service is temporarily not connected. Please try again shortly.',
      safeDetail: parsed.message,
    };
  }

  if (
    parsed.status === 401 ||
    parsed.status === 403 ||
    haystack.includes('API_KEY_INVALID') ||
    haystack.includes('API KEY NOT VALID') ||
    haystack.includes('PERMISSION_DENIED') ||
    haystack.includes('UNAUTHENTICATED')
  ) {
    return {
      httpStatus: 403,
      errorCode: 'GEMINI_AUTH_ERROR',
      userMessage:
        'PACE mentor service could not authenticate right now. Please try again shortly.',
      upstreamStatus: parsed.status,
      upstreamReason: parsed.reason,
      safeDetail: parsed.message,
    };
  }

  if (
    parsed.status === 404 ||
    haystack.includes('NOT_FOUND') ||
    haystack.includes('IS NOT FOUND FOR API VERSION')
  ) {
    return {
      httpStatus: 502,
      errorCode: 'GEMINI_MODEL_NOT_FOUND',
      userMessage:
        'The mentor service model is currently unavailable. Please try again in a moment.',
      upstreamStatus: parsed.status ?? 404,
      upstreamReason: parsed.reason ?? 'NOT_FOUND',
      safeDetail: parsed.message,
    };
  }

  if (parsed.status === 429 || haystack.includes('RESOURCE_EXHAUSTED') || haystack.includes('QUOTA')) {
    return {
      httpStatus: 429,
      errorCode: 'GEMINI_RATE_LIMITED',
      userMessage:
        'PACE is getting a lot of requests right now. Wait a few seconds and try again.',
      upstreamStatus: parsed.status ?? 429,
      upstreamReason: parsed.reason ?? 'RESOURCE_EXHAUSTED',
      safeDetail: parsed.message,
    };
  }

  if (parsed.status === 400 || haystack.includes('INVALID_ARGUMENT')) {
    return {
      httpStatus: 400,
      errorCode: 'GEMINI_BAD_REQUEST',
      userMessage:
        'PACE could not process that request with Gemini. Please try rephrasing or retrying.',
      upstreamStatus: parsed.status ?? 400,
      upstreamReason: parsed.reason ?? 'INVALID_ARGUMENT',
      safeDetail: parsed.message,
    };
  }

  if (
    (parsed.status !== undefined && parsed.status >= 500) ||
    haystack.includes('UNAVAILABLE') ||
    haystack.includes('DEADLINE_EXCEEDED') ||
    haystack.includes('INTERNAL')
  ) {
    return {
      httpStatus: 503,
      errorCode: 'GEMINI_UPSTREAM_UNAVAILABLE',
      userMessage: 'Gemini service is temporarily busy. Please try again in a few seconds.',
      upstreamStatus: parsed.status,
      upstreamReason: parsed.reason,
      safeDetail: parsed.message,
    };
  }

  if (
    haystack.includes('FETCH FAILED') ||
    haystack.includes('ECONNREFUSED') ||
    haystack.includes('ENOTFOUND') ||
    haystack.includes('ETIMEDOUT')
  ) {
    return {
      httpStatus: 502,
      errorCode: 'GEMINI_NETWORK_ERROR',
      userMessage: 'Could not reach the Gemini API over the network. Please retry shortly.',
      safeDetail: parsed.message,
    };
  }

  return {
    httpStatus: 500,
    errorCode: 'GEMINI_UNKNOWN_ERROR',
    userMessage: 'PACE encountered an unexpected server error. Please try again in a moment.',
    upstreamStatus: parsed.status,
    upstreamReason: parsed.reason,
    safeDetail: parsed.message,
  };
}
