"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export function MenuSelect({ label, value, options, placeholder, onChange }: {
  label: string;
  value: string;
  options: readonly { value: string; label: string; icon?: ReactNode }[];
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.findIndex(option => option.value === value);

  function show() {
    setActive(Math.max(selected, 0));
    setOpen(true);
  }

  function choose(index: number) {
    setOpen(false);
    if (index !== selected) onChange(options[index].value);
  }

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  // Bring a menu opened near the bottom of the dialog fully into view.
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    if (key === "Tab") return setOpen(false);
    if (key === "Escape") {
      if (!open) return;
      // Close only the menu, not the surrounding dialog.
      event.preventDefault();
      event.stopPropagation();
      return setOpen(false);
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(key)) return;
    event.preventDefault();
    if (!open) return show();
    if (key === "Enter" || key === " ") return choose(active);
    const last = options.length - 1;
    setActive(key === "Home" ? 0 : key === "End" ? last
      : Math.min(last, Math.max(0, active + (key === "ArrowDown" ? 1 : -1))));
  }

  return (
    <div className="menu-select" ref={root} data-open={open}>
      <span id={`${id}-label`}>{label}</span>
      <div className="menu-select-anchor">
        <button type="button" role="combobox" className="menu-select-trigger"
          aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open}
          aria-controls={`${id}-list`} aria-activedescendant={open ? `${id}-${active}` : undefined}
          onClick={() => open ? setOpen(false) : show()} onKeyDown={onKeyDown} onBlur={() => setOpen(false)}>
          <span data-placeholder={selected < 0}>{options[selected]?.icon}{selected < 0 ? placeholder : options[selected].label}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <ul ref={list} role="listbox" id={`${id}-list`} className="menu-select-list"
          aria-labelledby={`${id}-label`} onPointerDown={event => event.preventDefault()}
          onTransitionEnd={event => {
            // The scroll range is only final once the menu has finished growing.
            if (open && event.propertyName === "clip-path") list.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}>
          {options.map((option, index) => (
            <li key={option.value} id={`${id}-${index}`} role="option" aria-selected={index === selected}
              data-active={index === active} onPointerMove={() => setActive(index)} onClick={() => choose(index)}>
              <span>{option.icon}{option.label}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
