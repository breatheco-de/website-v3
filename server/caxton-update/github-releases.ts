/**
 * Fetch latest Caxton prebuilt release from GitHub Releases (public by default).
 */

import { child } from "../logger";

const log = child({ module: "caxton-update/github" });

export type CaxtonReleaseInfo = {
  version: string;
  tag: string;
  tarballUrl: string;
  checksumUrl: string | null;
  htmlUrl: string;
  publishedAt: string | null;
};

export function getUpdateRepo(): string {
  return (process.env.CAXTON_UPDATE_REPO || "breatheco-de/website-v3").trim();
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "caxton-update",
  };
  const token = process.env.CAXTON_UPDATE_TOKEN?.trim() || process.env.GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function parseVersionFromTag(tag: string): string | null {
  const m = tag.trim().match(/^caxton-v?(.+)$/i) || tag.trim().match(/^v?(\d+\.\d+\.\d+.*)$/);
  return m ? m[1]! : null;
}

function pickAsset(
  assets: Array<{ name: string; browser_download_url: string }>,
  version: string,
): { tarballUrl: string; checksumUrl: string | null } | null {
  const tarball =
    assets.find((a) => a.name === `caxton-release-${version}.tgz`) ||
    assets.find((a) => a.name.endsWith(".tgz") && a.name.includes("caxton-release"));
  if (!tarball) return null;
  const checksum =
    assets.find((a) => a.name === `${tarball.name}.sha256`) ||
    assets.find((a) => a.name.endsWith(".sha256") && a.name.includes(version)) ||
    null;
  return { tarballUrl: tarball.browser_download_url, checksumUrl: checksum?.browser_download_url ?? null };
}

/** List recent releases and return the newest caxton-v* with a prebuilt tarball. */
export async function fetchLatestCaxtonRelease(
  repo: string = getUpdateRepo(),
): Promise<{ ok: true; release: CaxtonReleaseInfo } | { ok: false; error: string }> {
  const url = `https://api.github.com/repos/${repo}/releases?per_page=15`;
  try {
    const res = await fetch(url, { headers: authHeaders() });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      log.warn({ status: res.status, text: text.slice(0, 200) }, "GitHub releases list failed");
      return { ok: false, error: `Could not check for updates (GitHub HTTP ${res.status}).` };
    }
    const body = (await res.json()) as Array<{
      tag_name: string;
      html_url: string;
      published_at: string | null;
      draft?: boolean;
      prerelease?: boolean;
      assets: Array<{ name: string; browser_download_url: string }>;
    }>;
    for (const rel of body) {
      if (rel.draft) continue;
      const version = parseVersionFromTag(rel.tag_name);
      if (!version) continue;
      const asset = pickAsset(rel.assets || [], version);
      if (!asset) continue;
      return {
        ok: true,
        release: {
          version,
          tag: rel.tag_name,
          tarballUrl: asset.tarballUrl,
          checksumUrl: asset.checksumUrl,
          htmlUrl: rel.html_url,
          publishedAt: rel.published_at,
        },
      };
    }
    return { ok: false, error: "No Caxton prebuilt release found on GitHub yet." };
  } catch (err) {
    log.warn({ err }, "GitHub releases fetch error");
    return { ok: false, error: "Couldn’t check for updates (network error)." };
  }
}

export async function downloadToFile(url: string, dest: string): Promise<void> {
  const res = await fetch(url, { headers: authHeaders(), redirect: "follow" });
  if (!res.ok) throw new Error(`Download failed HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const fs = await import("fs");
  fs.writeFileSync(dest, buf);
}

export async function readRemoteText(url: string): Promise<string> {
  const res = await fetch(url, { headers: authHeaders(), redirect: "follow" });
  if (!res.ok) throw new Error(`Checksum download failed HTTP ${res.status}`);
  return await res.text();
}
