"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { GoogleMark } from "@/components/landing/GoogleAuthButton";
import { HEAR_ABOUT_OPTIONS, REFERRAL_COOKIE, formatSignupErrors, validateSignupFields, type HearAbout } from "@/lib/authOptions";
import { TERMS_VERSION } from "@/lib/legal";
import { writeLocalOnboardingProgress } from "@/lib/onboardingProgress";

/** Create-account form on /signup. Auto signs in, then sends the user to pricing. */
export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hearAbout, setHearAbout] = useState<HearAbout | "">("");
  const [hearAboutOther, setHearAboutOther] = useState("");
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const errorSummary = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const fields = { name, email, password, hearAbout, hearAboutOther };
  const fieldErrors = validationAttempted ? validateSignupFields(fields) : {};
  const validationMessages = Object.values(fieldErrors);
  const visibleErrors = [...new Set([...validationMessages, ...errors])];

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
    const urlError = params.get("error")?.trim();
    if (urlError) setErrors([urlError]);
  }, []);

  function showErrorSummary() {
    window.requestAnimationFrame(() => {
      errorSummary.current?.scrollIntoView({ block: "nearest" });
      errorSummary.current?.focus({ preventScroll: true });
    });
  }

  async function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setErrors([]);
    setValidationAttempted(true);
    if (!agreedToTerms) {
      setErrors(["Please agree to the Terms of Service and Privacy Policy to continue."]);
      showErrorSummary();
      return;
    }
    if (Object.values(validateSignupFields(fields)).length) {
      showErrorSummary();
      return;
    }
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
          acceptedTermsVersion: TERMS_VERSION,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok && Array.isArray(body.errors) && body.errors.every((message: unknown) => typeof message === "string")) {
        setErrors(body.errors);
        showErrorSummary();
        setBusy(false);
        return;
      }
      if (!res.ok) throw new Error(body.error || res.statusText);
      if (typeof body.user?.id === "string") writeLocalOnboardingProgress(body.user.id, "appearance");
      router.replace("/pricing");
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Something went wrong"]);
      showErrorSummary();
      setBusy(false);
    }
  }

  return (
    <div className="landing-auth">
      <div className="landing-auth-card">
        {referralCode ? (
          <p className="landing-auth-referral" role="status">
            Referral code <strong>{referralCode}</strong> applied. After signup you can start a
            30-day free trial, no card required. The Intrisal user who shared this link may receive
            a subscription credit if you later become a paying subscriber.
          </p>
        ) : (
          <p className="landing-auth-trial-note">
            Sign up, then start your free trial on the pricing page. No credit card required.
          </p>
        )}
        {visibleErrors.length ? (
          <div className="landing-auth-error" id="signup-errors" role="alert" tabIndex={-1} ref={errorSummary}>
            {formatSignupErrors(visibleErrors)}
          </div>
        ) : null}
        <form className="landing-auth-fields" action="/api/auth/google" method="post">
          <input type="hidden" name="acceptedTermsVersion" value={agreedToTerms ? TERMS_VERSION : ""} />
          <label className="landing-auth-terms">
            <input
              type="checkbox"
              checked={agreedToTerms}
              onChange={(ev) => setAgreedToTerms(ev.target.checked)}
              required
              aria-required="true"
            />
            <span>
              I agree to the{" "}
              <Link prefetch={false} href="/terms" target="_blank" rel="noopener noreferrer">Terms of Service</Link>{" "}
              and acknowledge the{" "}
              <Link prefetch={false} href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.
              {" "}I confirm I am at least 18.<span className="landing-auth-required" aria-hidden="true">*</span>
            </span>
          </label>
          <button type="submit" className="landing-btn landing-google-btn" disabled={busy || !agreedToTerms}>
            <GoogleMark />
            Create account with Google
          </button>
        </form>
        <div className="landing-auth-divider" role="separator" aria-label="or sign up with email">
          <span>or sign up with email</span>
        </div>
        <form className="landing-auth-fields" onSubmit={onSubmit} noValidate>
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
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "signup-errors" : undefined}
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
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "signup-errors" : undefined}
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
              required
              minLength={8}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "signup-errors" : undefined}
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
              aria-invalid={Boolean(fieldErrors.hearAbout)}
              aria-describedby={fieldErrors.hearAbout ? "signup-errors" : undefined}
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
                Please tell us more<span className="landing-auth-required" aria-hidden="true">*</span>
              </span>
              <input
                name="hearAboutOther"
                type="text"
                placeholder="Where did you hear about Intrisal?"
                value={hearAboutOther}
                onChange={(ev) => setHearAboutOther(ev.target.value)}
                required
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.hearAboutOther)}
                aria-describedby={fieldErrors.hearAboutOther ? "signup-errors" : undefined}
              />
            </label>
          ) : null}

          <button
            type="submit"
            className="landing-btn landing-btn-primary landing-auth-submit"
            disabled={busy || !agreedToTerms}
          >
            {busy ? "Please wait…" : "Create account"}
          </button>
        </form>
      </div>

      <p className="landing-auth-footnote">
        Already have an account?{" "}
        <Link prefetch={false} href="/login" className="landing-auth-switch">
          Sign in
        </Link>
      </p>
    </div>
  );
}
