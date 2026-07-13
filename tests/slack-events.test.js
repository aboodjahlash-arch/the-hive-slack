import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../orchestrator/engine.js', () => ({
  runSwarm: vi.fn(async () => ({
    id: 'C123:1234.5678',
    status: 'done',
    plan: { goal: 'Test goal' },
    files: ['src/test.js'],
    summary: 'Test summary',
  })),
}));

vi.mock('../lib/tools.js', () => ({
  createTools: vi.fn(() => ({ writeCodeFile: vi.fn(), runCodeTests: vi.fn(), gitManager: vi.fn() })),
}));

vi.mock('../lib/slack-helpers.js', () => ({
  summaryBlocks: vi.fn(() => []),
  createSummaryCanvas: vi.fn(async () => ({ canvasId: 'F123', fallback: false })),
}));

import { swarmActionCallback } from '../listeners/actions/swarm_actions.js';
import { hiveBuildCallback } from '../listeners/commands/hive_build.js';
import { appMentionCallback } from '../listeners/events/app_mention.js';
import { runSwarm } from '../orchestrator/engine.js';

describe('Slack event handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('app_mention handler strips the bot mention and starts a swarm', async () => {
    const messages = [];
    const client = {
      chat: {
        postMessage: vi.fn(async (opts) => {
          messages.push(opts);
          return { ts: '1234.5678' };
        }),
      },
    };
    const say = vi.fn(async (opts) => {
      messages.push(opts);
      return { ts: '1234.5678' };
    });

    await appMentionCallback({
      event: {
        channel: 'C123',
        text: '<@B123> build a test feature',
        user: 'U456',
        team: 'T789',
        ts: '1234.5678',
        action_token: 'action-token-xyz',
      },
      client,
      say,
      context: { botUserId: 'B123' },
      logger: { error: vi.fn() },
    });

    expect(say).toHaveBeenCalled();
    expect(runSwarm).toHaveBeenCalled();
    const args = runSwarm.mock.calls[0][0];
    expect(args.prompt).toBe('build a test feature');
    expect(args.actionToken).toBe('action-token-xyz');
  });

  it('/hive-build command opens a modal', async () => {
    const ack = vi.fn(async () => {});
    const client = { views: { open: vi.fn(async () => ({})) } };

    await hiveBuildCallback({
      ack,
      body: { trigger_id: 't123' },
      client,
      logger: { error: vi.fn() },
    });

    expect(ack).toHaveBeenCalled();
    expect(client.views.open).toHaveBeenCalled();
    const view = client.views.open.mock.calls[0][0].view;
    expect(view.callback_id).toBe('hive_build_modal');
  });

  it('swarm block action acknowledges and posts logs', async () => {
    const ack = vi.fn(async () => {});
    const client = {
      chat: {
        postMessage: vi.fn(async () => ({ ts: '9999.0000' })),
      },
    };

    await swarmActionCallback({
      ack,
      body: { user: { id: 'U123' } },
      action: {
        action_id: 'hive_view_logs',
        value: JSON.stringify({ runId: 'C123:1234.5678', channel: 'C123', threadTs: '1234.5678' }),
      },
      client,
      logger: { error: vi.fn() },
    });

    expect(ack).toHaveBeenCalled();
    expect(client.chat.postMessage).toHaveBeenCalled();
  });
});
