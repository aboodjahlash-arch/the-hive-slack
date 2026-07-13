import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { validatePath } from './sandbox.js';

function getProjectRoot(): string {
  return process.env.HIVE_PROJECT_DIR || process.cwd();
}

/**
 * Create or overwrite a file inside the sandboxed workspace.
 * Parent directories are created automatically.
 */
export async function writeCodeFile(inputPath: string, content: string): Promise<{ ok: boolean; path: string }> {
  const full = validatePath(inputPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
  return { ok: true, path: full };
}

export interface TestResult {
  ok: boolean;
  exitCode: number | null;
  passed: number;
  failed: number;
  summary: string;
  failures: Array<{ name: string; message: string }>;
}

function hasLocalVitest(projectRoot: string): boolean {
  if (fs.existsSync(path.join(projectRoot, 'node_modules', 'vitest', 'package.json'))) {
    return true;
  }
  if (process.platform === 'win32') {
    return (
      fs.existsSync(path.join(projectRoot, 'node_modules', '.bin', 'vitest.cmd')) ||
      fs.existsSync(path.join(projectRoot, 'node_modules', '.bin', 'vitest'))
    );
  }
  return fs.existsSync(path.join(projectRoot, 'node_modules', '.bin', 'vitest'));
}

// biome-ignore lint/suspicious/noExplicitAny: parsed JSON has a dynamic Vitest report shape.
function extractJsonObject(stdout: string): any {
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return null;
  try {
    return JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * Run the project's test command inside the project root.
 * The tool expects Vitest (`npm test -- --reporter=json --run --no-color`) and parses
 * the JSON output to return a structured pass/fail report.
 */
export async function runCodeTests(): Promise<TestResult> {
  const projectRoot = getProjectRoot();

  const packageJsonPath = path.join(projectRoot, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return {
      ok: false,
      exitCode: null,
      passed: 0,
      failed: 1,
      summary: `No package.json found in project root ${projectRoot}`,
      failures: [{ name: 'run_code_tests', message: 'Missing package.json' }],
    };
  }

  if (!hasLocalVitest(projectRoot)) {
    return {
      ok: false,
      exitCode: null,
      passed: 0,
      failed: 1,
      summary: 'Vitest is not installed in the project; cannot run tests',
      failures: [
        {
          name: 'run_code_tests',
          message: 'Vitest binary not found in node_modules/.bin',
        },
      ],
    };
  }

  return new Promise((resolve) => {
    const args = ['test', '--', '--reporter=json', '--run', '--no-color'];
    const cp =
      process.platform === 'win32'
        ? spawn('cmd', ['/c', 'npm', ...args], { cwd: projectRoot, shell: false })
        : spawn('npm', args, { cwd: projectRoot, shell: false });

    let stdout = '';
    let stderr = '';
    let killed = false;
    cp.stdout.setEncoding('utf-8');
    cp.stderr.setEncoding('utf-8');
    cp.stdout.on('data', (chunk: string) => (stdout += chunk));
    cp.stderr.on('data', (chunk: string) => (stderr += chunk));

    const timeout = setTimeout(() => {
      killed = true;
      cp.kill('SIGTERM');
    }, 60000);

    cp.on('error', (err: Error) => {
      clearTimeout(timeout);
      resolve({
        ok: false,
        exitCode: null,
        passed: 0,
        failed: 1,
        summary: `Failed to start test runner: ${err.message}`,
        failures: [{ name: 'run_code_tests', message: err.message }],
      });
    });

    cp.on('close', (rawCode: number | null) => {
      clearTimeout(timeout);
      const code = killed && rawCode === null ? 1 : rawCode;
      const parsed = extractJsonObject(stdout);

      const failures: Array<{ name: string; message: string }> = [];
      if (parsed && Array.isArray(parsed.testResults)) {
        for (const result of parsed.testResults) {
          if (result.status === 'failed' && Array.isArray(result.failureMessages)) {
            for (const msg of result.failureMessages) {
              failures.push({ name: result.name, message: msg });
            }
          }
        }
      }

      const failed = parsed?.numFailedTests ?? parsed?.failed ?? failures.length ?? (code !== 0 ? 1 : 0);
      const passed = parsed?.numPassedTests ?? parsed?.passed ?? 0;

      resolve({
        ok: code === 0 && failed === 0,
        exitCode: code,
        passed,
        failed,
        summary: stderr || (code === 0 ? 'All tests passed' : 'Test run failed'),
        failures,
      });
    });
  });
}

export interface GitResult {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
}

function gitRun(cwd: string, args: string[]): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const cp = spawn('git', args, { cwd, shell: false });
    let stdout = '';
    let stderr = '';
    cp.stdout.setEncoding('utf-8');
    cp.stderr.setEncoding('utf-8');
    cp.stdout.on('data', (chunk: string) => (stdout += chunk));
    cp.stderr.on('data', (chunk: string) => (stderr += chunk));
    cp.on('error', (err: Error) => reject(err));
    cp.on('close', (code: number | null) => resolve({ ok: code === 0, code, stdout, stderr }));
  });
}

/**
 * Perform sandboxed git operations inside the project root.
 *
 * Implemented actions:
 *   - status  -> git status --porcelain
 *   - add     -> git add <paths...>
 *   - commit  -> git commit -m <message>
 *   - push    -> git push (honours remote URL if it already contains a token)
 *   - log     -> git log --oneline -n <limit>
 *
 * Default mode is local git operations. If GITHUB_TOKEN is set, the push
 * action will rewrite an https://github.com remote to include the token.
 */
export async function gitManager(action: string, ...args: unknown[]): Promise<GitResult> {
  const projectRoot = getProjectRoot();

  // Validate any argument that looks like a path.
  const safeArgs = args.map((arg) => {
    if (typeof arg === 'string' && (arg.includes(path.sep) || arg.includes('/') || path.isAbsolute(arg))) {
      validatePath(arg);
    }
    return String(arg);
  });

  switch (action) {
    case 'status':
      return gitRun(projectRoot, ['status', '--porcelain']);
    case 'add':
      return gitRun(projectRoot, ['add', ...safeArgs]);
    case 'commit':
      return gitRun(projectRoot, ['commit', '-m', safeArgs[0] || 'The Hive commit']);
    case 'push': {
      if (process.env.GITHUB_TOKEN) {
        const remoteUrl = await gitRun(projectRoot, ['remote', 'get-url', 'origin']);
        if (remoteUrl.stdout.includes('github.com')) {
          const url = remoteUrl.stdout
            .trim()
            .replace(/https:\/\//, `https://x-access-token:${process.env.GITHUB_TOKEN}@`);
          await gitRun(projectRoot, ['remote', 'set-url', 'origin', url]);
        }
      }
      return gitRun(projectRoot, ['push']);
    }
    case 'log':
      return gitRun(projectRoot, ['log', '--oneline', '-n', String(safeArgs[0] || 10)]);
    default:
      throw new Error(`Unknown git action: ${action}. Supported: status, add, commit, push, log`);
  }
}
