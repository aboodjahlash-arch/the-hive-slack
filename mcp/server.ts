import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { gitManager, runCodeTests, writeCodeFile } from './tools.js';

// Keep logs on stderr so stdout stays a clean MCP JSON-RPC stream.
function log(message: string) {
  console.error(`[the-hive-mcp] ${message}`);
}

const WriteCodeFileSchema = z.object({
  path: z.string().min(1).describe('Relative path inside the sandbox'),
  content: z.string().describe('File content to write'),
});

const GitManagerSchema = z.object({
  action: z.enum(['status', 'add', 'commit', 'push', 'log']),
  args: z.array(z.unknown()).default([]),
});

const server = new Server({ name: 'the-hive-mcp-server', version: '1.0.0' }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'write_code_file',
      description:
        'Create or overwrite a code file inside the sandboxed workspace. ' +
        'Rejects any path that resolves outside the workspace root.',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative path inside the workspace (e.g. src/index.js)',
          },
          content: {
            type: 'string',
            description: 'Full file content to write',
          },
        },
        required: ['path', 'content'],
      },
    } as Tool,
    {
      name: 'run_code_tests',
      description:
        'Run the test suite for the project (Vitest/Jest via npm test). ' +
        'Returns structured pass/fail counts and failure stack traces.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    } as Tool,
    {
      name: 'git_manager',
      description:
        'Sandboxed git operations inside the project root. ' +
        'Supports status, add, commit, push, log. ' +
        'If GITHUB_TOKEN is provided, push uses it for HTTPS remotes.',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['status', 'add', 'commit', 'push', 'log'],
            description: 'Git action to perform',
          },
          args: {
            type: 'array',
            description: 'Action-specific arguments',
            items: { type: 'string' },
          },
        },
        required: ['action'],
      },
    } as Tool,
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: rawArgs } = request.params;
  log(`tool call: ${name}`);

  try {
    let result: unknown;
    if (name === 'write_code_file') {
      const args = WriteCodeFileSchema.parse(rawArgs);
      result = await writeCodeFile(args.path, args.content);
    } else if (name === 'run_code_tests') {
      result = await runCodeTests();
    } else if (name === 'git_manager') {
      const args = GitManagerSchema.parse(rawArgs);
      result = await gitManager(args.action, ...args.args);
    } else {
      throw new Error(`Unknown tool: ${name}`);
    }

    return {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      isError: false,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log(`tool error: ${message}`);
    return {
      content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message }) }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log('connected on stdio');
}

main().catch((err) => {
  log(`fatal: ${err.message}`);
  process.exit(1);
});
