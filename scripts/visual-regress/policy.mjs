// Baseline replacement policy (pure; node tests import it). A baseline
// changes only with a documented review: a link to where a person or the
// integration owner looked at the evidence sheets (a PR, an issue comment, a
// workflow run), a reason, and who proposed it.
export function checkProposal(p) {
  const bad = [];
  if (!p || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(pull|issues|actions\/runs)\/\d+/.test(String(p.review || ''))) bad.push('review must link a GitHub pull request, issue or workflow run where the evidence was reviewed');
  if (!p || String(p.reason || '').trim().length < 12) bad.push('reason must say what changed on purpose (12 characters or more)');
  if (!p || !String(p.by || '').trim()) bad.push('by (who proposes it) is required');
  return bad;
}
