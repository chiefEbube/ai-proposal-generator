import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { getEnv } from "@/lib/env";
import type { IntakeValues } from "@/lib/intake";
import { GENERATE_SYSTEM, generateMessage } from "@/lib/prompts/generate-proposal";
import {
  generationSchema,
  type Gap,
  type ProposalContent,
} from "@/lib/proposal/content";

// With one retry this stays inside the page's maxDuration of 300 seconds.
const TIMEOUT_MS = 120_000;

export type Generation =
  | {
      ok: true;
      content: ProposalContent;
      gaps: Gap[];
      model: string;
      requestId: string | null;
    }
  | { ok: false; code: string; message: string; requestId: string | null };

/** One call to Claude. Failures are returned, never thrown. */
export async function generateContent(
  values: IntakeValues,
): Promise<Generation> {
  let requestId: string | null = null;
  const fail = (code: string, message: string): Generation => ({
    ok: false,
    code,
    message,
    requestId,
  });

  try {
    const env = getEnv();
    const client = new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      timeout: TIMEOUT_MS,
      maxRetries: 1,
    });
    // Not parse(): it throws on cut-off JSON before stop_reason can be read.
    const response = await client.beta.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 16_000,
      // A refused request is retried on the model Anthropic recommends.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: GENERATE_SYSTEM,
      messages: [{ role: "user", content: generateMessage(values) }],
      output_config: {
        effort: "medium",
        format: zodOutputFormat(generationSchema),
      },
    });
    requestId = response._request_id ?? null;

    switch (response.stop_reason) {
      case "end_turn":
        break;
      case "max_tokens":
        return fail("truncated", "Claude's reply was cut off before it finished.");
      case "refusal":
        return fail("refused", "Claude declined to write this proposal.");
      default:
        return fail(
          response.stop_reason ?? "no_stop_reason",
          "Claude did not return a usable proposal.",
        );
    }

    // After a fallback, only what follows the last switch is the answer.
    const start =
      response.content.findLastIndex((block) => block.type === "fallback") + 1;
    const reply = response.content
      .slice(start)
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");

    let json: unknown;
    try {
      json = JSON.parse(reply);
    } catch {
      return fail("invalid_output", "Claude's reply could not be read.");
    }
    const parsed = generationSchema.safeParse(json);
    if (!parsed.success) {
      return fail("invalid_output", "Claude's reply was incomplete.");
    }
    const { gaps, ...content } = parsed.data;
    return { ok: true, content, gaps, model: response.model, requestId };
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      requestId = error.requestID ?? null;
      // The API's own description. It does not repeat the proposal's text.
      console.error("Claude call failed", error.status, requestId, error.message);
    } else {
      console.error(
        "Claude call failed",
        error instanceof Error ? error.message : "",
      );
    }
    return fail(...describe(error));
  }
}

/** Most specific first: a timeout is also a connection error. */
function describe(error: unknown): [code: string, message: string] {
  if (error instanceof Anthropic.AuthenticationError) {
    return ["authentication", "Claude rejected the API key. Check ANTHROPIC_API_KEY."];
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return ["permission", "The API key is not allowed to make this request."];
  }
  if (error instanceof Anthropic.NotFoundError) {
    return ["model_not_found", "The model was not found. Check ANTHROPIC_MODEL."];
  }
  if (error instanceof Anthropic.RateLimitError) {
    return ["rate_limit", "Claude's rate limit was reached. Wait a minute and try again."];
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return ["timeout", "Claude took too long to reply."];
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return ["connection", "Could not connect to Claude."];
  }
  if (error instanceof Anthropic.APIError) {
    return error.status && error.status >= 500
      ? ["unavailable", "Claude is unavailable or overloaded. Try again shortly."]
      : [`http_${error.status}`, "Claude rejected the request."];
  }
  return ["unexpected", "Generation failed unexpectedly."];
}
