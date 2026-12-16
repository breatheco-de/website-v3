/**
 * Shared auth for loopback-only internal deploy hooks (content flush / resume-writes,
 * HTML cache adopt, requeue-dirties). These endpoints are called over 127.0.0.1 by
 * scripts/deploy.sh and by the prerender during a release.
 *
 * Historically they authenticated with SESSION_SECRET — the secret that signs user
 * sessions. That forced the deploy script (running as the `website-deployer` account on
 * the box) to read SESSION_SECRET in plaintext, which makes a deployer compromise as bad
 * as leaking session-forging power.
 *
 * To avoid that, these hooks now prefer a dedicated, low-impact DEPLOY_FLUSH_TOKEN whose
 * only power is to pause/flush content on localhost. SESSION_SECRET stays accepted as a
 * fallback so droplets that have not provisioned DEPLOY_FLUSH_TOKEN (e.g. Marketplace
 * partners) keep working unchanged.
 */

/** Token the deploy script / prerender should present on internal hooks. */
export function deployHookToken(): string {
  return process.env.DEPLOY_FLUSH_TOKEN || process.env.SESSION_SECRET || "";
}

/** Accept the dedicated deploy token when configured, else SESSION_SECRET (back-compat). */
export function acceptsDeployHookToken(token: string): boolean {
  if (!token) return false;
  const dedicated = process.env.DEPLOY_FLUSH_TOKEN || "";
  if (dedicated && token === dedicated) return true;
  const secret = process.env.SESSION_SECRET || "";
  return !!secret && token === secret;
}
