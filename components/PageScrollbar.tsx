"use client";

import { useEffect, useRef } from "react";

export function PageScrollbar({ nested = false, inset = 4 }: { nested?: boolean; inset?: number }) {
  const thumb = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = thumb.current!;
    const root = nested ? bar.previousElementSibling as HTMLElement : document.documentElement;
    const scroller = nested ? root : window;
    let range = 0;
    let travel = 0;
    let grabOffset = 0;

    function position() {
      if (range <= 0) return;
      const fraction = Math.max(0, Math.min(1, root.scrollTop / range));
      bar.style.transform = `translateY(${inset + fraction * travel}px)`;
    }

    function measure() {
      const viewport = root.clientHeight;
      const track = viewport - 2 * inset;
      range = root.scrollHeight - viewport;
      bar.hidden = range <= 1 || track <= 36;
      if (bar.hidden) return;
      const height = Math.max(36, track * viewport / root.scrollHeight);
      travel = track - height;
      bar.style.height = `${height}px`;
      position();
    }

    function grab(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary) return;
      grabOffset = event.clientY - bar.getBoundingClientRect().top;
      bar.setPointerCapture(event.pointerId);
    }

    function drag(event: PointerEvent) {
      if (!bar.hasPointerCapture(event.pointerId) || travel <= 0) return;
      const top = nested ? root.getBoundingClientRect().top : 0;
      const fraction = (event.clientY - top - inset - grabOffset) / travel;
      scroller.scrollTo({ top: fraction * range, behavior: "instant" });
    }

    const observer = new ResizeObserver(measure);
    const content = nested ? root : document.body;
    // The body is viewport-height. Its page containers resize as content loads.
    function observePage() {
      observer.disconnect();
      observer.observe(root);
      for (const child of Array.from(content.children)) {
        if (child !== bar && child instanceof HTMLElement && !child.matches("script, style, link")) {
          observer.observe(child);
        }
      }
      measure();
    }
    const pages = new MutationObserver(observePage);
    pages.observe(content, { childList: true });
    observePage();
    scroller.addEventListener("scroll", position);
    bar.addEventListener("pointerdown", grab);
    bar.addEventListener("pointermove", drag);
    return () => {
      pages.disconnect();
      observer.disconnect();
      scroller.removeEventListener("scroll", position);
      bar.removeEventListener("pointerdown", grab);
      bar.removeEventListener("pointermove", drag);
    };
  }, [nested, inset]);

  return <div className={nested ? "page-scrollbar nested" : "page-scrollbar"} ref={thumb} aria-hidden="true" />;
}
