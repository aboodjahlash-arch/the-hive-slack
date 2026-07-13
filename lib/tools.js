import { gitManager, runCodeTests, writeCodeFile } from '../mcp/dist/tools.js';

/**
 * Factory for the tool interface used by the swarm orchestrator.
 *
 * By default this returns the sandboxed MCP tool implementations directly
 * (the same functions the MCP server exposes over stdio). This keeps the
 * orchestrator decoupled from transport details while still reusing the
 * exact sandboxed logic.
 *
 * In a future version a real MCP stdio client can be injected here to talk
 * to `mcp/dist/server.js` as a separate process.
 */
export function createTools() {
  return {
    writeCodeFile,
    runCodeTests,
    gitManager,
  };
}
