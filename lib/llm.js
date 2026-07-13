import { OpenAI } from 'openai';

const DEFAULT_MODEL = 'openrouter/free';
const MAX_RETRIES = 3;

function getClient() {
  const apiKey = process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not set');
  }
  return new OpenAI({
    apiKey,
    baseURL: 'https://openrouter.ai/api/v1',
    defaultHeaders: {
      'HTTP-Referer': 'https://the-hive.dev',
      'X-Title': 'The Hive Slack Agent',
    },
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withJsonInstruction(messages) {
  const first = messages[0];
  const instruction =
    'Return only raw JSON. Do not wrap the JSON in markdown code fences or add any commentary outside the JSON object.';
  if (first?.role === 'system') {
    return [{ ...first, content: `${first.content}\n\n${instruction}` }, ...messages.slice(1)];
  }
  return [{ role: 'system', content: instruction }, ...messages];
}

/**
 * Call the configured OpenRouter chat model. Returns the raw text content.
 * Set HIVE_LLM_MODEL to override the default model.
 */
export async function llmChat(messages, options = {}) {
  const model = process.env.HIVE_LLM_MODEL || DEFAULT_MODEL;
  const client = getClient();

  let lastErr;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: options.json ? withJsonInstruction(messages) : messages,
        temperature: options.temperature ?? 0.2,
        response_format: options.json ? { type: 'json_object' } : undefined,
      });
      return completion.choices[0]?.message?.content ?? '';
    } catch (err) {
      lastErr = err;
      if (err.status === 429 && attempt < MAX_RETRIES) {
        const retryAfter = Number(err.headers?.['retry-after']) || 5;
        await sleep(retryAfter * 1000);
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}

/**
 * Strip markdown code fences and common trailing noise from an LLM response.
 */
function cleanJsonPayload(text) {
  let cleaned = text
    .replace(/^```[a-zA-Z0-9]*\s*/m, '')
    .replace(/```\s*$/m, '')
    .trim();
  cleaned = cleaned.replace(/,\s*([\]}])/g, '$1');
  return cleaned;
}

/**
 * Robust JSON extraction from an LLM response.
 * Strips markdown fences, fixes trailing commas, and tries to escape stray newlines.
 * If parsing still fails, returns `{ _parseFailed: true, _raw: cleanedText }`
 * so callers can fall back gracefully instead of crashing.
 */
export function safeExtractJson(text) {
  if (!text) return { _parseFailed: true, _raw: '' };

  const cleaned = cleanJsonPayload(text);

  try {
    return JSON.parse(cleaned);
  } catch {
    try {
      return JSON.parse(cleaned.replace(/\n/g, '\\n'));
    } catch {
      return { _parseFailed: true, _raw: cleaned };
    }
  }
}

/**
 * @deprecated Use safeExtractJson for agent payloads.
 */
export function extractJson(text) {
  return safeExtractJson(text);
}
