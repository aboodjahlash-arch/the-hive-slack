import { classifyIntent, generateChatReply } from '../../lib/intent.js';
import { capabilitiesBlocks, createSummaryCanvas, summaryBlocks } from '../../lib/slack-helpers.js';
import { createTools } from '../../lib/tools.js';
import { runSwarm } from '../../orchestrator/engine.js';

function extractPrompt(text) {
  // Remove all Slack @mention(s) and trim.
  return text.replace(/<@[A-Z0-9]+>/g, '').trim();
}

export const appMentionCallback = async ({ event, client, say, logger }) => {
  try {
    const { channel, text, user, ts } = event;
    const prompt = extractPrompt(text);

    if (!prompt) {
      await say({ text: 'Hi! Tell me what feature you want the swarm to build.', thread_ts: ts });
      return;
    }

    const threadTs = event.thread_ts || ts;
    const actionToken = event.action_token;

    const { intent } = await classifyIntent(prompt);
    if (intent === 'chat') {
      const reply = await generateChatReply(prompt);
      await say({ text: reply, thread_ts: threadTs });
      return;
    }

    if (intent === 'capabilities') {
      await client.chat.postMessage({
        channel,
        thread_ts: threadTs,
        blocks: capabilitiesBlocks(),
        text: 'Here is what The Hive can do.',
      });
      return;
    }

    await say({ text: `Starting The Hive for: “${prompt}”`, thread_ts: threadTs });

    const run = await runSwarm({
      prompt,
      slack: { client, say },
      channel,
      threadTs,
      triggerTs: ts,
      user,
      actionToken,
      tools: createTools(),
    });

    const blocks = summaryBlocks(run, channel, threadTs);
    await client.chat.postMessage({ channel, thread_ts: threadTs, blocks, text: 'Swarm run complete.' });

    const canvas = await createSummaryCanvas(client, channel, run.summary || 'No summary available.');
    if (canvas.fallback) {
      await client.chat.postMessage({
        channel,
        thread_ts: threadTs,
        text: `Canvas was unavailable (${canvas.error || 'unknown error'}); summary pinned as a message instead.`,
      });
    }
  } catch (err) {
    logger.error('app_mention handler failed', err);
  }
};
