import type { FieldViolation, ProblemDetailPayload } from './types';

interface ApiErrorOptions {
  status: number;
  type?: string;
  title?: string;
  detail?: string;
  errors?: FieldViolation[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail: string;
  readonly errors: FieldViolation[];

  constructor(options: ApiErrorOptions) {
    const detail = options.detail ?? options.title ?? 'Request failed.';
    super(detail);
    this.name = 'ApiError';
    this.status = options.status;
    this.type = options.type ?? 'about:blank';
    this.title = options.title ?? 'Request failed';
    this.detail = detail;
    this.errors = options.errors ?? [];
  }

  static network(): ApiError {
    return new ApiError({
      status: 0,
      type: 'urn:eyerov:problem:network',
      title: 'Network error',
      detail: 'Unable to reach the server. Check your connection and try again.',
    });
  }

  static unexpected(status: number): ApiError {
    return new ApiError({
      status,
      title: 'Unexpected response',
      detail: `The server returned an unexpected response (HTTP ${status}).`,
    });
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : ApiError.network();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFieldViolations(value: unknown): FieldViolation[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (isRecord(item) && typeof item.field === 'string' && typeof item.message === 'string') {
      return [{ field: item.field, message: item.message }];
    }
    return [];
  });
}

function asProblemDetail(payload: unknown): ProblemDetailPayload | null {
  if (!isRecord(payload)) {
    return null;
  }
  const problem: ProblemDetailPayload = {};
  if (typeof payload.type === 'string') problem.type = payload.type;
  if (typeof payload.title === 'string') problem.title = payload.title;
  if (typeof payload.detail === 'string') problem.detail = payload.detail;
  if (typeof payload.instance === 'string') problem.instance = payload.instance;
  if (typeof payload.status === 'number') problem.status = payload.status;
  const errors = asFieldViolations(payload.errors);
  if (errors.length > 0) problem.errors = errors;
  return problem;
}

function fallbackCopy(status: number): { title: string; detail: string; type: string } {
  switch (status) {
    case 400:
      return {
        title: 'Bad Request',
        detail: 'The request could not be processed.',
        type: 'urn:eyerov:problem:bad-request',
      };
    case 401:
      return {
        title: 'Unauthorized',
        detail: 'Authentication is required or your session has expired.',
        type: 'urn:eyerov:problem:unauthorized',
      };
    case 403:
      return {
        title: 'Forbidden',
        detail: 'You do not have permission to perform this action.',
        type: 'urn:eyerov:problem:forbidden',
      };
    case 404:
      return {
        title: 'Not Found',
        detail: 'The requested resource was not found.',
        type: 'urn:eyerov:problem:not-found',
      };
    case 409:
      return {
        title: 'Conflict',
        detail: 'The resource was modified by another request. Refresh and try again.',
        type: 'urn:eyerov:problem:conflict',
      };
    case 415:
      return {
        title: 'Unsupported Media Type',
        detail: 'Content type is not supported. Use application/json.',
        type: 'urn:eyerov:problem:unsupported-media-type',
      };
    case 500:
      return {
        title: 'Internal Server Error',
        detail: 'An unexpected error occurred.',
        type: 'urn:eyerov:problem:internal-error',
      };
    default:
      return {
        title: 'Request failed',
        detail: `The request failed (HTTP ${status}).`,
        type: 'about:blank',
      };
  }
}

export function apiErrorFromPayload(status: number, payload: unknown): ApiError {
  const problem = asProblemDetail(payload);
  const fallback = fallbackCopy(status);
  if (!problem) {
    return new ApiError({ status, ...fallback });
  }
  return new ApiError({
    status,
    type: problem.type ?? fallback.type,
    title: problem.title ?? fallback.title,
    detail: problem.detail ?? fallback.detail,
    errors: problem.errors,
  });
}
