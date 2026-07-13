import { agentStatusBlocks } from '../../lib/slack-helpers.js';
import { swarmState } from '../../orchestrator/state.js';

export const swarmActionCallback = async ({ ack, body, action, client, logger }) => {
  await ack();
  const actionId = action.action_id;
  const value = JSON.parse(action.value || '{}');
  const { runId, channel, threadTs } = value;

  try {
    if (actionId === 'hive_view_logs') {
      const run = swarmState.get(runId);
      const logsText = run
        ? `\`\`\`json\n${JSON.stringify(run.logs, null, 2).slice(0, 2900)}\n\`\`\``
        : 'Run not found.';
      await client.chat.postMessage({
        channel,
        thread_ts: threadTs,
        text: logsText,
      });
      return;
    }

    if (actionId === 'hive_retry') {
      await client.chat.postMessage({
        channel,
        thread_ts: threadTs,
        text: `Retry requested for run “${runId}”. Re-run the original request with /hive-build or @TheHive.`,
      });
      return;
    }

    if (actionId === 'hive_cancel') {
      const run = swarmState.get(runId);
      if (run) {
        run.status = 'cancelled';
      }
      await client.chat.postMessage({
        channel,
        thread_ts: threadTs,
        text: `Run “${runId}” cancelled.`,
      });
      return;
    }

    if (actionId === 'hive_status') {
      const blocks = agentStatusBlocks(swarmState.getAgentStatuses());
      await client.views.publish({
        user_id: body.user.id,
        view: { type: 'home', blocks },
      });
    }
  } catch (err) {
    logger.error('Swarm action failed', err);
  }
};
