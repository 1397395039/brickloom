#!/usr/bin/env node
/**
 * Brickloom 严格 Gitflow 与 Conventional Commits 共享校验模块。
 * 本地 .githooks/ 与 GitHub Actions CI 共用本脚本，保证规则完全一致。
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_COMMIT_TYPES = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
];

export const MAX_HEADER_LENGTH = 120;
export const ZERO_SHA = '0000000000000000000000000000000000000000';

const AUTO_ALLOW_PATTERNS = [
  /^Merge (?:branch|remote-tracking branch|pull request|tag) /,
  /^Merge .+ into .+/,
  /^Revert ".*"/,
  /^(?:fixup|squash|amend)! /,
];

const HEADER_REGEX = new RegExp(
  `^(${ALLOWED_COMMIT_TYPES.join('|')})(?:\\(([a-z0-9]+(?:[-/][a-z0-9]+)*)\\))?(!)?: (.+)$`,
);

const BRANCH_PATTERNS = [
  { kind: 'feature', regex: /^feature\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/ },
  { kind: 'bugfix', regex: /^bugfix\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/ },
  { kind: 'release', regex: /^release\/v?\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/ },
  { kind: 'hotfix', regex: /^hotfix\/[a-z0-9]+(?:[.-][a-z0-9]+)*$/ },
];

const SEMVER_TAG_REGEX = /^v\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/;

/**
 * 去除 refs/heads/ 前缀，返回规范化分支名。
 */
function normalizeBranch(branchName) {
  return String(branchName ?? '').trim().replace(/^refs\/heads\//, '');
}

/**
 * 校验单条提交信息是否符合 Conventional Commits 规范。
 */
export function validateCommitMessage(rawMessage) {
  const lines = String(rawMessage ?? '')
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'));

  // 去掉首尾纯空白行
  while (lines.length > 0 && lines[0].trim() === '') {
    lines.shift();
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }

  if (lines.length === 0) {
    return { ok: false, reason: '提交信息不能为空。' };
  }

  const header = lines[0].trimEnd();

  if (AUTO_ALLOW_PATTERNS.some((pattern) => pattern.test(header))) {
    return { ok: true };
  }

  const match = HEADER_REGEX.exec(header);
  if (!match) {
    return {
      ok: false,
      reason: [
        `提交标题不符合 Conventional Commits 规范: "${header}"`,
        '正确格式: <type>(<scope>): <subject>（scope 可选，支持中英文描述）',
        `允许的 type: ${ALLOWED_COMMIT_TYPES.join(', ')}`,
        '示例: feat(studio): 新增页面连线拖拽交互',
      ].join('\n'),
    };
  }

  if (header.length > MAX_HEADER_LENGTH) {
    return {
      ok: false,
      reason: `提交标题长度为 ${header.length}，超出上限 ${MAX_HEADER_LENGTH} 字符（建议 ≤ 72 字符）。`,
    };
  }

  const subject = match[4].trim();
  if (!subject) {
    return { ok: false, reason: '提交描述（subject）不能为空。' };
  }

  if (/[.。]$/.test(subject)) {
    return { ok: false, reason: '提交标题末尾请勿添加句号（. 或 。）。' };
  }

  if (lines.length > 1 && lines[1].trim() !== '') {
    return { ok: false, reason: '提交标题与正文（body）之间必须保留一个空行。' };
  }

  return { ok: true };
}

/**
 * 校验分支名是否符合标准 Gitflow 命名规范。
 */
export function validateBranchName(rawBranch) {
  const branch = normalizeBranch(rawBranch);

  if (branch === 'main') {
    return { ok: true, kind: 'main' };
  }
  if (branch === 'develop') {
    return { ok: true, kind: 'develop' };
  }

  for (const { kind, regex } of BRANCH_PATTERNS) {
    if (regex.test(branch)) {
      return { ok: true, kind };
    }
  }

  return {
    ok: false,
    reason: [
      `分支名 "${branch}" 不符合 Gitflow 规范。`,
      '允许的分支格式:',
      '  - main / develop（长期保护分支）',
      '  - feature/<kebab-case>（新功能，从 develop 切出）',
      '  - bugfix/<kebab-case>（缺陷修复，从 develop 切出）',
      '  - release/<X.Y.Z>（发版准备，从 develop 切出）',
      '  - hotfix/<name-or-version>（线上热修，从 main 切出）',
    ].join('\n'),
  };
}

/**
 * 从 Git MERGE_MSG 中提取被合并的源分支名。
 */
export function extractMergeSourceBranch(mergeMessage) {
  const firstLine = String(mergeMessage ?? '').split(/\r?\n/)[0]?.trim() ?? '';

  const branchMatch = /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(firstLine);
  if (branchMatch) {
    return branchMatch[1].replace(/^(?:remotes\/[^/]+\/|origin\/)/, '');
  }

  const prMatch = /^Merge pull request #\d+ from [^/]+\/(.+)$/.exec(firstLine);
  if (prMatch) {
    return prMatch[1].trim();
  }

  return undefined;
}

/**
 * 校验当前分支是否允许提交或执行合并。
 */
export function validateCommitOnBranch({
  branchName,
  isMerge = false,
  mergeSourceBranch,
  allowDirect = false,
}) {
  if (allowDirect) {
    return { ok: true };
  }

  const branch = normalizeBranch(branchName);
  // 放行 detached HEAD（如 rebase / bisect / cherry-pick 场景）
  if (!branch || branch === 'HEAD') {
    return { ok: true };
  }

  if (branch === 'main') {
    if (!isMerge) {
      return {
        ok: false,
        reason:
          '禁止在 main 分支直接提交。请从 develop 切出 release/<X.Y.Z> 或从 main 切出 hotfix/<name> 后通过合并（--no-ff）进入 main。',
      };
    }

    if (mergeSourceBranch) {
      const sourceCheck = validateBranchName(mergeSourceBranch);
      if (!sourceCheck.ok || (sourceCheck.kind !== 'release' && sourceCheck.kind !== 'hotfix')) {
        return {
          ok: false,
          reason: `禁止将 "${mergeSourceBranch}" 直接合并到 main。main 仅接受 release/* 或 hotfix/* 分支合入。`,
        };
      }
    }

    return { ok: true };
  }

  if (branch === 'develop') {
    if (!isMerge) {
      return {
        ok: false,
        reason:
          '禁止在 develop 分支直接提交。请从 develop 切出 feature/<name> 或 bugfix/<name> 开发后再合并回 develop。',
      };
    }

    if (mergeSourceBranch) {
      const sourceCheck = validateBranchName(mergeSourceBranch);
      const allowedKinds = new Set(['feature', 'bugfix', 'release', 'hotfix', 'main']);
      if (!sourceCheck.ok || !allowedKinds.has(sourceCheck.kind)) {
        return {
          ok: false,
          reason: `禁止将 "${mergeSourceBranch}" 合并到 develop。允许来源: feature/*, bugfix/*, release/*, hotfix/*, main。`,
        };
      }
    }

    return { ok: true };
  }

  const branchCheck = validateBranchName(branch);
  if (!branchCheck.ok) {
    return { ok: false, reason: branchCheck.reason };
  }

  return { ok: true };
}

/**
 * 校验 Pull Request 的 Gitflow 合入方向是否合法。
 */
export function validatePullRequestFlow({ baseBranch, headBranch }) {
  const base = normalizeBranch(baseBranch);
  const head = normalizeBranch(headBranch);

  const baseCheck = validateBranchName(base);
  if (!baseCheck.ok) {
    return { ok: false, reason: `目标分支不符合 Gitflow 规范:\n${baseCheck.reason}` };
  }

  const headCheck = validateBranchName(head);
  if (!headCheck.ok) {
    return { ok: false, reason: `源分支不符合 Gitflow 规范:\n${headCheck.reason}` };
  }

  if (baseCheck.kind === 'main') {
    if (headCheck.kind !== 'release' && headCheck.kind !== 'hotfix') {
      return {
        ok: false,
        reason: `PR 合入方向不合法: ${head} → main。合入 main 仅允许来自 release/* 或 hotfix/* 分支。`,
      };
    }
  } else if (baseCheck.kind === 'develop') {
    const allowed = new Set(['feature', 'bugfix', 'release', 'hotfix', 'main']);
    if (!allowed.has(headCheck.kind)) {
      return {
        ok: false,
        reason: `PR 合入方向不合法: ${head} → develop。合入 develop 仅允许来自 feature/*、bugfix/*、release/*、hotfix/* 或 main。`,
      };
    }
  } else if (baseCheck.kind === 'release') {
    const allowed = new Set(['bugfix', 'hotfix', 'develop']);
    if (!allowed.has(headCheck.kind)) {
      return {
        ok: false,
        reason: `PR 合入方向不合法: ${head} → ${base}。发版分支仅允许合入 bugfix/*、hotfix/* 或 develop（禁止在 release 阶段新增 feature/*）。`,
      };
    }
  }

  return { ok: true };
}

/**
 * 校验 pre-push 阶段的引用更新列表。
 */
export function validatePushUpdates(updates) {
  const errors = [];

  for (const update of updates) {
    const { localSha, remoteRef, isForcePush = false } = update;
    const isDelete = localSha === ZERO_SHA;

    if (remoteRef.startsWith('refs/heads/')) {
      const branch = remoteRef.slice('refs/heads/'.length);
      const isProtected = branch === 'main' || branch === 'develop';

      if (isDelete) {
        if (isProtected) {
          errors.push(`禁止删除受保护的长期分支: ${branch}`);
        }
        continue;
      }

      if (isProtected && isForcePush) {
        errors.push(`禁止对受保护的长期分支执行强推（force-push）: ${branch}`);
      }

      const branchCheck = validateBranchName(branch);
      if (!branchCheck.ok) {
        errors.push(branchCheck.reason);
      }
    } else if (remoteRef.startsWith('refs/tags/') && !isDelete) {
      const tag = remoteRef.slice('refs/tags/'.length);
      if (!SEMVER_TAG_REGEX.test(tag)) {
        errors.push(`标签 "${tag}" 不符合 SemVer 规范（应为 vX.Y.Z，例如 v0.1.0 或 v1.0.0-rc.1）。`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/* -------------------------------------------------------------------------- */
/* CLI 入口：供 .githooks/* 与 GitHub Actions CI 直接调用                       */
/* -------------------------------------------------------------------------- */

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function getGitPath(name) {
  return runGit(['rev-parse', '--git-path', name]);
}

function detectForcePush(localSha, remoteSha) {
  if (localSha === ZERO_SHA || remoteSha === ZERO_SHA) {
    return false;
  }

  try {
    execFileSync('git', ['cat-file', '-e', `${remoteSha}^{commit}`], { stdio: 'ignore' });
  } catch {
    return false;
  }

  try {
    execFileSync('git', ['merge-base', '--is-ancestor', remoteSha, localSha], { stdio: 'ignore' });
    return false;
  } catch {
    return true;
  }
}

function getCurrentBranch() {
  try {
    return runGit(['symbolic-ref', '--short', 'HEAD']);
  } catch {
    return 'HEAD';
  }
}

function resolveMergeSourceBranch(mergeMessage) {
  const fromMsg = extractMergeSourceBranch(mergeMessage);
  if (fromMsg) {
    return fromMsg;
  }

  // 若用户通过 -m 自定义了合并信息，尝试从 MERGE_HEAD 反查指向该提交的分支名
  const mergeHeadPath = getGitPath('MERGE_HEAD');
  if (!existsSync(mergeHeadPath)) {
    return undefined;
  }

  try {
    const mergeHeadSha = readFileSync(mergeHeadPath, 'utf8').split(/\r?\n/)[0]?.trim();
    if (!mergeHeadSha) {
      return undefined;
    }
    const candidates = runGit([
      'for-each-ref',
      '--points-at',
      mergeHeadSha,
      '--format=%(refname:short)',
      'refs/heads',
      'refs/remotes/origin',
    ])
      .split(/\r?\n/)
      .map((name) => name.trim().replace(/^origin\//, ''))
      .filter((name) => name && name !== 'HEAD');

    // 优先匹配临时发版/热修/特性分支，避免误判为 main/develop
    const priority = ['release/', 'hotfix/', 'feature/', 'bugfix/'];
    for (const prefix of priority) {
      const matched = candidates.find((name) => name.startsWith(prefix));
      if (matched) return matched;
    }
    return candidates[0];
  } catch {
    return undefined;
  }
}

function fail(message) {
  console.error(`\n[Gitflow 校验失败]\n${message}\n`);
  process.exit(1);
}

function main() {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case 'check-commit-msg': {
      const msgFile = args[0];
      if (!msgFile) {
        fail('缺少 commit message 文件路径参数。');
      }
      const raw = readFileSync(msgFile, 'utf8');

      // 若处于合并提交（如无冲突 git merge --no-ff），在 commit-msg 阶段校验合并方向
      const mergeHeadPath = getGitPath('MERGE_HEAD');
      if (existsSync(mergeHeadPath)) {
        const allowDirect = process.env.GITFLOW_ALLOW_DIRECT === '1';
        const branchName = getCurrentBranch();
        const mergeSourceBranch = resolveMergeSourceBranch(raw);
        const mergeCheck = validateCommitOnBranch({
          branchName,
          isMerge: true,
          mergeSourceBranch,
          allowDirect,
        });
        if (!mergeCheck.ok) {
          fail(`${mergeCheck.reason}\n（若确有极端应急场景需绕过，可临时设置 GITFLOW_ALLOW_DIRECT=1）`);
        }
      }

      const result = validateCommitMessage(raw);
      if (!result.ok) {
        fail(result.reason);
      }
      break;
    }

    case 'check-commit-text': {
      const text = args.join(' ');
      const result = validateCommitMessage(text);
      if (!result.ok) {
        fail(result.reason);
      }
      break;
    }

    case 'check-branch': {
      const allowDirect = process.env.GITFLOW_ALLOW_DIRECT === '1';
      const branchName = getCurrentBranch();

      const mergeHeadPath = getGitPath('MERGE_HEAD');
      const mergeMsgPath = getGitPath('MERGE_MSG');
      const isMerge = existsSync(mergeHeadPath);
      const mergeSourceBranch = isMerge
        ? resolveMergeSourceBranch(existsSync(mergeMsgPath) ? readFileSync(mergeMsgPath, 'utf8') : '')
        : undefined;

      const result = validateCommitOnBranch({
        branchName,
        isMerge,
        mergeSourceBranch,
        allowDirect,
      });
      if (!result.ok) {
        fail(`${result.reason}\n（若确有极端应急场景需绕过，可临时设置 GITFLOW_ALLOW_DIRECT=1）`);
      }
      break;
    }

    case 'check-pre-push': {
      const stdin = readFileSync(0, 'utf8').trim();
      if (!stdin) {
        break;
      }

      const updates = stdin
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [localRef, localSha, remoteRef, remoteSha] = line.split(/\s+/);
          return {
            localRef,
            localSha,
            remoteRef,
            remoteSha,
            isForcePush: detectForcePush(localSha, remoteSha),
          };
        });

      const result = validatePushUpdates(updates);
      if (!result.ok) {
        fail(result.errors.join('\n\n'));
      }
      break;
    }

    case 'check-pr-flow': {
      const [baseBranch, headBranch] = args;
      if (!baseBranch || !headBranch) {
        fail('用法: node scripts/gitflow/validate.mjs check-pr-flow <baseBranch> <headBranch>');
      }
      const result = validatePullRequestFlow({ baseBranch, headBranch });
      if (!result.ok) {
        fail(result.reason);
      }
      console.log(`[Gitflow 校验通过] PR 流向合法: ${headBranch} → ${baseBranch}`);
      break;
    }

    case 'check-commit-range': {
      const [baseRef, headRef = 'HEAD'] = args;
      if (!baseRef) {
        fail('用法: node scripts/gitflow/validate.mjs check-commit-range <baseRef> [headRef]');
      }
      const rawLog = runGit(['log', '--format=%H%x1f%B%x1e', `${baseRef}..${headRef}`]);
      if (!rawLog) {
        console.log('[Gitflow 校验通过] 范围内无新增提交。');
        break;
      }
      const records = rawLog.split('\x1e').filter((entry) => entry.trim().length > 0);
      const failures = [];
      for (const record of records) {
        const sepIdx = record.indexOf('\x1f');
        if (sepIdx === -1) continue;
        const sha = record.slice(0, sepIdx).trim().slice(0, 8);
        const body = record.slice(sepIdx + 1).trim();
        const res = validateCommitMessage(body);
        if (!res.ok) {
          failures.push(`提交 ${sha} 校验失败:\n${res.reason}`);
        }
      }
      if (failures.length > 0) {
        fail(failures.join('\n\n'));
      }
      console.log(`[Gitflow 校验通过] 共检查 ${records.length} 条提交，全部符合规范。`);
      break;
    }

    default:
      fail(
        '未知命令。可用命令: check-commit-msg | check-commit-text | check-branch | check-pre-push | check-pr-flow | check-commit-range',
      );
  }
}

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  main();
}
