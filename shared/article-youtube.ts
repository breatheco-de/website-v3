/**
 * Article / blog markdown YouTube embeds (```youtube fences).
 * Shared by server enhance and the article markdown renderer.
 */

/** YouTube video ids are 11 chars; require a digit or uppercase to avoid
 * English false positives like `not-a-video` when the fence body is a bare id. */
const YOUTUBE_BARE_ID_RE = /^[\w-]{11}$/;

const YOUTUBE_URL_PATTERNS = [
  /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([^&\n?#]+)/,
  /youtube\.com\/v\/([^&\n?#]+)/,
];

function isPlausibleYouTubeId(id: string): boolean {
  return YOUTUBE_BARE_ID_RE.test(id) && /[0-9A-Z]/.test(id);
}

/** Extract an 11-char YouTube id from a URL or bare id. */
export function extractYouTubeId(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (isPlausibleYouTubeId(trimmed)) return trimmed;
  for (const pattern of YOUTUBE_URL_PATTERNS) {
    const match = pattern.exec(trimmed);
    if (match?.[1] && isPlausibleYouTubeId(match[1])) return match[1];
  }
  return null;
}

/** First non-empty line of a ```youtube fence body → video id. */
export function parseYoutubeFenceBody(body: string | null | undefined): string | null {
  if (!body) return null;
  const line = body
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  return line ? extractYouTubeId(line) : null;
}

/** Default click-to-play poster (hqdefault). */
export function youtubeHqdefaultUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Optional `poster=https://…` on the fence info string (```youtube poster=…).
 * Only https URLs are accepted; anything else is ignored.
 */
export function posterFromYoutubeMeta(meta: string | null | undefined): string | undefined {
  if (!meta) return undefined;
  const match = /\bposter=(https:\/\/\S+)/.exec(meta);
  if (!match?.[1]) return undefined;
  return normalizeArticleYoutubePoster(match[1]);
}

/** Keep only https poster URLs (strip trailing punctuation from fence paste). */
export function normalizeArticleYoutubePoster(
  raw: string | null | undefined,
): string | undefined {
  if (!raw) return undefined;
  let t = raw.trim();
  // Common paste: trailing `)` or `"` from markdown
  t = t.replace(/[)"']+$/, "");
  if (!t.startsWith("https://")) return undefined;
  try {
    const u = new URL(t);
    if (u.protocol !== "https:") return undefined;
    return u.href;
  } catch {
    return undefined;
  }
}

/** Poster to show before click: custom https poster, else hqdefault. */
export function resolveArticleYoutubePoster(
  videoId: string,
  customPoster?: string | null,
): string {
  return normalizeArticleYoutubePoster(customPoster) ?? youtubeHqdefaultUrl(videoId);
}

/** youtube-nocookie embed used after the visitor clicks play. */
export function buildArticleYoutubeEmbedUrl(videoId: string): string {
  const params = new URLSearchParams({
    rel: "0",
    autoplay: "1",
    playsinline: "1",
  });
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function isYouTubeUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return extractYouTubeId(url) != null || /youtube\.com|youtu\.be/i.test(url);
}
