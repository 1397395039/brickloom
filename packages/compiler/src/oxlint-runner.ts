import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface OxlintRunResult {
  passed: boolean;
  output: string;
}

/**
 * Runs workspace Oxlint (with `.oxlintrc.json`) against candidate `schema.ts` and `index.tsx`
 * in an isolated temporary directory to verify React Hooks rules, JSX keys, and static correctness.
 */
export async function runOxlintCheck(params: {
  schemaSource: string;
  componentSource: string;
  workspaceRoot: string;
}): Promise<OxlintRunResult> {
  const tempDir = await mkdtemp(join(tmpdir(), 'brick-oxlint-'));
  try {
    const schemaPath = join(tempDir, 'schema.ts');
    const compPath = join(tempDir, 'index.tsx');
    await writeFile(schemaPath, params.schemaSource, 'utf8');
    await writeFile(compPath, params.componentSource, 'utf8');

    const oxlintBin = resolve(params.workspaceRoot, 'node_modules/.bin/oxlint');
    const configPath = resolve(params.workspaceRoot, '.oxlintrc.json');

    try {
      const { stdout, stderr } = await execFileAsync(
        oxlintBin,
        ['-c', configPath, schemaPath, compPath],
        { timeout: 15000 },
      );
      return {
        passed: true,
        output: (stdout || stderr || 'Oxlint passed (0 errors)').trim(),
      };
    } catch (err: any) {
      if (err?.code === 'ENOENT') {
        if (process.env.BRICK_ALLOW_SKIP_OXLINT === '1') {
          return {
            passed: true,
            output: 'Oxlint binary not found; skipped via BRICK_ALLOW_SKIP_OXLINT=1.',
          };
        }
        return {
          passed: false,
          output: `未找到工作区 Oxlint 可执行文件 (${oxlintBin})，为防止安全门禁绕过已阻断编译。`,
        };
      }
      return {
        passed: false,
        output: `${err?.stdout ?? ''}\n${err?.stderr ?? err?.message ?? ''}`.trim(),
      };
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
