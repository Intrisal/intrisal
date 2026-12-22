"use client";

import { useId, useState } from "react";

const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function SimulationDatePicker({ label, value, min, max, disabled, clearable, onChange }: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  clearable?: boolean;
  onChange: (date: string) => void;
}) {
  const id = useId();
  const [view, setView] = useState("");
  const lower = min || "1900-01-01";
  const upper = max || "9999-12-31";
  const start = value || max || min || "";
  const clamped = start < lower ? lower : start > upper ? upper : start;
  const month = (view || clamped || "2000-01-01").slice(0, 7);
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const monthAt = (offset: number) => new Date(Date.UTC(year, monthNumber - 1 + offset, 1)).toISOString().slice(0, 7);
  const minMonth = lower.slice(0, 7);
  const maxMonth = upper.slice(0, 7);
  const minYear = min ? Number(lower.slice(0, 4)) : Math.min(1900, year);
  const maxYear = max ? Number(upper.slice(0, 4)) : Math.max(2099, year);
  const yearOptions = Array.from({ length: Math.max(0, maxYear - minYear + 1) }, (_, index) => minYear + index);
  const monthOptions = Array.from({ length: 12 }, (_, index) => monthAt(index + 1 - monthNumber))
    .filter(option => option >= minMonth && option <= maxMonth);
  const leadingDays = first.getUTCDay();
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(Date.UTC(year, monthNumber - 1, index - leadingDays + 1));
    return { date: day.toISOString().slice(0, 10), day };
  });
  const formatted = value ? dateLabel.format(new Date(value + "T00:00:00Z")) : "Pick a date";

  return <>
    <button type="button" className="sim-date-trigger" popoverTarget={id}
      disabled={disabled || lower > upper} aria-label={`${label}, ${formatted}`}>
      <span key={value}>{formatted}</span>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="3" y="5" width="14" height="12" rx="2" />
        <path d="M3 9h14M7 3v4m6-4v4" strokeLinecap="round" />
      </svg>
    </button>
    <div id={id} className="sim-date-calendar" popover="auto" role="group" aria-label={label}
      onBeforeToggle={event => { if (event.newState === "open") setView(""); }}>
      <div className="sim-date-navigation">
        <button type="button" aria-label="Previous month" disabled={month <= minMonth} onClick={() => setView(monthAt(-1))}>‹</button>
        <select aria-label="Month" value={month} onChange={event => setView(event.target.value)}>
          {monthOptions.map(option => <option key={option} value={option}>{monthLabel.format(new Date(option + "-01T00:00:00Z"))}</option>)}
        </select>
        <select aria-label="Year" value={year} onChange={event => {
          const next = event.target.value + month.slice(4);
          setView(next < minMonth ? minMonth : next > maxMonth ? maxMonth : next);
        }}>
          {yearOptions.map(option => <option key={option} value={option}>{option}</option>)}
        </select>
        <button type="button" aria-label="Next month" disabled={month >= maxMonth} onClick={() => setView(monthAt(1))}>›</button>
      </div>
      <div className="sim-date-grid" key={month}>
        {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
        {days.map(({ date, day }) => <button type="button" key={date}
          aria-label={dateLabel.format(day)} aria-pressed={date === value}
          data-adjacent={!date.startsWith(month)} disabled={date < lower || date > upper}
          popoverTarget={id} popoverTargetAction="hide" onClick={() => onChange(date)}>
          {day.getUTCDate()}
        </button>)}
      </div>
      {(clearable || max) && <div className="sim-date-footer">
        {clearable && <button type="button" disabled={!value} popoverTarget={id} popoverTargetAction="hide"
          onClick={() => onChange("")}>Clear</button>}
        {max && <button type="button" onClick={() => setView(maxMonth)}>Latest month</button>}
      </div>}
    </div>
  </>;
}
