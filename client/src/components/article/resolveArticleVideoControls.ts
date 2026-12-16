/**
 * Decide whether an article/markdown <video> should show native controls.
 *
 * Option B: force controls when missing, except decorative autoplay+muted clips
 * (silent loops may omit the player bar). Explicit controls always win.
 */

type AttrValue = boolean | string | number | undefined | null;

export type ArticleVideoControlProps = {
  controls?: AttrValue;
  autoPlay?: AttrValue;
  /** hast / HTML lowercase form from rehype-raw */
  autoplay?: AttrValue;
  muted?: AttrValue;
};

/** HTML boolean-ish: present as true, "", or the string "true". */
function isTruthyAttr(value: AttrValue): boolean {
  return value === true || value === "" || value === "true";
}

export function resolveArticleVideoControls(props: ArticleVideoControlProps): boolean {
  if (isTruthyAttr(props.controls)) return true;

  const autoplay = isTruthyAttr(props.autoPlay) || isTruthyAttr(props.autoplay);
  const muted = isTruthyAttr(props.muted);
  if (autoplay && muted) return false;

  return true;
}
