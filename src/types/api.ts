/** Uniform JSON envelope for every /api route. */

export const API_ERROR_CODES = [
  "INVALID_REQUEST",
  /** No valid wallet sign-in: sign in again with the wallet. */
  "UNAUTHORIZED",
  "NOT_FOUND",
  /** The resource exists but its state forbids the action (e.g. paying a PAID invoice). */
  "CONFLICT",
  "UNSAFE_TOKEN",
  "RATE_LIMITED",
  "UPSTREAM_ERROR",
  "MISCONFIGURED",
  "INTERNAL_ERROR",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiValidationIssue {
  path: string;
  message: string;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: {
    code: ApiErrorCode;
    message: string;
    issues?: ApiValidationIssue[];
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
