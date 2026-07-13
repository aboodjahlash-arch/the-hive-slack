import { llmChat, safeExtractJson } from '../lib/llm.js';
import { swarmState } from './state.js';

const MAX_QA_RETRIES = 3;

const MANAGER_SYSTEM = `You are the Manager of The Hive, a Slack-native multi-agent engineering swarm.
Your job is to parse a user request into a clear plan and assign tasks to the Coder, QA, and Technical Writer agents.

Return a JSON object with exactly this shape:
{
  "goal": "one-sentence goal",
  "contextSummary": "any design constraints or corrections found in Slack context",
  "tasks": [
    { "id": "t1", "title": "short title", "assignee": "Coder", "description": "what to implement" },
    { "id": "t2", "title": "Run tests", "assignee": "QA", "description": "Run the project test suite and report pass/fail", "dependsOn": ["t1"] },
    { "id": "t3", "title": "Write documentation", "assignee": "Technical Writer", "description": "Generate a README/markdown doc for the feature", "dependsOn": ["t2"] }
  ]
}

assignee must be exactly one of: Coder, QA, Technical Writer.`;

const CODER_SYSTEM = `You are the Coder agent of The Hive.
Given a task and project context, write the code needed.
Return a JSON object with exactly this shape:
{
  "files": [
    { "path": "relative/path/in/workspace.js", "content": "full file content" }
  ],
  "summary": "short summary of changes"
}`;

const QA_SYSTEM = `You are the QA agent of The Hive.
You are given structured test output. If tests passed, return {"ok": true, "report": "concise summary"}.
If tests failed, return {"ok": false, "report": "concise summary", "failures": [{"message": "...", "suggestedFix": "..."}]}.`;

const WRITER_SYSTEM = `You are the Technical Writer agent of The Hive.
Given a completed feature and the list of files written, generate a markdown document describing the feature, how to run it, and any important notes.
Return a JSON object with exactly this shape:
{
  "docPath": "docs/feature.md",
  "content": "# Feature\n..."
}`;

function postStatus(slack, channel, threadTs, text) {
  if (!slack?.client?.chat?.postMessage) return Promise.resolve();
  return slack.client.chat.postMessage({ channel, thread_ts: threadTs, text });
}

function addReaction(slack, channel, timestamp, name) {
  if (!timestamp || !slack?.client?.reactions?.add) return Promise.resolve();
  return slack.client.reactions.add({ channel, timestamp, name }).catch(() => {
    // Ignore reaction errors; they should never block the swarm.
  });
}

async function searchSlackContext(slack, prompt, actionToken) {
  if (!actionToken || !slack?.client?.assistant?.search?.context) {
    return 'No Slack search context available (missing action_token or client).';
  }
  try {
    const resp = await slack.client.assistant.search.context({
      query: prompt,
      action_token: actionToken,
      channel_types: ['public_channel', 'private_channel'],
      content_types: ['messages'],
      limit: 10,
    });
    const messages = resp?.results?.messages ?? [];
    if (messages.length === 0) return 'No recent Slack context found for this request.';
    return messages
      .map(
        (m) =>
          `- ${m.author_name || m.author_user_id || 'unknown'} in #${m.channel_name || m.channel_id}: ${m.content || m.text || ''}`,
      )
      .join('\n');
  } catch (err) {
    return `Slack context search failed: ${err.message}`;
  }
}

function normalizePlan(raw, prompt) {
  const parsed = safeExtractJson(raw);
  if (!parsed._parseFailed) return parsed;

  // Fallback: create a minimal valid plan from the raw text so the swarm can keep running.
  return {
    goal: `Fulfill the request: ${prompt}`,
    contextSummary: 'Plan could not be parsed; running a single Coder -> QA -> Writer loop.',
    tasks: [
      { id: 't1', title: 'Implement feature', assignee: 'Coder', description: prompt },
      { id: 't2', title: 'Run tests', assignee: 'QA', description: 'Run the project test suite', dependsOn: ['t1'] },
      {
        id: 't3',
        title: 'Write documentation',
        assignee: 'Technical Writer',
        description: 'Document the feature',
        dependsOn: ['t2'],
      },
    ],
    _raw: parsed._raw,
  };
}

async function managerPlan({ runId, prompt, slack, channel, threadTs, triggerTs, actionToken, llm }) {
  swarmState.setAgent('Manager', 'working');
  await addReaction(slack, channel, triggerTs, 'gear');
  await postStatus(slack, channel, threadTs, 'Manager: searching Slack context and planning...');

  const contextText = await searchSlackContext(slack, prompt, actionToken);

  const raw = await llm(
    [
      { role: 'system', content: MANAGER_SYSTEM },
      {
        role: 'user',
        content: `User request:\n${prompt}\n\nRecent Slack context:\n${contextText}`,
      },
    ],
    { json: true },
  );
  const plan = normalizePlan(raw, prompt);
  swarmState.setPlan(runId, plan);
  swarmState.log(runId, {
    from: 'Manager',
    to: 'all',
    type: 'plan',
    plan,
    slackContext: contextText,
  });
  swarmState.setAgent('Manager', 'idle');
  return plan;
}

function runIdFor(channel, threadTs) {
  return `${channel}:${threadTs}`;
}

function normalizeArtifact(raw) {
  const parsed = safeExtractJson(raw);
  if (!parsed._parseFailed) {
    return {
      files: Array.isArray(parsed.files) ? parsed.files : [],
      summary: parsed.summary || 'No summary provided.',
    };
  }
  // Fallback: nothing to write, preserve the raw response as the summary.
  return { files: [], summary: parsed._raw || 'Coder returned unparsable output.' };
}

async function coderWrite({ task, plan, runId, slack, channel, triggerTs, llm, tools }) {
  swarmState.setAgent('Coder', 'working');
  await addReaction(slack, channel, triggerTs, 'computer');
  swarmState.log(runId, { from: 'Manager', to: 'Coder', type: 'task', task });

  const raw = await llm(
    [
      { role: 'system', content: CODER_SYSTEM },
      {
        role: 'user',
        content: `Goal: ${plan.goal}\nContext summary: ${plan.contextSummary}\nTask: ${task.id} - ${task.title}\n${task.description}`,
      },
    ],
    { json: true },
  );
  const artifact = normalizeArtifact(raw);
  const files = artifact.files;

  for (const file of files) {
    await tools.writeCodeFile(file.path, file.content);
  }

  swarmState.addFiles(
    runId,
    files.map((f) => f.path),
  );
  swarmState.log(runId, {
    from: 'Coder',
    to: 'QA',
    type: 'artifact',
    taskId: task.id,
    files: files.map((f) => f.path),
    summary: artifact.summary,
  });
  swarmState.setAgent('Coder', 'idle');
  return artifact;
}

function normalizeQaReport(raw) {
  const parsed = safeExtractJson(raw);
  if (!parsed._parseFailed) {
    return {
      ok: parsed.ok === true,
      report: parsed.report || 'No report provided.',
      failures: Array.isArray(parsed.failures) ? parsed.failures : [],
    };
  }
  return { ok: false, report: parsed._raw || 'QA returned unparsable output.', failures: [] };
}

async function qaRun({ runId, slack, channel, triggerTs, llm, tools }) {
  swarmState.setAgent('QA', 'working');
  swarmState.log(runId, { from: 'Coder', to: 'QA', type: 'request', action: 'run_code_tests' });

  let testResult;
  for (let attempt = 1; attempt <= MAX_QA_RETRIES; attempt += 1) {
    testResult = await tools.runCodeTests();
    swarmState.log(runId, {
      from: 'QA',
      to: 'all',
      type: 'test_result',
      attempt,
      ...testResult,
    });

    if (testResult.ok) {
      await addReaction(slack, channel, triggerTs, 'white_check_mark');
      swarmState.setTestResult(runId, testResult);
      swarmState.setAgent('QA', 'idle');
      return { ok: true, testResult };
    }

    if (attempt === MAX_QA_RETRIES) break;

    // Generate a structured bug report for the Coder.
    const raw = await llm(
      [
        { role: 'system', content: QA_SYSTEM },
        {
          role: 'user',
          content: `Test output:\n${JSON.stringify(testResult, null, 2)}`,
        },
      ],
      { json: true },
    );
    const report = normalizeQaReport(raw);
    swarmState.log(runId, {
      from: 'QA',
      to: 'Coder',
      type: 'bug_report',
      attempt,
      report,
    });
    swarmState.setAgent('Coder', 'working');

    // Ask the Coder to fix based on the bug report.
    const fixRaw = await llm(
      [
        { role: 'system', content: CODER_SYSTEM },
        {
          role: 'user',
          content: `The tests failed on attempt ${attempt}. Bug report:\n${JSON.stringify(
            report,
            null,
            2,
          )}\n\nFix the code and return the updated files JSON.`,
        },
      ],
      { json: true },
    );
    const fixArtifact = normalizeArtifact(fixRaw);
    const fixFiles = fixArtifact.files;
    for (const file of fixFiles) {
      await tools.writeCodeFile(file.path, file.content);
    }
    swarmState.addFiles(
      runId,
      fixFiles.map((f) => f.path),
    );
    swarmState.log(runId, {
      from: 'Coder',
      to: 'QA',
      type: 'fix',
      attempt: attempt + 1,
      files: fixFiles.map((f) => f.path),
      summary: fixArtifact.summary,
    });
    swarmState.setAgent('Coder', 'idle');
  }

  swarmState.setTestResult(runId, testResult);
  swarmState.setAgent('QA', 'blocked');
  return { ok: false, testResult };
}

function normalizeDoc(raw) {
  const parsed = safeExtractJson(raw);
  if (!parsed._parseFailed) {
    return {
      docPath: parsed.docPath || 'docs/feature.md',
      content: parsed.content || '',
    };
  }
  return { docPath: 'docs/feature.md', content: parsed._raw || '' };
}

async function writerDoc({ plan, runId, slack, channel, triggerTs, llm, tools }) {
  swarmState.setAgent('Technical Writer', 'working');
  await addReaction(slack, channel, triggerTs, 'memo');
  const run = swarmState.get(runId);
  const raw = await llm(
    [
      { role: 'system', content: WRITER_SYSTEM },
      {
        role: 'user',
        content: `Goal: ${plan.goal}\nFiles written: ${run.files.join(', ')}`,
      },
    ],
    { json: true },
  );
  const doc = normalizeDoc(raw);
  await tools.writeCodeFile(doc.docPath, doc.content);
  swarmState.setDoc(runId, doc);
  swarmState.log(runId, {
    from: 'Technical Writer',
    to: 'Manager',
    type: 'doc',
    docPath: doc.docPath,
  });
  swarmState.setAgent('Technical Writer', 'idle');
  return doc;
}

async function deliverSummary({ runId, slack, channel, threadTs, llm }) {
  const run = swarmState.get(runId);
  swarmState.setAgent('Manager', 'working');
  await postStatus(slack, channel, threadTs, 'Manager: preparing final summary...');

  const logText = JSON.stringify(run.logs, null, 2);
  const raw = await llm(
    [
      {
        role: 'system',
        content:
          'You are the Manager of The Hive. Summarize the swarm run logs into a concise final status report. Include what was built, test results, files changed, and any follow-ups.',
      },
      { role: 'user', content: logText },
    ],
    { json: false },
  );
  swarmState.setSummary(runId, raw);
  swarmState.setAgent('Manager', 'idle');
  return raw;
}

/**
 * Run the full swarm for a single user request.
 *
 * Dependencies object:
 *   - prompt: the user's natural language request
 *   - slack: { client, say } from Bolt
 *   - channel, threadTs, user: Slack identifiers
 *   - actionToken: optional Slack action_token for Real-time Search API
 *   - llm: async (messages, options) => string (defaults to lib/llm)
 *   - tools: object with writeCodeFile, runCodeTests, gitManager
 */
export async function runSwarm({
  prompt,
  slack,
  channel,
  threadTs,
  triggerTs = threadTs,
  user,
  actionToken,
  llm = llmChat,
  tools,
}) {
  const runId = runIdFor(channel, threadTs);
  swarmState.newRun(runId, { prompt, channel, threadTs, user, actionToken });

  try {
    const plan = await managerPlan({ runId, prompt, slack, channel, threadTs, triggerTs, actionToken, llm });

    for (const task of plan.tasks) {
      if (task.assignee === 'Coder') {
        await postStatus(slack, channel, threadTs, `Coder: ${task.title}`);
        await coderWrite({ task, plan, runId, slack, channel, triggerTs, llm, tools });
      }
    }

    const qa = await qaRun({ runId, slack, channel, triggerTs, llm, tools });
    if (!qa.ok) {
      await postStatus(
        slack,
        channel,
        threadTs,
        `QA: tests still failing after ${MAX_QA_RETRIES} attempts. Marking run as blocked.`,
      );
      swarmState.setBlocked(runId, 'Tests failed after max retries');
      return swarmState.get(runId);
    }
    await postStatus(slack, channel, threadTs, 'QA: tests passed');

    const docTask = plan.tasks.find((t) => t.assignee === 'Technical Writer');
    if (docTask) {
      await postStatus(slack, channel, threadTs, `Technical Writer: ${docTask.title}`);
      await writerDoc({ plan, runId, slack, channel, triggerTs, llm, tools });
    }

    await deliverSummary({ runId, slack, channel, threadTs, llm });
    await postStatus(slack, channel, threadTs, 'The Hive run complete. Final summary coming next.');

    // The caller posts the interactive Block Kit + Canvas.
    return swarmState.get(runId);
  } catch (err) {
    swarmState.setBlocked(runId, err.message);
    await postStatus(slack, channel, threadTs, `The Hive encountered an error: ${err.message}`);
    throw err;
  }
}
