import { agentStatusBlocks } from '../../lib/slack-helpers.js';
import { swarmState } from '../../orchestrator/state.js';

export const appHomeOpenedCallback = async ({ event, client, logger }) => {
  try {
    const runs = swarmState.all();
    const runLines = runs.length
      ? runs
          .slice(-5)
          .map((r) => `• ${r.id} — *${r.status}* — ${r.plan?.goal || `${r.prompt?.slice(0, 40)}…`}`)
          .join('\n')
      : 'No runs yet.';

    /** @type {any[]} */
    const blocks = [
      {
        type: 'header',
        text: { type: 'plain_text', text: 'The Hive Dashboard', emoji: true },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `Welcome to The Hive. Use *@TheHive* or */hive-build* to start a new build.\n\n*Recent runs:*\n${runLines}`,
        },
      },
      { type: 'divider' },
      ...agentStatusBlocks(swarmState.getAgentStatuses()),
      {
        type: 'actions',
        elements: [
          { type: 'button', text: { type: 'plain_text', text: 'Refresh' }, action_id: 'hive_status', value: 'refresh' },
        ],
      },
    ];

    await client.views.publish({
      user_id: event.user,
      view: { type: 'home', blocks },
    });
  } catch (err) {
    logger.error('app_home_opened handler failed', err);
  }
};
