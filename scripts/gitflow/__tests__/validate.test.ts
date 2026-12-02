import { describe, expect, it } from 'vitest';
import {
  extractMergeSourceBranch,
  validateBranchName,
  validateCommitMessage,
  validateCommitOnBranch,
  validatePullRequestFlow,
  validatePushUpdates,
} from '../validate.mjs';

describe('validateCommitMessage', () => {
  it('接受标准英文与中文 Conventional Commits', () => {
    expect(validateCommitMessage('feat(studio): add drag-to-wire route overlay')).toEqual({ ok: true });
    expect(validateCommitMessage('fix(agent-server): 修复多页路由死链检测边界条件')).toEqual({ ok: true });
    expect(validateCommitMessage('chore: update git hooks')).toEqual({ ok: true });
    expect(validateCommitMessage('feat(spec)!: breaking change on site schema')).toEqual({ ok: true });
    expect(validateCommitMessage('docs(ci/gitflow): 补充 Gitflow 分支协作文档')).toEqual({ ok: true });
  });

  it('接受带空行分隔正文与注释行的多行提交信息', () => {
    const msg = [
      'refactor(compiler): extract AST import verifier',
      '',
      '拆分 AST 校验逻辑以便复用。',
      '# Please enter the commit message for your changes.',
    ].join('\n');
    expect(validateCommitMessage(msg)).toEqual({ ok: true });
  });

  it('自动放行标准 Merge、Revert 与 fixup/squash 提交', () => {
    expect(validateCommitMessage("Merge branch 'feature/gitflow-convention' into develop")).toEqual({ ok: true });
    expect(validateCommitMessage('Merge pull request #42 from 1397395039/feature/demo')).toEqual({ ok: true });
    expect(validateCommitMessage('Merge tag \'v0.0.5\' into develop')).toEqual({ ok: true });
    expect(validateCommitMessage('Revert "feat(studio): add broken toggle"')).toEqual({ ok: true });
    expect(validateCommitMessage('fixup! feat(studio): add drag-to-wire')).toEqual({ ok: true });
    expect(validateCommitMessage('squash! fix(spec): handle empty slug')).toEqual({ ok: true });
  });

  it('拒绝空消息、非法类型、大写 scope、缺少冒号空格与结尾句号', () => {
    expect(validateCommitMessage('').ok).toBe(false);
    expect(validateCommitMessage('# only comment').ok).toBe(false);
    expect(validateCommitMessage('update readme').ok).toBe(false);
    expect(validateCommitMessage('feature(studio): wrong type name').ok).toBe(false);
    expect(validateCommitMessage('feat(Studio): uppercase scope').ok).toBe(false);
    expect(validateCommitMessage('feat(studio):missing space after colon').ok).toBe(false);
    expect(validateCommitMessage('feat(studio): trailing period.').ok).toBe(false);
    expect(validateCommitMessage('feat(studio): 中文结尾句号。').ok).toBe(false);
  });

  it('拒绝超过 120 字符的标题或未用空行分隔正文的多行提交', () => {
    const tooLong = `feat(studio): ${'a'.repeat(110)}`;
    expect(validateCommitMessage(tooLong).ok).toBe(false);

    const noBlankLine = 'feat(studio): add feature\nsecond line without blank line';
    expect(validateCommitMessage(noBlankLine).ok).toBe(false);
  });
});

describe('validateBranchName', () => {
  it('接受长期分支 main / develop 与规范的 Gitflow 临时分支', () => {
    expect(validateBranchName('main')).toEqual({ ok: true, kind: 'main' });
    expect(validateBranchName('develop')).toEqual({ ok: true, kind: 'develop' });
    expect(validateBranchName('feature/gitflow-convention')).toEqual({ ok: true, kind: 'feature' });
    expect(validateBranchName('feature/studio/canvas-zoom')).toEqual({ ok: true, kind: 'feature' });
    expect(validateBranchName('bugfix/fix-dead-link-check')).toEqual({ ok: true, kind: 'bugfix' });
    expect(validateBranchName('release/0.1.0')).toEqual({ ok: true, kind: 'release' });
    expect(validateBranchName('release/v1.2.0-rc.1')).toEqual({ ok: true, kind: 'release' });
    expect(validateBranchName('hotfix/0.0.5')).toEqual({ ok: true, kind: 'hotfix' });
    expect(validateBranchName('hotfix/csp-sandbox-escape')).toEqual({ ok: true, kind: 'hotfix' });
  });

  it('拒绝非 Gitflow 命名分支', () => {
    expect(validateBranchName('feat/my-feature').ok).toBe(false);
    expect(validateBranchName('fix/bug').ok).toBe(false);
    expect(validateBranchName('dev').ok).toBe(false);
    expect(validateBranchName('master').ok).toBe(false);
    expect(validateBranchName('feature/').ok).toBe(false);
    expect(validateBranchName('feature/UpperCase').ok).toBe(false);
    expect(validateBranchName('release/next').ok).toBe(false);
    expect(validateBranchName('hotfix/').ok).toBe(false);
  });
});

describe('validateCommitOnBranch', () => {
  it('禁止在 main 和 develop 上直接创建普通提交', () => {
    expect(validateCommitOnBranch({ branchName: 'main', isMerge: false }).ok).toBe(false);
    expect(validateCommitOnBranch({ branchName: 'develop', isMerge: false }).ok).toBe(false);
  });

  it('仅放行符合 Gitflow 方向的合并提交', () => {
    expect(
      validateCommitOnBranch({ branchName: 'main', isMerge: true, mergeSourceBranch: 'release/0.1.0' }).ok,
    ).toBe(true);
    expect(
      validateCommitOnBranch({ branchName: 'main', isMerge: true, mergeSourceBranch: 'hotfix/0.0.5' }).ok,
    ).toBe(true);
    expect(
      validateCommitOnBranch({ branchName: 'main', isMerge: true, mergeSourceBranch: 'feature/foo' }).ok,
    ).toBe(false);
    expect(
      validateCommitOnBranch({ branchName: 'main', isMerge: true, mergeSourceBranch: 'develop' }).ok,
    ).toBe(false);

    expect(
      validateCommitOnBranch({ branchName: 'develop', isMerge: true, mergeSourceBranch: 'feature/foo' }).ok,
    ).toBe(true);
    expect(
      validateCommitOnBranch({ branchName: 'develop', isMerge: true, mergeSourceBranch: 'bugfix/bar' }).ok,
    ).toBe(true);
    expect(
      validateCommitOnBranch({ branchName: 'develop', isMerge: true, mergeSourceBranch: 'release/0.1.0' }).ok,
    ).toBe(true);
    expect(
      validateCommitOnBranch({ branchName: 'develop', isMerge: true, mergeSourceBranch: 'hotfix/0.0.5' }).ok,
    ).toBe(true);
    expect(
      validateCommitOnBranch({ branchName: 'develop', isMerge: true, mergeSourceBranch: 'main' }).ok,
    ).toBe(true);
  });

  it('允许在合规临时分支和 detached HEAD 提交，并支持应急放行标记', () => {
    expect(validateCommitOnBranch({ branchName: 'feature/canvas-snap', isMerge: false }).ok).toBe(true);
    expect(validateCommitOnBranch({ branchName: 'bugfix/route-404', isMerge: false }).ok).toBe(true);
    expect(validateCommitOnBranch({ branchName: 'release/0.1.0', isMerge: false }).ok).toBe(true);
    expect(validateCommitOnBranch({ branchName: 'hotfix/auth-fix', isMerge: false }).ok).toBe(true);
    expect(validateCommitOnBranch({ branchName: 'HEAD', isMerge: false }).ok).toBe(true);
    expect(validateCommitOnBranch({ branchName: 'feat/bad', isMerge: false }).ok).toBe(false);
    expect(validateCommitOnBranch({ branchName: 'main', isMerge: false, allowDirect: true }).ok).toBe(true);
  });
});

describe('validatePullRequestFlow', () => {
  it('校验 Gitflow 的 PR 源分支与目标分支方向', () => {
    expect(validatePullRequestFlow({ baseBranch: 'main', headBranch: 'release/0.1.0' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'main', headBranch: 'hotfix/urgent-fix' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'main', headBranch: 'develop' }).ok).toBe(false);
    expect(validatePullRequestFlow({ baseBranch: 'main', headBranch: 'feature/new-ui' }).ok).toBe(false);

    expect(validatePullRequestFlow({ baseBranch: 'develop', headBranch: 'feature/new-ui' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'develop', headBranch: 'bugfix/fix-css' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'develop', headBranch: 'release/0.1.0' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'develop', headBranch: 'hotfix/0.0.5' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'develop', headBranch: 'main' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'develop', headBranch: 'feat/bad-prefix' }).ok).toBe(false);

    expect(validatePullRequestFlow({ baseBranch: 'release/0.1.0', headBranch: 'bugfix/rc-fix' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'release/0.1.0', headBranch: 'hotfix/0.0.5' }).ok).toBe(true);
    expect(validatePullRequestFlow({ baseBranch: 'release/0.1.0', headBranch: 'feature/scope-creep' }).ok).toBe(false);
  });
});

describe('validatePushUpdates & extractMergeSourceBranch', () => {
  const ZERO = '0000000000000000000000000000000000000000';
  const SHA_A = '1111111111111111111111111111111111111111';
  const SHA_B = '2222222222222222222222222222222222222222';

  it('校验 pre-push 引用更新并禁止删除或强推受保护分支', () => {
    expect(
      validatePushUpdates([
        { localRef: 'refs/heads/feature/gitflow-convention', localSha: SHA_A, remoteRef: 'refs/heads/feature/gitflow-convention', remoteSha: ZERO },
      ]),
    ).toEqual({ ok: true, errors: [] });

    expect(
      validatePushUpdates([
        { localRef: 'refs/tags/v0.1.0', localSha: SHA_A, remoteRef: 'refs/tags/v0.1.0', remoteSha: ZERO },
      ]),
    ).toEqual({ ok: true, errors: [] });

    // 删除 main / develop 必须拒绝
    expect(
      validatePushUpdates([
        { localRef: '(delete)', localSha: ZERO, remoteRef: 'refs/heads/main', remoteSha: SHA_A },
      ]).ok,
    ).toBe(false);
    expect(
      validatePushUpdates([
        { localRef: '(delete)', localSha: ZERO, remoteRef: 'refs/heads/develop', remoteSha: SHA_A },
      ]).ok,
    ).toBe(false);

    // 强推 main / develop 必须拒绝
    expect(
      validatePushUpdates([
        { localRef: 'refs/heads/main', localSha: SHA_B, remoteRef: 'refs/heads/main', remoteSha: SHA_A, isForcePush: true },
      ]).ok,
    ).toBe(false);

    // 推送非法分支名与非法 tag 必须拒绝
    expect(
      validatePushUpdates([
        { localRef: 'refs/heads/feat/bad', localSha: SHA_A, remoteRef: 'refs/heads/feat/bad', remoteSha: ZERO },
      ]).ok,
    ).toBe(false);
    expect(
      validatePushUpdates([
        { localRef: 'refs/tags/release-1', localSha: SHA_A, remoteRef: 'refs/tags/release-1', remoteSha: ZERO },
      ]).ok,
    ).toBe(false);

    // 允许删除远端旧的非规范分支（方便清理历史残留分支）
    expect(
      validatePushUpdates([
        { localRef: '(delete)', localSha: ZERO, remoteRef: 'refs/heads/feat/legacy', remoteSha: SHA_A },
      ]).ok,
    ).toBe(true);
  });

  it('能从 MERGE_MSG 首行准确解析源分支名称', () => {
    expect(extractMergeSourceBranch("Merge branch 'feature/gitflow-convention' into develop")).toBe(
      'feature/gitflow-convention',
    );
    expect(extractMergeSourceBranch("Merge remote-tracking branch 'origin/release/0.1.0' into main")).toBe(
      'release/0.1.0',
    );
    expect(extractMergeSourceBranch("Merge branch 'hotfix/0.0.5'")).toBe('hotfix/0.0.5');
    expect(extractMergeSourceBranch('unrelated text')).toBeUndefined();
  });
});
