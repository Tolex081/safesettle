import { NextResponse } from "next/server";
import type { z } from "zod";
import type { ApiErrorCode, ApiFailure, ApiSuccess, ApiValidationIssue } from "@/types/api";

const STATUS_BY_CODE: Readonly<Record<ApiErrorCode, number>> = {
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNSAFE_TOKEN: 422,
  RATE_LIMITED: 429,
  NOT_IMPLEMENTED: 501,
  UPSTREAM_ERROR: 502,
  MISCONFIGURED: 503,
  INTERNAL_ERROR: 500,
};

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiSuccess<T>>({ ok: true, data }, init);
}

export function jsonError(code: ApiErrorCode, message: string, issues?: ApiValidationIssue[]) {
  return NextResponse.json<ApiFailure>(
    { ok: false, error: { code, message, ...(issues ? { issues } : {}) } },
    { status: STATUS_BY_CODE[code] },
  );
}

export function toValidationIssues(error: z.ZodError): ApiValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join(".") || "(root)",
    message: issue.message,
  }));
}

type ParseResult<T> = { ok: true; data: T } | { ok: false; response: NextResponse<ApiFailure> };

function fromSafeParse<S extends z.ZodType>(schema: S, input: unknown): ParseResult<z.output<S>> {
  const result = schema.safeParse(input);
  return result.success
    ? { ok: true, data: result.data }
    : { ok: false, response: jsonError("INVALID_REQUEST", "Request validation failed", toValidationIssues(result.error)) };
}

/** Parse and validate a JSON request body. */
export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<ParseResult<z.output<S>>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, response: jsonError("INVALID_REQUEST", "Body must be valid JSON") };
  }
  return fromSafeParse(schema, body);
}

/** Parse and validate URL query parameters (single-valued). */
export function parseSearchParams<S extends z.ZodType>(
  request: Request,
  schema: S,
): ParseResult<z.output<S>> {
  return fromSafeParse(schema, Object.fromEntries(new URL(request.url).searchParams));
}

export function notImplemented(feature: string) {
  return jsonError("NOT_IMPLEMENTED", `${feature} is not implemented yet.`);
}
