export function capabilitiesBlocks() {
  /** @type {any[]} */
  return [
    {
      type: 'header',
      text: { type: 'plain_text', text: 'The Hive — Capabilities', emoji: true },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: "I am a Slack-native multi-agent engineering swarm. Give me a clear software feature request and I'll plan, code, test, and document it end-to-end.",
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*My sub-agents:*\n• *Manager* — parses your request and searches Slack context\n• *Coder* — writes the implementation\n• *QA* — runs tests and retries up to 3 times if anything breaks\n• *Technical Writer* — generates a README/markdown doc',
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*How to use me:*\n• Mention me in a channel: `@TheHive build an Express endpoint that returns ISO 8601 time`\n• DM me the same kind of build request\n• Use the slash command: `/hive-build`',
      },
    },
    { type: 'divider' },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: 'Powered by OpenRouter free-tier models, Bolt for JS, and a custom MCP server.',
        },
      ],
    },
  ];
}

export function agentStatusEmoji(status) {
  switch (status) {
    case 'working':
      return '🟡';
    case 'blocked':
      return '🔴';
    case 'done':
    case 'idle':
      return '🟢';
    default:
      return '⚪';
  }
}

export function agentStatusBlocks(statuses) {
  /** @type {any[]} */
  const blocks = [
    {
      type: 'section',
      text: { type: 'mrkdwn', text: '*Live Swarm Status*' },
    },
    ...statuses.map((agent) => ({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `${agentStatusEmoji(agent.status)} *${agent.name}* — ${agent.status}`,
      },
    })),
  ];
  return blocks;
}

export function summaryBlocks(run, channel, threadTs) {
  const status = run.status === 'done' ? '✅ Complete' : run.status === 'blocked' ? '🔴 Blocked' : 'ℹ️ Done';
  /** @type {any[]} */
  const blocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: 'The Hive — Swarm Run Complete', emoji: true },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Goal:* ${run.plan?.goal || run.prompt || 'N/A'}\n*Status:* ${status}`,
      },
    },
  ];

  if (run.files?.length) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Files written:*\n${run.files.map((f) => `- \`${f}\``).join('\n')}`,
      },
    });
  }

  blocks.push({
    type: 'section',
    text: { type: 'mrkdwn', text: `*Summary:*\n${run.summary || 'No summary generated.'}` },
  });

  blocks.push({ type: 'divider' });
  blocks.push({
    type: 'actions',
    elements: [
      {
        type: 'button',
        text: { type: 'plain_text', text: 'View logs', emoji: true },
        action_id: 'hive_view_logs',
        value: JSON.stringify({ runId: run.id, channel, threadTs }),
      },
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Retry', emoji: true },
        action_id: 'hive_retry',
        value: JSON.stringify({ runId: run.id, channel, threadTs }),
      },
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Cancel', emoji: true },
        action_id: 'hive_cancel',
        value: JSON.stringify({ runId: run.id, channel, threadTs }),
        style: 'danger',
      },
    ],
  });

  return blocks;
}

/**
 * Create a Slack Canvas with the swarm summary, or fall back to pinning a
 * summary message if Canvas is not available in the workspace/plan.
 */
export async function createSummaryCanvas(client, channel, summary) {
  try {
    const resp = await client.canvases.create({
      title: 'The Hive Summary',
      document_content: {
        type: 'markdown',
        markdown: summary,
      },
      channel_id: channel,
    });
    return { canvasId: resp.canvas_id, fallback: false };
  } catch (err) {
    const msg = await client.chat.postMessage({
      channel,
      text: `*The Hive Summary*\n${summary}`,
    });
    await client.pins.add({ channel, timestamp: msg.ts });
    return { messageTs: msg.ts, fallback: true, error: err.message };
  }
}
