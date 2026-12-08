/**
 * The commit this build should report.
 *
 * `GITHUB_SHA` is the commit that triggered the workflow. On a manual
 * rollback the workflow checks out an older ancestor, and `GITHUB_SHA` stays
 * the branch tip. `CONPAWS_RELEASE_SHA` is set from `git rev-parse HEAD`
 * after that checkout, so `/api/health` names the commit that was built.
 */
export function releaseSha(env: {
  CONPAWS_RELEASE_SHA?: string;
  GITHUB_SHA?: string;
}): string {
  const stamped = env.CONPAWS_RELEASE_SHA?.trim();
  if (stamped) return stamped;
  const github = env.GITHUB_SHA?.trim();
  if (github) return github;
  return "local";
}
