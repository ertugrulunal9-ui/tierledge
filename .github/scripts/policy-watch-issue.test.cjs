const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const run = require('./policy-watch-issue.cjs');

const BOT = { login: 'github-actions[bot]' };
const RSS = 'RSS [neon] Lower prices (["price"]) https://neon.com/blog/a';
const STALE = 'STALE [service] neon (last_verified=2026-12-23, age=31d)';
const CHANGED = 'CHANGED [neon] https://neon.com/pricing (-1 / +1 lines)';
const issue = (number, state, lines, extra = {}) => ({
  number, state, title: '[Policy Watch] Pricing/credit review needed (2026-12-23)', user: BOT, comments: 0, body: lines.join('\n'), ...extra,
});

/** Runs the script against fake issues and returns what it wrote. */
async function report(lines, issues = [], comments = []) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'watch-')), 'report.txt');
  fs.writeFileSync(file, `Checked 52 records\n  ${lines.join('\n  ')}\nDone. 0 changed.\n`);
  const writes = [];
  const rest = {
    listForRepo: () => issues,
    listComments: () => comments,
    create: async (p) => writes.push(['create', p]),
    createComment: async (p) => writes.push([`comment ${p.issue_number}`, p]),
  };
  await run({
    github: { rest: { issues: rest }, paginate: async (fn, p) => fn(p) },
    context: { repo: { owner: 'o', repo: 'r' }, serverUrl: 'https://github.com', runId: 1 },
    core: { info() {} },
  }, file);
  fs.rmSync(path.dirname(file), { recursive: true });
  return writes.map(([kind, p]) => [kind, p.body.split('\n').filter((l) => /^(CHANGED|STALE|RSS|  [-+] )/.test(l))]);
}

test('opens an issue when none is open', async () => {
  assert.deepStrictEqual(await report([RSS, STALE]), [['create', [RSS, STALE]]]);
  assert.deepStrictEqual(await report([]), []);
});

test('comments only new findings on the open issue', async () => {
  const open = issue(7, 'open', [RSS]);
  assert.deepStrictEqual(await report([RSS], [open]), []);
  assert.deepStrictEqual(await report([RSS, STALE], [open]), [['comment 7', [STALE]]]);
});

test('a growing age does not make a stale record new', async () => {
  const open = issue(7, 'open', [], { comments: 1 });
  const next = STALE.replace('31d', '32d');
  assert.deepStrictEqual(await report([next], [open], [{ user: BOT, body: STALE }]), []);
});

test('a page change is always reported', async () => {
  assert.deepStrictEqual(await report([CHANGED], [issue(7, 'open', [CHANGED])]), [['comment 7', [CHANGED]]]);
});

test('a page change comes with its price lines', async () => {
  const lines = [CHANGED, '- Pro $20', '+ Pro $25'];
  assert.deepStrictEqual(await report([...lines, RSS], [issue(7, 'open', [RSS])]), [['comment 7', [CHANGED, '  - Pro $20', '  + Pro $25']]]);
});

test('after closing, stale records come back but old feed posts do not', async () => {
  assert.deepStrictEqual(await report([RSS, STALE], [issue(7, 'closed', [RSS, STALE])]), [['create', [STALE]]]);
});

test('other people\'s comments cannot hide findings', async () => {
  const open = issue(7, 'open', [], { comments: 1 });
  assert.deepStrictEqual(await report([RSS], [open], [{ user: { login: 'someone' }, body: RSS }]), [['comment 7', [RSS]]]);
});
