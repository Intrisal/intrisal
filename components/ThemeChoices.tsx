import styles from "./OnboardingModal.module.css";

type Theme = "light" | "dark";

export function ThemeChoices({ theme, onThemeChange }: {
  theme?: Theme;
  onThemeChange: (theme: Theme) => void;
}) {
  return (
    <div className={styles.themes} role="group" aria-label="Appearance">
      {(["light", "dark"] as const).map((mode) => (
        <button key={mode} type="button" data-mode={mode} aria-pressed={theme === mode}
          onClick={() => onThemeChange(mode)}>
          <svg className="chart-preview" data-preview-theme={mode} viewBox="0 0 200 100" aria-hidden="true">
            <rect x="12" y="12" width="45" height="6" rx="3" fill="currentColor" />
            <circle cx="184" cy="15" r="5" fill="var(--stock-green)" />
            <g stroke="currentColor" opacity=".12">
              <path d="M12 37H188M12 56H188M12 75H188" />
            </g>
            <path d="M12 65 29 76 42 69 55 80 72 65" stroke="var(--stock-red)" strokeWidth="3" strokeLinejoin="round" fill="none" />
            <path d="M72 65 88 44 106 60 121 49 134 54 156 32 169 41 188 24"
              stroke="var(--stock-green)" strokeWidth="3" strokeLinejoin="round" fill="none" />
          </svg>
          <strong>{mode === "light" ? "Light" : "Dark"}</strong>
        </button>
      ))}
    </div>
  );
}
