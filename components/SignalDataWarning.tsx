export function SignalDataWarning({
  focusable = true,
  label = "Signal data warning",
  message = "Some inputs were unavailable for this signal. See the Signal Guide for details.",
}: { focusable?: boolean; label?: string; message?: string }) {
  return (
    <span
      className="stock-signal-warning"
      tabIndex={focusable ? 0 : undefined}
      role="img"
      aria-label={label}
      data-tooltip={message}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11.1 4.5 2.8 19a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L12.9 4.5a1 1 0 0 0-1.8 0Z" />
        <path d="M12 9v4m0 3.5h.01" />
      </svg>
    </span>
  );
}
