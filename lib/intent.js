import { llmChat } from './llm.js';

const BUILD_KEYWORDS = /\b(build|create|make|generate|implement|code|write|add|develop)\b/i;
const CAPABILITY_KEYWORDS =
  /\b(what can you do|capabilities|what do you do|what can you build|help|features|who are you)\b/i;
const GREETING_KEYWORDS = /\b(hi|hello|hey|good morning|good afternoon|good evening|what's up)\b/i;

const CLASSIFIER_SYSTEM = `You are an intent classifier for The Hive, a Slack-native multi-agent engineering swarm.

Classify the user's message into exactly one category:
- 'BUILD' if the user is explicitly commanding you to write code or build/generate a software feature (e.g., "build an Express endpoint", "create a login page", "write a test").
- 'CAPABILITIES' if the user is asking what you can do, requesting help, or asking about your features (e.g., "what can you do?", "show capabilities", "help", "who are you?").
- 'CHAT' if the user is saying hello or making general conversation (e.g., "hi", "hello", "how are you?").

Return ONLY the uppercase word BUILD, CAPABILITIES, or CHAT. No JSON, no explanation, no punctuation.`;

const CHAT_SYSTEM = `You are The Hive, a friendly Slack assistant and multi-agent engineering swarm.
The user sent a general message. Reply briefly, warmly, and helpfully. Mention that you can build software features end-to-end when asked with a clear instruction like "build an Express endpoint that returns the current time" or by using the /hive-build command. Do not generate code or files in this reply.`;

const FALLBACK_CHAT_REPLY =
  'Hi! I am The Hive, a multi-agent engineering swarm that builds software features end-to-end. Ask me something like "build an Express endpoint that returns the current time" or use /hive-build to get started.';

function apiKeyAvailable() {
  return Boolean(process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY);
}

function heuristicIntent(prompt) {
  if (BUILD_KEYWORDS.test(prompt)) return 'build';
  if (CAPABILITY_KEYWORDS.test(prompt)) return 'capabilities';
  if (GREETING_KEYWORDS.test(prompt)) return 'chat';
  return 'chat';
}

/**
 * Classify a Slack prompt as "build", "chat", or "capabilities".
 * If no API key is available (e.g., tests), falls back to a keyword heuristic.
 * If the LLM call fails, defaults to "chat" to avoid unwanted file creation.
 */
export async function classifyIntent(prompt, llm = llmChat) {
  if (!apiKeyAvailable()) {
    return { intent: heuristicIntent(prompt) };
  }

  try {
    const raw = await llm(
      [
        { role: 'system', content: CLASSIFIER_SYSTEM },
        { role: 'user', content: prompt },
      ],
      { json: false },
    );
    const firstWord = raw.trim().split(/\s+/)[0]?.toUpperCase();
    if (firstWord === 'BUILD') return { intent: 'build' };
    if (firstWord === 'CAPABILITIES') return { intent: 'capabilities' };
    return { intent: 'chat' };
  } catch (_err) {
    return { intent: 'chat' };
  }
}

/**
 * Generate a friendly direct reply for non-build, non-capabilities messages.
 * Falls back to a canned response if the LLM is unavailable.
 */
export async function generateChatReply(prompt, llm = llmChat) {
  if (!apiKeyAvailable()) {
    return FALLBACK_CHAT_REPLY;
  }

  try {
    return await llm(
      [
        { role: 'system', content: CHAT_SYSTEM },
        { role: 'user', content: prompt },
      ],
      { json: false },
    );
  } catch (_err) {
    return FALLBACK_CHAT_REPLY;
  }
}
