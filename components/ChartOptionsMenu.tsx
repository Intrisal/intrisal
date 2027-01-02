"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";

export type ChartOption = {
  id: string;
  label: string;
  /** What the option shows, or why it is unavailable. */
  detail: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
};

export function ChartOptionsMenu({ options, compact = false }: { options: ChartOption[]; /** Show only the icon and count. */ compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const active = options.filter(option => option.on && !option.disabled).length;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!options.length) return null;
  return (
    <div ref={rootRef} className="chart-options"
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <motion.button ref={toggleRef} layout layoutDependency={compact} style={{ borderRadius: 999 }}
        type="button" className="chart-options-toggle" aria-expanded={open} aria-controls={open ? menuId : undefined}
        aria-label={`Chart options, ${active} on`} data-active={active > 0 || undefined} onClick={() => setOpen(value => !value)}>
        {/* Motion can’t move SVG elements with layout, so each icon sits in a span. */}
        <motion.span layout="position" layoutDependency={compact} className="chart-options-icon" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M2 5h5.5M11.5 5H14M2 11h2.5M8.5 11H14" />
          <circle cx="9.5" cy="5" r="2" /><circle cx="6.5" cy="11" r="2" />
        </svg>
        </motion.span>
        <AnimatePresence initial={false} mode="popLayout">
          {!compact && <motion.span key="label" layout="position" layoutDependency={compact} className="chart-options-label"
            initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.14, duration: 0.18 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>Chart options</motion.span>}
        </AnimatePresence>
        <motion.span layout="position" layoutDependency={compact} className="chart-options-count" aria-hidden="true">{active}</motion.span>
        <motion.span layout="position" layoutDependency={compact} className="chart-options-icon" aria-hidden="true">
        <motion.svg initial={false} animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </motion.svg>
        </motion.span>
      </motion.button>
      <AnimatePresence>
      {open && <motion.div key="menu" id={menuId} className="signal-history-menu chart-options-menu" data-open role="group" aria-label="Chart options"
        initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }}
        transition={{ duration: 0.18, ease: "easeOut" }}>
        {options.map(({ id, label, detail, on, disabled, onToggle }) => (
          <button key={id} type="button" role="switch" className="chart-option" data-option={id}
            aria-checked={on && !disabled} disabled={disabled} onClick={onToggle}>
            <span className="chart-option-text">
              <strong>{label}</strong>
              <small>{detail}</small>
            </span>
            <span className="chart-option-track" aria-hidden="true">
              <motion.span className="chart-option-knob" initial={false} animate={{ x: on && !disabled ? 13 : 0 }} transition={{ duration: 0.2 }} />
            </span>
          </button>
        ))}
      </motion.div>}
      </AnimatePresence>
    </div>
  );
}
