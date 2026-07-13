import { beforeEach, describe, expect, it } from 'vitest';
import { runSwarm } from '../orchestrator/engine.js';
import { swarmState } from '../orchestrator/state.js';

function fakeLlm() {
  return async (messages, _options) => {
    const system = messages.find((m) => m.role === 'system')?.content || '';

    if (system.includes('Manager')) {
      return JSON.stringify({
        goal: 'Build a hello feature',
        contextSummary: 'No constraints',
        tasks: [
          { id: 't1', title: 'Write hello module', assignee: 'Coder', description: 'Create src/hello.js' },
          { id: 't2', title: 'Run tests', assignee: 'QA', description: 'Run tests', dependsOn: ['t1'] },
          {
            id: 't3',
            title: 'Write docs',
            assignee: 'Technical Writer',
            description: 'Create docs',
            dependsOn: ['t2'],
          },
        ],
      });
    }

    if (system.includes('Coder')) {
      const last = messages[messages.length - 1].content;
      if (last.includes('Bug report') || last.includes('tests failed')) {
        return JSON.stringify({
          files: [{ path: 'src/hello.js', content: 'export function hello() { return "hi"; }' }],
          summary: 'Fixed hello.js',
        });
      }
      return JSON.stringify({
        files: [{ path: 'src/hello.js', content: 'export function hello() { return "hi"; }' }],
        summary: 'Wrote hello.js',
      });
    }

    if (system.includes('QA')) {
      return JSON.stringify({ ok: true, report: 'All tests passed' });
    }

    if (system.includes('Technical Writer')) {
      return JSON.stringify({
        docPath: 'docs/hello.md',
        content: '# Hello Feature\nThis feature adds hello.',
      });
    }

    return 'Summary of the swarm run.';
  };
}

function fakeTools() {
  return {
    writeCodeFile: async (filePath, _content) => ({ ok: true, path: filePath }),
    runCodeTests: async () => ({ ok: true, exitCode: 0, passed: 1, failed: 0, summary: 'OK', failures: [] }),
    gitManager: async () => ({ ok: true, code: 0, stdout: '', stderr: '' }),
  };
}

function fakeSlack() {
  const messages = [];
  return {
    messages,
    client: {
      chat: {
        postMessage: async (opts) => {
          messages.push(opts);
          return { ts: '1234.5678' };
        },
      },
    },
    say: async (opts) => {
      messages.push(opts);
      return { ts: '1234.5678' };
    },
  };
}

describe('Swarm orchestrator', () => {
  beforeEach(() => {
    // Reset state and runs.
    swarmState.runs.clear();
    swarmState.agentStatuses.set('Manager', { status: 'idle', updatedAt: Date.now() });
    swarmState.agentStatuses.set('Coder', { status: 'idle', updatedAt: Date.now() });
    swarmState.agentStatuses.set('QA', { status: 'idle', updatedAt: Date.now() });
    swarmState.agentStatuses.set('Technical Writer', { status: 'idle', updatedAt: Date.now() });
  });

  it('runs the full swarm end-to-end', async () => {
    const slack = fakeSlack();
    const run = await runSwarm({
      prompt: 'Build a hello feature',
      slack,
      channel: 'C123',
      threadTs: '1234.5678',
      user: 'U123',
      llm: fakeLlm(),
      tools: fakeTools(),
    });

    expect(run.status).toBe('done');
    expect(run.files).toContain('src/hello.js');
    expect(run.doc.docPath).toBe('docs/hello.md');
    expect(slack.messages.length).toBeGreaterThan(0);
  });

  it('retries when tests fail and then succeeds', async () => {
    const slack = fakeSlack();
    let callCount = 0;
    const tools = {
      writeCodeFile: async (filePath, _content) => ({ ok: true, path: filePath }),
      runCodeTests: async () => {
        callCount += 1;
        if (callCount < 2) {
          return {
            ok: false,
            exitCode: 1,
            passed: 0,
            failed: 1,
            summary: 'fail',
            failures: [{ name: 'hello.test.js', message: 'assertion failed' }],
          };
        }
        return { ok: true, exitCode: 0, passed: 1, failed: 0, summary: 'OK', failures: [] };
      },
      gitManager: async () => ({ ok: true, code: 0, stdout: '', stderr: '' }),
    };

    const llm = fakeLlm();

    const run = await runSwarm({
      prompt: 'Build a hello feature',
      slack,
      channel: 'C123',
      threadTs: '1234.5678',
      user: 'U123',
      llm,
      tools,
    });

    expect(run.status).toBe('done');
    expect(callCount).toBe(2);
  });

  it('blocks after max QA retries', async () => {
    const slack = fakeSlack();
    const tools = {
      writeCodeFile: async () => ({ ok: true }),
      runCodeTests: async () => ({
        ok: false,
        exitCode: 1,
        passed: 0,
        failed: 1,
        summary: 'fail',
        failures: [{ name: 'hello.test.js', message: 'assertion failed' }],
      }),
      gitManager: async () => ({ ok: true }),
    };

    const llm = fakeLlm();

    const run = await runSwarm({
      prompt: 'Build a hello feature',
      slack,
      channel: 'C123',
      threadTs: '1234.5678',
      user: 'U123',
      llm,
      tools,
    });

    expect(run.status).toBe('blocked');
  });
});
