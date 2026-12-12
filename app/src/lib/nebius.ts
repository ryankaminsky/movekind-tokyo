import OpenAI from "openai";

import type { DetectedInventory } from "@/lib/contracts";
import {
  extractJson,
  normalizeVisionReply,
  visionBoxes,
  type ItemBox,
  VISION_JSON_SCHEMA,
  VISION_SYSTEM_PROMPT,
  VISION_USER_PROMPT,
} from "@/lib/vision";

/** Server-only: reads secrets from the environment. Import only from route handlers. */
export function nebiusConfig() {
  const apiKey = process.env.NEBIUS_API_KEY;
  const model = process.env.NEBIUS_VISION_MODEL;
  const baseURL = process.env.NEBIUS_BASE_URL || "https://api.tokenfactory.nebius.com/v1/";
  if (!apiKey || !model) return null;
  return { apiKey, model, baseURL };
}

type Config = NonNullable<ReturnType<typeof nebiusConfig>>;

export async function analyzeWithNebius(
  image: { dataUrl: string; imageId: string },
  config: Config,
): Promise<{ inventory: DetectedInventory; boxes: Record<string, ItemBox> }> {
  const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseURL, maxRetries: 0 });

  // Thinking gives richer names/notes but can use 1.5k-3k+ tokens on a busy room,
  // so it gets a large budget; if it still runs out, a fast no-thinking pass answers.
  const request = (opts: { strict: boolean; think: boolean }) =>
    client.chat.completions.create(
      {
        model: config.model,
        temperature: 0.2,
        ...(opts.think ? { max_tokens: 8000 } : { reasoning_effort: "none" as const, max_tokens: 3000 }),
        ...(opts.strict
          ? {
              response_format: {
                type: "json_schema" as const,
                json_schema: { name: "inventory", strict: true, schema: VISION_JSON_SCHEMA },
              },
            }
          : {}),
        messages: [
          { role: "system", content: VISION_SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: VISION_USER_PROMPT },
              { type: "image_url", image_url: { url: image.dataUrl } },
            ],
          },
        ],
      },
      { timeout: opts.think ? 35_000 : 20_000 },
    );

  const attempt = async (think: boolean) => {
    let completion;
    try {
      completion = await request({ strict: true, think });
    } catch (error) {
      // Some models reject guided JSON; the prompt alone still asks for JSON.
      if (!(error instanceof OpenAI.BadRequestError)) throw error;
      completion = await request({ strict: false, think });
    }
    const choice = completion.choices[0];
    if (choice?.finish_reason === "length") {
      throw new Error("Vision reply was cut off before the JSON finished.");
    }
    return extractJson(choice?.message?.content ?? "");
  };

  let reply: unknown;
  try {
    reply = await attempt(true);
  } catch (error) {
    console.warn("[analyze] thinking pass failed, retrying fast:", error instanceof Error ? error.message : error);
    reply = await attempt(false);
  }
  return {
    inventory: normalizeVisionReply(reply, { imageId: image.imageId, model: config.model }),
    boxes: visionBoxes(reply),
  };
}
