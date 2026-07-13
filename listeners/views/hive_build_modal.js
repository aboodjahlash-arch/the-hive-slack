import { createSummaryCanvas, summaryBlocks } from '../../lib/slack-helpers.js';
import { createTools } from '../../lib/tools.js';
import { runSwarm } from '../../orchestrator/engine.js';

export const hiveBuildModalCallback = async ({ ack, body, client, logger }) => {
  try {
    const values = body.view.state.values;
    const prompt = values.request_block?.request_input?.value?.trim();

    if (!prompt) {
      await ack({
        response_action: 'errors',
        errors: { request_block: 'Please describe the feature you want to build.' },
      });
      return;
    }

    await ack();

    const channel = body.user.id; // Respond in a DM to the user.
    const threadTs = body.view.id;
    const user = body.user.id;

    await client.chat.postMessage({
      channel,
      text: `Starting The Hive for: “${prompt}”`,
    });

    const run = await runSwarm({
      prompt,
      slack: { client, say: async (opts) => client.chat.postMessage({ channel, ...opts }) },
      channel,
      threadTs,
      user,
      actionToken: undefined,
      tools: createTools(),
    });

    const blocks = summaryBlocks(run, channel, threadTs);
    await client.chat.postMessage({ channel, blocks, text: 'Swarm run complete.' });
    await createSummaryCanvas(client, channel, run.summary || 'No summary available.');
  } catch (err) {
    logger.error('hive_build_modal handler failed', err);
  }
};
