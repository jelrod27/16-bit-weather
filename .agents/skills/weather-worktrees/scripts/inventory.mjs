import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

function run(command, args) {
  return execFileSync(command, args, {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 16 * 1024 * 1024,
  });
}

function git(...args) {
  return run('git', ['--no-optional-locks', ...args]);
}

export function parseTrees(raw) {
  return raw.split('\0\0').filter(Boolean).map((record, index) => {
    const fields = record.split('\0');
    const value = key => fields.find(field => field.startsWith(key + ' '))?.slice(key.length + 1);
    const flag = key => fields.includes(key) || value(key) !== undefined;
    return {
      path: value('worktree'), head: value('HEAD'), branch: value('branch')?.replace(/^refs\/heads\//, ''),
      primary: index === 0, locked: flag('locked'), prunable: flag('prunable'),
    };
  });
}

function pullRequests() {
  const list = state => JSON.parse(run('gh', [
    'pr', 'list', '--repo', 'jelrod27/16-bit-weather', '--state', state, '--limit', '300',
    '--json', 'number,state,headRefName,headRefOid,baseRefName,isCrossRepository',
  ]));
  const open = list('open');
  if (open.length >= 300) throw new Error('Open PR list may be incomplete');
  return [...open, ...list('merged')].filter(pr => pr.isCrossRepository === false);
}

// A merged checkout may supply dependencies or config to an active sibling.
function rootLinks(tree) {
  if (tree.status === 'missing') return [];
  try {
    const entries = readdirSync(tree.path, { withFileTypes: true });
    return entries.filter(entry => entry.isSymbolicLink())
      .map(entry => {
        const path = join(tree.path, entry.name);
        try {
          return realpathSync(path);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          // Keep the owner of a broken link and check its intended target too.
          tree.danglingLink = true;
          return resolve(tree.path, readlinkSync(path));
        }
      });
  } catch {
    return null;
  }
}

export function dependencies(trees, readLinks = rootLinks) {
  const links = trees.map(readLinks);
  return trees.map(tree => {
    const usedBy = trees.filter((other, index) => {
      if (other === tree) return false;
      const inside = path => path === tree.path || path.startsWith(tree.path + sep);
      return inside(other.path) || links[index]?.some(inside);
    }).map(other => other.path);
    return { ...tree, usedBy, uncheckedLinks: links.includes(null) };
  });
}

export function classify(tree, prs) {
  const { branch, head } = tree;
  const open = prs?.find(pr => pr.state === 'OPEN' &&
    (pr.headRefName === branch || pr.headRefOid === head));
  const merged = prs?.find(pr => pr.state === 'MERGED' && pr.baseRefName === 'main' &&
    pr.headRefName === branch && pr.headRefOid === head);
  const reasons = [];
  if (tree.primary) reasons.push('primary');
  if (tree.current) reasons.push('current');
  if (tree.locked) reasons.push('locked');
  if (tree.danglingLink) reasons.push('broken symlink');
  if (tree.uncheckedLinks) reasons.push('incomplete link check');
  if (tree.usedBy?.length) reasons.push('used by ' + JSON.stringify(tree.usedBy));
  if (!branch) reasons.push('detached');
  if (branch === 'main') reasons.push('main');
  if (tree.status !== 'clean') reasons.push(tree.status);
  if (tree.ignored) reasons.push('ignored files');
  if (open) reasons.push('open PR #' + open.number);
  if (!prs) reasons.push('PRs unavailable');
  if (tree.ahead == null) reasons.push('unknown ancestry');
  else if (tree.ahead && !merged) reasons.push('unverified commits');

  const stale = tree.prunable && tree.status === 'missing' && !tree.locked;
  let action = reasons.length ? 'keep' : 'review';
  if (reasons.length === 1 && tree.ignored) action = 'inspect ignored';
  if (stale) action = 'inspect metadata';
  return { ...tree, mergedPR: merged?.number, reasons, action };
}

function inspect(tree, base, sizes) {
  try {
    tree.ahead = Number(git('rev-list', '--count', base + '..' + tree.head));
  } catch {
    tree.ahead = null;
  }
  try {
    lstatSync(tree.path);
  } catch (error) {
    tree.status = error.code === 'ENOENT' ? 'missing' : 'unknown';
    return;
  }
  tree.status = 'unknown';
  try {
    const local = (...args) => git('-C', tree.path, ...args);
    if (tree.prunable || local('rev-parse', '--show-toplevel').trimEnd() !== tree.path ||
        local('rev-parse', 'HEAD').trim() !== tree.head) return;
    const entries = local('status', '--porcelain=v1', '-z', '--untracked-files=normal',
      '--ignore-submodules=none', '--ignored=matching').split('\0').filter(Boolean);
    tree.ignored = entries.some(entry => entry.startsWith('!! '));
    tree.status = entries.some(entry => !entry.startsWith('!! ')) ? 'dirty' : 'clean';
  } catch {
    return;
  }
  if (sizes && !tree.primary) {
    try {
      tree.kib = Number.parseInt(run('du', ['-sk', tree.path]), 10);
    } catch {
      tree.kib = null;
    }
  }
}

function inventory(args) {
  if (args.some(arg => !['--github', '--sizes', '--json'].includes(arg))) {
    throw new Error('Usage: npm run worktrees -- [--github] [--sizes] [--json]');
  }
  const base = git('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}').trim();
  const current = git('rev-parse', '--show-toplevel').trimEnd();
  let prs;
  if (args.includes('--github')) {
    try {
      prs = pullRequests();
    } catch {
      console.warn('Unable to verify PRs. Keeping all existing worktrees.');
      process.exitCode = 1;
    }
  }
  const trees = dependencies(parseTrees(git('worktree', 'list', '--porcelain', '-z')).map(tree => {
    tree.current = tree.path === current;
    inspect(tree, base, args.includes('--sizes'));
    return tree;
  })).map(tree => classify(tree, prs));
  if (args.includes('--json')) {
    process.stdout.write(JSON.stringify({ base, github: Boolean(prs), trees }, null, 2) + '\n');
    return;
  }
  console.info('Read-only snapshot against origin/main', base, '•', trees.length, 'worktrees');
  for (const action of ['inspect metadata', 'inspect ignored', 'review', 'keep']) {
    const group = trees.filter(tree => tree.action === action);
    const measured = group.filter(t => t.kib != null);
    const gib = measured.reduce((sum, t) => sum + t.kib, 0) / 1024 ** 2;
    console.info('\n' + action.toUpperCase(), group.length,
      measured.length ? '(' + gib.toFixed(2) + ' GiB across ' + measured.length + ' measured)' : '');
    for (const t of group) {
      console.info(JSON.stringify(t.path), t.branch ?? 'DETACHED', t.head?.slice(0, 10),
        'ahead=' + (t.ahead ?? '?'), t.mergedPR ? 'merged #' + t.mergedPR : '',
        t.kib == null ? '' : Math.round(t.kib / 1024) + ' MiB', t.reasons.join(', '));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  inventory(process.argv.slice(2));
}
