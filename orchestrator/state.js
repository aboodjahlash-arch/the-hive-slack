const AGENTS = ['Manager', 'Coder', 'QA', 'Technical Writer'];

/**
 * In-memory state store for the swarm. Tracks a status badge per agent and a
 * full audit log for every run. In production this should be backed by a
 * persistent store (Redis, Postgres, etc.).
 */
export class SwarmState {
  constructor() {
    this.agentStatuses = new Map(AGENTS.map((name) => [name, { status: 'idle', updatedAt: Date.now() }]));
    this.runs = new Map();
  }

  newRun(id, { prompt, channel, threadTs, user, actionToken }) {
    this.runs.set(id, {
      id,
      prompt,
      channel,
      threadTs,
      user,
      actionToken,
      status: 'planning',
      plan: null,
      logs: [],
      files: [],
      testResult: null,
      doc: null,
      summary: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return id;
  }

  get(id) {
    return this.runs.get(id);
  }

  all() {
    return Array.from(this.runs.values());
  }

  setAgent(name, status) {
    this.agentStatuses.set(name, { status, updatedAt: Date.now() });
  }

  getAgentStatuses() {
    return Array.from(this.agentStatuses.entries()).map(([name, meta]) => ({
      name,
      ...meta,
    }));
  }

  log(runId, entry) {
    const run = this.runs.get(runId);
    if (!run) return;
    const record = { at: Date.now(), ...entry };
    run.logs.push(record);
    run.updatedAt = Date.now();
  }

  setPlan(runId, plan) {
    const run = this.get(runId);
    if (!run) return;
    run.plan = plan;
    run.status = 'coding';
    run.updatedAt = Date.now();
  }

  addFiles(runId, files) {
    const run = this.get(runId);
    if (!run) return;
    run.files.push(...files);
    run.updatedAt = Date.now();
  }

  setTestResult(runId, result) {
    const run = this.get(runId);
    if (!run) return;
    run.testResult = result;
    run.status = result.ok ? 'docs' : 'qa_failed';
    run.updatedAt = Date.now();
  }

  setDoc(runId, doc) {
    const run = this.get(runId);
    if (!run) return;
    run.doc = doc;
    run.status = 'done';
    run.updatedAt = Date.now();
  }

  setSummary(runId, summary) {
    const run = this.get(runId);
    if (!run) return;
    run.summary = summary;
    run.updatedAt = Date.now();
  }

  setBlocked(runId, reason) {
    const run = this.get(runId);
    if (!run) return;
    run.status = 'blocked';
    run.blockReason = reason;
    run.updatedAt = Date.now();
  }
}

export const swarmState = new SwarmState();
