"use client";

import { useEffect, useId, useRef } from "react";
import { usePathname } from "next/navigation";

export function SiteTooltip() {
  const id = useId();
  const pathname = usePathname();
  const tooltip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const popup = tooltip.current;
    if (!popup || typeof popup.showPopover !== "function") return;
    let anchor: Element | null = null;
    let timer = 0;
    const attributes = new MutationObserver(() => hide());

    function hide() {
      window.clearTimeout(timer);
      attributes.disconnect();
      if (anchor) {
        const descriptions = (anchor.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(value => value && value !== id);
        if (descriptions.length) anchor.setAttribute("aria-describedby", descriptions.join(" "));
        else anchor.removeAttribute("aria-describedby");
      }
      anchor = null;
      if (popup?.matches(":popover-open")) popup.hidePopover();
    }

    function show(target: Element, delay: number) {
      if (anchor === target) return;
      hide();
      anchor = target;
      timer = window.setTimeout(() => {
        const message = target.getAttribute("data-tooltip");
        if (!popup || !target.isConnected || !message) { hide(); return; }

        popup.textContent = message;
        popup.dataset.theme = target.closest("[data-theme]")?.getAttribute("data-theme") ?? "dark";
        popup.showPopover();
        const bounds = target.getBoundingClientRect();
        const { offsetWidth: width, offsetHeight: height } = popup;
        const viewportWidth = document.documentElement.clientWidth;
        const viewportHeight = document.documentElement.clientHeight;
        const top = bounds.bottom + 8 + height <= viewportHeight ? bounds.bottom + 8 : Math.max(8, bounds.top - height - 8);
        const left = Math.max(8, Math.min(bounds.left + (bounds.width - width) / 2, viewportWidth - width - 8));
        popup.style.top = top + "px";
        popup.style.left = left + "px";
        const descriptions = (target.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
        target.setAttribute("aria-describedby", [...new Set([...descriptions, id])].join(" "));
        attributes.observe(target, { attributes: true, attributeFilter: ["data-tooltip"] });
      }, delay);
    }

    function targetOf(event: Event) {
      return event.target instanceof Element ? event.target.closest("[data-tooltip]") : null;
    }

    function onPointerOver(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const target = targetOf(event);
      if (target?.getAttribute("data-tooltip")) show(target, 250);
      else hide();
    }

    function onPointerOut(event: PointerEvent) {
      if (event.target instanceof Node && anchor?.contains(event.target)
        && !(event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) hide();
    }

    function onFocusIn(event: FocusEvent) {
      const target = targetOf(event);
      if (target?.getAttribute("data-tooltip") && target.matches(":focus-visible")) show(target, 0);
      else hide();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") hide();
    }

    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    document.addEventListener("pointerover", onPointerOver, options);
    document.addEventListener("pointerout", onPointerOut, options);
    document.addEventListener("pointerdown", hide, options);
    document.addEventListener("focusin", onFocusIn, options);
    document.addEventListener("focusout", hide, options);
    document.addEventListener("keydown", onKeyDown, options);
    window.addEventListener("scroll", hide, options);
    window.addEventListener("resize", hide, options);
    window.addEventListener("blur", hide, options);
    return () => { listeners.abort(); hide(); };
  }, [id, pathname]);

  return <div ref={tooltip} id={id} popover="manual" role="tooltip" className="site-tooltip" />;
}
