import OpenAI from "openai";

import type { DetectedInventory } from "@/lib/contracts";
import { extractJson, normalizeVisionReply, VISION_SYSTEM_PROMPT, VISION_USER_PROMPT } from "@/lib/vision";

/** Server-only: reads secrets from the environment. Import only from route handlers. */
export function nebiusConfig() {
  const apiKey = process.env.NEBIUS_API_KEY;
  const model = process.env.NEBIUS_VISION_MODEL;
  const baseURL = process.env.NEBIUS_BASE_URL || "https://api.tokenfactory.nebius.com/v1/";
  if (!apiKey || !model) return null;
  return { apiKey, model, baseURL };
}

export async function analyzeWithNebius(
  image: { dataUrl: string; imageId: string },
  config: NonNullable<ReturnType<typeof nebiusConfig>>,
): Promise<DetectedInventory> {
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 45_000,
    maxRetries: 1,
  });

  const completion = await client.chat.completions.create({
    model: config.model,
    temperature: 0.2,
    max_tokens: 2000,
    response_format: { type: "json_object" },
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

  const text = completion.choices[0]?.message?.content ?? "";
  return normalizeVisionReply(extractJson(text), { imageId: image.imageId, model: config.model });
}
