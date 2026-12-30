import "server-only";
import { parseEnv, type Env } from "./env-schema";

let cached: Env | undefined;

/** Validated environment for server code. Throws an EnvError naming any problem. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
