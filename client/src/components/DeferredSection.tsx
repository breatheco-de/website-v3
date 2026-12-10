import { useState, useEffect, useRef } from "react";

interface DeferredSectionProps {
  children: React.ReactNode;
  rootMargin?: string;
  minHeight?: string;
}

/**
 * Defers rendering `children` until near the viewport — but ONLY on client-side
 * navigation. During SSR hydration we must render `children` on the first client
 * render so it matches the server HTML exactly: the server has no
 * IntersectionObserver, so it always renders the real content. Starting the client
 * with a placeholder would produce a hydration mismatch (React would discard the
 * server DOM and the content would flash/rebuild).
 *
 * Shared by SectionRenderer for below-fold sections and by page footers. It also
 * wakes on the `scrollToSection` event so hash navigation (`#section-id`) to — or
 * past — a still-collapsed element lands on the right scroll position.
 */
export default function DeferredSection({
  children,
  rootMargin = "200px",
  minHeight = "100px",
}: DeferredSectionProps) {
  const [isVisible, setIsVisible] = useState(true);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // On client-side navigation (no SSR HTML to match), collapse to a sentinel so
  // the content lazy-reveals on scroll. During SSR hydration, bail: keep children
  // rendered so the first client render matches the server.
  useEffect(() => {
    if (document.documentElement.hasAttribute("data-ssr-hydrating")) return;
    if (typeof IntersectionObserver === "undefined") return;
    setIsVisible(false);
  }, []);

  useEffect(() => {
    if (isVisible) return;
    if (typeof IntersectionObserver === "undefined") return;
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible, rootMargin]);

  // Wake when a hash navigation targets this element, or any element below it
  // ("on the way down"), so a collapsed sentinel does not throw off the scroll.
  useEffect(() => {
    if (isVisible) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const handleScrollTo = (e: Event) => {
      const targetId = (e as CustomEvent<{ targetId: string }>).detail?.targetId;
      if (!targetId) return;
      const target = document.getElementById(targetId);
      if (!target) return;
      const isSelf = target === sentinel || target.contains(sentinel);
      const position = sentinel.compareDocumentPosition(target);
      const isOnTheWay = !!(position & Node.DOCUMENT_POSITION_FOLLOWING);
      if (isSelf || isOnTheWay) {
        setIsVisible(true);
      }
    };

    window.addEventListener("scrollToSection", handleScrollTo);
    return () => window.removeEventListener("scrollToSection", handleScrollTo);
  }, [isVisible]);

  if (!isVisible) {
    return <div ref={sentinelRef} style={{ minHeight }} />;
  }

  return <>{children}</>;
}
