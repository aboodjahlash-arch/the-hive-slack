import path from 'node:path';

/**
 * Return the sandbox root directory for all MCP file/git operations.
 * Controlled by the HIVE_SANDBOX_ROOT environment variable; otherwise a
 * project-local `hive-workspace` folder is used. All paths passed to MCP
 * tools are resolved relative to this root and rejected if they escape it.
 */
export function getSandboxRoot(): string {
  const root = process.env.HIVE_SANDBOX_ROOT;
  if (!root) {
    return path.resolve(process.cwd(), 'hive-workspace');
  }
  return path.resolve(root);
}

/**
 * Validate that `inputPath` resolves to a location inside the sandbox root.
 * Throws a clear error on escape attempts. Allows relative paths and paths
 * that point deeper inside the sandbox only.
 */
export function validatePath(inputPath: string): string {
  const root = getSandboxRoot();
  const resolved = path.resolve(root, inputPath);
  const rel = path.relative(root, resolved);

  // path.relative returns something starting with '..' or the absolute drive
  // letter when the resolved path escapes the root on Windows.
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(
      `Path "${inputPath}" escapes the sandbox root "${root}". ` +
        'Only relative paths inside the workspace are allowed.',
    );
  }
  return resolved;
}
