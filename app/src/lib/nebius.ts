import OpenAI from "openai";

import type { DetectedInventory } from "@/lib/contracts";
import {
  extractJson,
  normalizeVisionReply,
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
): Promise<DetectedInventory> {
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 45_000,
    maxRetries: 1,
  });

  const request = (strict: boolean) =>
    client.chat.completions.create({
      model: config.model,
      temperature: 0.2,
      // Thinking eats the output budget on busy rooms (1.4k-2k+ tokens) and adds ~5s,
      // with no gain in detection quality for this task, so turn it off.
      reasoning_effort: "none",
      max_tokens: 3000,
      ...(strict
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
    });

  let completion;
  try {
    completion = await request(true);
  } catch (error) {
    // Some models reject guided JSON; the prompt alone still asks for JSON.
    if (!(error instanceof OpenAI.BadRequestError)) throw error;
    completion = await request(false);
  }

  const choice = completion.choices[0];
  if (choice?.finish_reason === "length") {
    throw new Error("Vision reply was cut off before the JSON finished.");
  }
  const text = choice?.message?.content ?? "";
  return normalizeVisionReply(extractJson(text), { imageId: image.imageId, model: config.model });
}
