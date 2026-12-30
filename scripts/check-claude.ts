// Throwaway check: the key and model work, with structured output as the app will use it.
import Anthropic from "@anthropic-ai/sdk";
import { parseEnv } from "../lib/env-schema";
import { runCheck } from "./run-check";

runCheck("Claude API", async () => {
  const env = parseEnv(process.env, ["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"]);
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    timeout: 60_000,
    maxRetries: 1,
  });

  const message = await client.messages.create({
    model: env.ANTHROPIC_MODEL,
    max_tokens: 2000,
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: { greeting: { type: "string" } },
          required: ["greeting"],
          additionalProperties: false,
        },
      },
    },
    messages: [{ role: "user", content: "Write a five-word greeting." }],
  });

  if (message.stop_reason !== "end_turn") {
    throw new Error(
      `Unexpected stop_reason "${message.stop_reason}" (request ${message._request_id})`,
    );
  }
  const text = message.content.find((block) => block.type === "text")?.text;
  const { greeting } = JSON.parse(text ?? "{}") as { greeting?: unknown };
  if (typeof greeting !== "string") {
    throw new Error(`No structured output (request ${message._request_id})`);
  }
  console.log(`Model:   ${message.model}`);
  console.log(`Reply:   ${greeting}`);
  console.log(`Request: ${message._request_id}`);
});
