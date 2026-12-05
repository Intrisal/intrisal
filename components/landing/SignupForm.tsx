"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { GoogleAuthButton } from "@/components/landing/GoogleAuthButton";
import { HEAR_ABOUT_OPTIONS, type HearAbout } from "@/lib/authOptions";
import { REFERRAL_COOKIE } from "@/lib/billing";

/** Create-account form on /signup. After success, user must sign in on /login. */
export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hearAbout, setHearAbout] = useState<HearAbout | "">("");
  const [hearAboutOther, setHearAboutOther] = useState("");
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("ref")?.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
    if (fromUrl && fromUrl.length >= 6) {
      setReferralCode(fromUrl);
      document.cookie = `${REFERRAL_COOKIE}=${encodeURIComponent(fromUrl)}; Path=/; Max-Age=2592000; SameSite=Lax`;
    } else {
      const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${REFERRAL_COOKIE}=([^;]+)`));
      if (match?.[1]) setReferralCode(decodeURIComponent(match[1]));
    }
  }, []);

  async function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          hearAbout,
          hearAboutOther: hearAbout === "other" ? hearAboutOther : null,
          referralCode,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || res.statusText);
      router.replace("/login?created=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <div className="landing-auth">
      <form className="landing-auth-card" onSubmit={onSubmit} noValidate>
        {referralCode ? (
          <p className="landing-auth-referral" role="status">
            Referral code <strong>{referralCode}</strong> applied. Your account will start with a 30-day free trial, no card required.
          </p>
        ) : (
          <p className="landing-auth-trial-note">
            Starts with a 7-day free trial. No credit card required.
          </p>
        )}
        <label className="landing-auth-row">
          <span>
            Name<span className="landing-auth-required" aria-hidden="true">*</span>
          </span>
          <input
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Your name"
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            required
            aria-required="true"
          />
        </label>

        <label className="landing-auth-row">
          <span>
            Email<span className="landing-auth-required" aria-hidden="true">*</span>
          </span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@company.com"
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
            required
            aria-required="true"
          />
        </label>

        <label className="landing-auth-row">
          <span>
            Password<span className="landing-auth-required" aria-hidden="true">*</span>
          </span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(ev) => setPassword(ev.target.value)}
            minLength={8}
            required
            aria-required="true"
          />
        </label>

        <label className="landing-auth-row">
          <span>
            How did you hear about us?<span className="landing-auth-required" aria-hidden="true">*</span>
          </span>
          <select
            name="hearAbout"
            value={hearAbout}
            onChange={(ev) => setHearAbout(ev.target.value as HearAbout | "")}
            required
            aria-required="true"
          >
            <option value="" disabled>
              Select one
            </option>
            {HEAR_ABOUT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {hearAbout === "other" ? (
          <label className="landing-auth-row">
            <span>
              Please specify<span className="landing-auth-required" aria-hidden="true">*</span>
            </span>
            <input
              name="hearAboutOther"
              type="text"
              placeholder="Where did you hear about Intrisal?"
              value={hearAboutOther}
              onChange={(ev) => setHearAboutOther(ev.target.value)}
              required
              aria-required="true"
            />
          </label>
        ) : null}

        {error ? (
          <p className="landing-auth-error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" className="landing-btn landing-btn-primary landing-auth-submit" disabled={busy}>
          {busy ? "Please wait…" : "Create account"}
        </button>

        <div className="landing-auth-divider" role="separator" aria-label="or">
          <span>or</span>
        </div>

        <GoogleAuthButton label="Create account with Google" intent="signup" />
      </form>

      <p className="landing-auth-footnote">
        Already have an account?{" "}
        <Link href="/login" className="landing-auth-switch">
          Sign in
        </Link>
      </p>
      <p className="landing-auth-legal">
        By continuing, you agree to our{" "}
        <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </div>
  );
}
