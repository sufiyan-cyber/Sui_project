/**
 * LLM client for the Aegis demo agents.
 *
 * Uses Groq's OpenAI-compatible Chat Completions API (free tier). Configure with
 * GROQ_API_KEY (+ optional GROQ_MODEL). Because the endpoint is OpenAI-compatible,
 * the same code works with any OpenAI-style provider by overriding GROQ_BASE_URL.
 *
 * If no key is set, agents fall back to a clearly-labeled simulated trace; the
 * on-chain + slash path is identical either way.
 */
import { GROQ_API_KEY, GROQ_MODEL, GROQ_BASE_URL } from './config.js';

export function hasLLM(): boolean {
  return Boolean(GROQ_API_KEY);
}

export function llmName(): string {
  return GROQ_MODEL;
}

/** Ask the model for a JSON object response. Returns the raw message content. */
export async function chatJSON(system: string, user: string, maxTokens = 1024): Promise<string> {
  const res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      max_tokens: maxTokens,
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  const json: any = await res.json();
  return json.choices?.[0]?.message?.content ?? '';
}

/** Best-effort extraction of a JSON object from a model reply. */
export function extractJson(text: string): any {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('no JSON in model output');
  return JSON.parse(text.slice(start, end + 1));
}
