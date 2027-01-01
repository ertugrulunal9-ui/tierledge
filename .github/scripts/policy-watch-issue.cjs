// Reports new policy-watch findings on one open issue instead of opening an issue per run.
const fs = require('fs');

const BOT = 'github-actions[bot]';
const TITLE = '[Policy Watch]';

// The age grows every day, so it can't be part of a finding's identity.
const keyOf = (line) => line.trim().replace(/, age=\d+d\)$/, ')');

module.exports = async ({ github, context, core }, reportPath = 'watch-report.txt') => {
  const { repo, serverUrl, runId } = context;
  const report = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, 'utf8') : '';
  const findings = [];
  for (const line of report.split('\n')) {
    if (/^\s*(CHANGED|STALE|RSS) \[/.test(line)) findings.push(line.trim());
    // The removed and added price lines belong to the page change above them.
    else if (/^ {2}[-+] /.test(line) && findings.at(-1)?.startsWith('CHANGED')) findings[findings.length - 1] += `\n${line}`;
  }

  // Only the bot's own text counts: in a public repo anyone can open an issue or comment.
  const issues = (await github.paginate(github.rest.issues.listForRepo, { ...repo, state: 'all', creator: BOT, per_page: 100 }))
    .filter((i) => !i.pull_request && i.title.startsWith(TITLE));
  const inAny = new Set();
  const inOpen = new Set();
  for (const issue of issues) {
    const comments = issue.comments
      ? await github.paginate(github.rest.issues.listComments, { ...repo, issue_number: issue.number, per_page: 100 })
      : [];
    for (const { body } of [issue, ...comments.filter((c) => c.user?.login === BOT)]) {
      for (const line of (body ?? '').split('\n')) {
        inAny.add(keyOf(line));
        if (issue.state === 'open') inOpen.add(keyOf(line));
      }
    }
  }

  // CHANGED is reported once per change, so it is always new. Feeds keep old posts, so an RSS
  // match stays reported after its issue is closed. A stale record comes back until re-verified.
  const fresh = findings.filter((line) => {
    if (line.startsWith('CHANGED')) return true;
    return !(line.startsWith('RSS') ? inAny : inOpen).has(keyOf(line));
  });
  if (fresh.length === 0) {
    core.info(`No new findings (${findings.length} already reported).`);
    return;
  }

  const body = [
    '```', fresh.join('\n').slice(0, 60000), '```', '',
    'Check the page of the vendor before updating `data/*.json`. '
      + `[Full report](${serverUrl}/${repo.owner}/${repo.repo}/actions/runs/${runId})`,
  ].join('\n');
  const open = issues.find((i) => i.state === 'open');
  if (open) {
    await github.rest.issues.createComment({ ...repo, issue_number: open.number, body });
  } else {
    const today = new Date().toISOString().slice(0, 10);
    await github.rest.issues.create({ ...repo, title: `${TITLE} Pricing/credit review needed (${today})`, body });
  }
  core.info(`Reported ${fresh.length} new findings ${open ? `on #${open.number}` : 'in a new issue'}.`);
};
