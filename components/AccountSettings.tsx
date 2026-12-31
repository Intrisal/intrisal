import { GoogleMark } from "./landing/GoogleAuthButton";
import { useState, type FormEvent } from "react";
import { topics, type ProfileSettings } from "@/lib/settings";

export type SettingsProps = {
  account: ProfileSettings | null;
  onAccount: (value: ProfileSettings) => void;
  display: { chart: string; size: string; reduced: boolean; range: string };
  systemTheme: boolean;
  onDisplay: (value: SettingsProps["display"]) => void;
  experience?: "beginner" | "experienced";
  onExperience: (value: "beginner" | "experienced") => void;
  onRestart: (value: "setup" | "quick" | "full") => void;
};

export async function saveAccount(data: object) {
  const response = await fetch("/api/account", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not save settings.");
  return result;
}

export function NotificationOptions({ account, onAccount }: Pick<SettingsProps, "account" | "onAccount">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!account) return <p>Notification preferences are unavailable.</p>;
  return (
    <div className="channel-options">
      <div><strong>For your watchlist</strong><span>Email</span><span>In-app</span></div>
      {(Object.keys(topics) as (keyof typeof topics)[]).map(topic => (
        <div key={topic}>
          <span>{topics[topic]}</span>
          {(["email", "app"] as const).map(channel => (
            <input key={channel} type="checkbox" role="switch" disabled={busy}
              aria-label={topics[topic] + (channel === "app" ? " in-app" : " email")}
              checked={account.channels[topic][channel]} onChange={async event => {
                const channels = { ...account.channels, [topic]: { ...account.channels[topic], [channel]: event.target.checked } };
                setBusy(true);
                setError("");
                try {
                  await saveAccount({ action: "channels", channels });
                  onAccount({ ...account, channels });
                } catch {
                  setError("Could not update notifications. Try again.");
                } finally {
                  setBusy(false);
                }
              }} />
          ))}
        </div>
      ))}
      <p>Earnings reminders use estimated reporting dates. Dividend alerts use upcoming payments found in issuer and SEC reports.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

async function thumbnail(file: File) {
  if (file.size > 5000000 || !["image/jpeg", "image/webp", "image/png"].includes(file.type)) throw new Error("Choose a JPG, PNG or WebP under 5 MB.");
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  const size = Math.min(image.width, image.height);
  canvas.getContext("2d")!.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 160, 160);
  image.close();
  return canvas.toDataURL("image/jpeg", .85);
}

export function AccountSettings({ account, onAccount, security }: {
  account: ProfileSettings; onAccount: SettingsProps["onAccount"]; security: boolean;
}) {
  const [name, setName] = useState(account.name);
  const [avatar, setAvatar] = useState(account.avatar);
  const [action, setAction] = useState("");
  const [challenge, setChallenge] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const google = account.provider === "google";

  function select(next: string) {
    setAction(next);
    setMessage("");
    setChallenge("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setMessage("");
    try {
      const result = await saveAccount(action
        ? { action, ...fields, enabled: !account.twoFactor }
        : { action: "profile", name, avatar });
      if (result.signOut) {
        location.assign(action === "delete" ? "/" : "/login");
        return;
      }
      if (result.challenge) {
        setChallenge(result.challenge);
        setMessage(result.challenge === "current" ? "Check your current email for a code." : "Check your new email for a second code.");
      } else {
        onAccount({ ...account, avatar, name: name.trim() });
        setMessage("Profile saved.");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<string, string> = {
    email: "Change email", password: "Change password", delete: "Delete account",
    twoFactor: account.twoFactor ? "Disable email verification" : "Enable email verification",
    logout: "Sign out of all devices",
  };
  return (
    <form className="settings-form" key={action} onSubmit={submit}>
      <h3>{titles[action] || (security ? "Security" : "Account")}</h3>
      {action ? (
        <>
          {action === "delete" && <p>This permanently deletes your Intrisal account, watchlists and holdings. This cannot be undone.</p>}
          {action === "logout" ? <p>This also signs you out on this device.</p> : (
            <>
              <p>Verify this change by email. You’ll sign in again afterward.</p>
              {!google && <label>Current password<input required type="password" name="password" autoComplete="current-password" readOnly={!!challenge} /></label>}
              {action === "email" && <label>New email<input required type="email" name="next" readOnly={!!challenge} /></label>}
              {action === "password" && <label>New password<input required type="password" minLength={8} name="next" autoComplete="new-password" readOnly={!!challenge} /></label>}
              {challenge && <label>Email code<input name="code" autoComplete="one-time-code" required inputMode="numeric" maxLength={6} readOnly={challenge === "new"} /></label>}
              {challenge === "new" && <label>New email code<input name="newCode" required inputMode="numeric" maxLength={6} /></label>}
            </>
          )}
          <button className="account-primary" disabled={busy}>{busy ? "Working…" : challenge || action === "logout" ? titles[action] : "Send verification code"}</button>
          <button type="button" disabled={busy} onClick={() => select("")}>Back</button>
        </>
      ) : security ? (
        <>
          <strong>Two-factor authentication</strong>
          {google ? (
            <a className="profile-google" href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer">
              <GoogleMark /> Manage Google security
            </a>
          ) : (
            <>
              <p>Email a six-digit code after password sign-in. Currently {account.twoFactor ? "on" : "off"}.</p>
              <button type="button" onClick={() => select("twoFactor")}>{titles.twoFactor}</button>
            </>
          )}
          <strong>Active sessions</strong>
          {!account.sessions.some(session => session.current) && <p>This device · Current session</p>}
          {account.sessions.map((session, index) => <p key={index}>{session.device} · {new Date(session.started).toLocaleString()}{session.current && " · This device"}</p>)}
          <button type="button" onClick={() => select("logout")}>{titles.logout}</button>
        </>
      ) : (
        <>
          <div className="profile-editor">
          <div className="account-photo">
            {avatar ? <img src={avatar} alt="Profile" /> : <strong>{name.slice(0, 1)}</strong>}
            <label>Change photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async event => {
              const file = event.target.files?.[0];
              if (!file) return;
              setBusy(true);
              try { setAvatar(await thumbnail(file)); setMessage(""); }
              catch { setMessage("Choose a JPG, PNG or WebP under 5 MB."); }
              finally { setBusy(false); }
            }} /></label>
            {avatar && <button type="button" onClick={() => setAvatar(null)}>Remove</button>}
          </div>
          <label>Display name<input required value={name} maxLength={70} onChange={event => setName(event.target.value)} /></label>
          <button className="account-primary" disabled={busy || (name === account.name && avatar === account.avatar)}>Save profile</button>
          </div>
          <div className="settings-identity">
            <div>
              <strong>{account.email}</strong>
              <p>Joined {new Date(account.created.length === 10 ? account.created + "T00:00:00" : account.created).toLocaleDateString(undefined, { dateStyle: "long" })}</p>
            </div>
            {google && <a className="profile-google" href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer">
              <GoogleMark /> Manage Google account
            </a>}
          </div>
          {!google && (
            <div className="account-buttons">
              <button type="button" onClick={() => select("email")}>Change email</button>
              <button type="button" onClick={() => select("password")}>Change password</button>
            </div>
          )}
          <button className="account-cancel-link" type="button" onClick={() => select("delete")}>Delete account</button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </form>
  );
}

