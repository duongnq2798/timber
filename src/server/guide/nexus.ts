import OpenAI from "openai";
import type { GuideMessage } from "./prompt";

const BASE_URL = "https://api.fireworks.ai/inference/v1";
const MODEL = "auto";
const TIMEOUT_MS = 20_000;

export async function* streamNexus(
  messages: GuideMessage[],
  options: { apiKey: string; signal?: AbortSignal },
): AsyncIterable<string> {
  const client = new OpenAI({
    apiKey: options.apiKey,
    baseURL: BASE_URL,
    timeout: TIMEOUT_MS,
  });

  const stream = await client.chat.completions.create(
    {
      model: MODEL,
      messages,
      temperature: 0.2,
      max_tokens: 400,
      stream: true,
    },
    { signal: options.signal },
  );

  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content;
    if (typeof content === "string" && content.length > 0) {
      yield content;
    }
  }
}
