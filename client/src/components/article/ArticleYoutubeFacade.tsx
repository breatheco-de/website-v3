import { memo, useState } from "react";
import { Play } from "lucide-react";
import type { Element as HastElement } from "hast";
import {
  buildArticleYoutubeEmbedUrl,
  normalizeArticleYoutubePoster,
  resolveArticleYoutubePoster,
} from "@shared/article-youtube";
import { cn } from "@/lib/utils";

export function isYoutubeCodeNode(node: HastElement | undefined): boolean {
  if (!node || node.tagName !== "code") return false;
  const cls = node.properties?.className;
  const classes = Array.isArray(cls) ? cls.map(String) : typeof cls === "string" ? [cls] : [];
  return classes.includes("language-youtube");
}

export function youtubeFenceMeta(node: HastElement | undefined): string {
  const fromProps = node?.properties?.dataMeta;
  if (typeof fromProps === "string") return fromProps;
  return String((node?.data as { meta?: string } | undefined)?.meta ?? "");
}

export interface ArticleYoutubeFacadeProps {
  videoId: string;
  /** Optional https poster override from fence meta or data-poster. */
  poster?: string | null;
  className?: string;
}

/**
 * Click-to-play YouTube for article markdown. Initial paint is a lazy image
 * (or dark placeholder if the thumb fails); the iframe mounts only on click.
 */
export const ArticleYoutubeFacade = memo(function ArticleYoutubeFacade({
  videoId,
  poster,
  className,
}: ArticleYoutubeFacadeProps) {
  const [playing, setPlaying] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const thumbSrc = resolveArticleYoutubePoster(
    videoId,
    normalizeArticleYoutubePoster(poster),
  );

  if (playing) {
    return (
      <div
        className={cn(
          "relative my-6 w-full overflow-hidden rounded-lg bg-black aspect-video",
          className,
        )}
        data-testid="article-youtube-playing"
      >
        <iframe
          src={buildArticleYoutubeEmbedUrl(videoId)}
          title="YouTube video"
          className="absolute inset-0 h-full w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          data-testid="article-youtube-iframe"
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      className={cn(
        "group relative my-6 block w-full overflow-hidden rounded-lg border-0 bg-muted p-0 aspect-video cursor-pointer text-left",
        className,
      )}
      onClick={() => setPlaying(true)}
      aria-label="Play YouTube video"
      data-testid="article-youtube-facade"
    >
      {!thumbFailed ? (
        <img
          src={thumbSrc}
          alt=""
          loading="lazy"
          width={1280}
          height={720}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setThumbFailed(true)}
          data-testid="article-youtube-poster"
        />
      ) : (
        <div
          className="absolute inset-0 bg-neutral-900"
          data-testid="article-youtube-poster-fallback"
          aria-hidden
        />
      )}
      <span className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors group-hover:bg-black/40">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform group-hover:scale-110 md:h-16 md:w-16">
          <Play className="h-7 w-7 fill-current md:h-8 md:w-8 ml-0.5" aria-hidden />
        </span>
      </span>
    </button>
  );
});
