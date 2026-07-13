import { classifyIntent, generateChatReply } from '../../lib/intent.js';
import { capabilitiesBlocks, createSummaryCanvas, summaryBlocks } from '../../lib/slack-helpers.js';
import { createTools } from '../../lib/tools.js';
import { runSwarm } from '../../orchestrator/engine.js';

export const messageImCallback = async ({ event, client, logger }) => {
  try {
    // Only handle direct messages.
    if (event.channel_type !== 'im' || event.subtype || !event.text) return;

    const { channel, text, user, ts } = event;
    const threadTs = event.thread_ts || ts;

    const { intent } = await classifyIntent(text);
    if (intent === 'chat') {
      const reply = await generateChatReply(text);
      await client.chat.postMessage({ channel, text: reply });
      return;
    }

    if (intent === 'capabilities') {
      await client.chat.postMessage({
        channel,
        blocks: capabilitiesBlocks(),
        text: 'Here is what The Hive can do.',
      });
      return;
    }

    await client.chat.postMessage({
      channel,
      text: `Starting The Hive for: “${text}”`,
    });

    const run = await runSwarm({
      prompt: text,
      slack: { client, say: async (opts) => client.chat.postMessage({ channel, ...opts }) },
      channel,
      threadTs,
      triggerTs: ts,
      user,
      actionToken: event.action_token,
      tools: createTools(),
    });

    const blocks = summaryBlocks(run, channel, threadTs);
    await client.chat.postMessage({ channel, thread_ts: threadTs, blocks, text: 'Swarm run complete.' });

    await createSummaryCanvas(client, channel, run.summary || 'No summary available.');
  } catch (err) {
    logger.error('message.im handler failed', err);
  }
};
