import "server-only";
import { z } from "zod";
import { COINGECKO_PLANS } from "@/types/coingecko";

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optionalSecret = z.preprocess(emptyToUndefined, z.string().min(1).optional());

const serverEnvSchema = z.object({
  COINGECKO_API_KEY: optionalSecret,
  COINGECKO_API_PLAN: z.preprocess(emptyToUndefined, z.enum(COINGECKO_PLANS).default("pro")),
  JUPITER_API_KEY: optionalSecret,
  GEMINI_API_KEY: optionalSecret,
  GEMINI_MODEL: optionalSecret,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/**
 * Parsed lazily so `next build` succeeds without secrets present;
 * features that need a key call `requireServerEnv` at request time.
 */
export function getServerEnv(): ServerEnv {
  cached ??= serverEnvSchema.parse(process.env);
  return cached;
}

export type SecretEnvKey = "COINGECKO_API_KEY" | "JUPITER_API_KEY" | "GEMINI_API_KEY";

/** Returns the secret or throws `MissingEnvError` — call at request time, not module load. */
export function requireServerEnv(key: SecretEnvKey): string {
  const value = getServerEnv()[key];
  if (value === undefined) {
    throw new MissingEnvError(key);
  }
  return value;
}

export class MissingEnvError extends Error {
  override readonly name = "MissingEnvError";
  constructor(readonly key: string) {
    super(`Missing required environment variable: ${key}. See .env.example.`);
  }
}
