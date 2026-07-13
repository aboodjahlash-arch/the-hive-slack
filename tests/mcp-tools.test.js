import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitManager, runCodeTests, writeCodeFile } from '../mcp/dist/tools.js';

describe('MCP tool sandboxing', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hive-mcp-'));
    process.env.HIVE_SANDBOX_ROOT = tmpDir;
    process.env.HIVE_PROJECT_DIR = tmpDir;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    delete process.env.HIVE_SANDBOX_ROOT;
    delete process.env.HIVE_PROJECT_DIR;
  });

  it('write_code_file creates a file inside the sandbox', async () => {
    const result = await writeCodeFile('src/index.js', 'console.log("hello");');
    expect(result.ok).toBe(true);
    const written = fs.readFileSync(path.join(tmpDir, 'src', 'index.js'), 'utf-8');
    expect(written).toBe('console.log("hello");');
  });

  it('write_code_file rejects paths that escape the sandbox', async () => {
    await expect(writeCodeFile('../outside.txt', 'bad')).rejects.toThrow(/escapes the sandbox root/);
  });

  it('write_code_file rejects absolute paths outside the sandbox', async () => {
    await expect(writeCodeFile('/etc/passwd', 'bad')).rejects.toThrow(/escapes the sandbox root/);
  });

  it('run_code_tests returns a structured result with no project tests', async () => {
    // Empty project with no tests -> npm test will fail because no package.json
    // Instead create a fake vitest project by writing package.json with a test script.
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ scripts: { test: 'vitest run' } }));
    const result = await runCodeTests();
    // Vitest will report 0 tests because there are none.
    expect(result).toHaveProperty('ok');
    expect(result).toHaveProperty('passed');
    expect(result).toHaveProperty('failed');
  });

  it('git_manager status works when the project is not a git repo', async () => {
    const result = await gitManager('status');
    expect(result.ok).toBe(false);
    expect(result.stderr).toMatch(/not a git repository|Not a git repository/i);
  });
});
