import type { Metadata } from "next";
import { LegalPageShell } from "@/components/landing/LegalPageShell";
import { LEGAL_CONTACT_EMAIL, LEGAL_SITE } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy · Intrisal",
  description: "How Intrisal collects, uses, and protects personal information.",
};

export default function PrivacyPage() {
  return (
    <LegalPageShell title="Privacy Policy" updated="December 26, 2026">
      <p>
        This Privacy Policy explains how Intrisal (“Intrisal,” “we,” “us,” or “our”) collects, uses,
        discloses, and protects information when you visit{" "}
        <a href={LEGAL_SITE}>{LEGAL_SITE.replace("https://", "")}</a>, create an account, sign in,
        start a trial, subscribe, or use our stock research and analysis tools (collectively, the
        “Service”).
      </p>
      <p>
        The operator of the Service under the Intrisal brand is reachable at{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
      </p>

      <h2>1. Who we are</h2>
      <p>
        Intrisal provides informational tools that help users explore market data, company
        fundamentals, valuation context, filing-derived information, and related research signals.
        Intrisal does not execute trades or hold customer cash or securities. Use of the Service
        does not make Intrisal your broker, investment adviser, or fiduciary.
      </p>
      <p>
        Privacy contact: <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
      </p>

      <h2>2. Information we collect</h2>
      <h3>2.1 Account information</h3>
      <p>Depending on how you register, we may collect:</p>
      <ul>
        <li>Name</li>
        <li>Email address</li>
        <li>Password (stored only as a one-way cryptographic hash; we never store plaintext passwords)</li>
        <li>
          Optional marketing attribution (“How did you hear about us?” and any free-text detail you
          provide)
        </li>
        <li>
          Google account identifiers if you choose Google sign-in (such as your Google user ID,
          verified email, and display name provided by Google)
        </li>
        <li>Terms acceptance timestamp and Terms version recorded at account creation</li>
      </ul>

      <h3>2.2 Billing and referrals</h3>
      <ul>
        <li>
          Stripe customer and subscription identifiers, plan selection (monthly or yearly),
          subscription status, current period end, cancellation-at-period-end flags, and related
          billing metadata needed to provide paid access
        </li>
        <li>Trial start/end markers and whether a free trial has been used</li>
        <li>
          Referral codes, referrer/referee relationships, pending referral status, and referral
          reward counts
        </li>
        <li>Bonus access dates granted through referrals</li>
      </ul>
      <p>
        Card numbers and full payment credentials are processed by Stripe and are not stored on
        Intrisal servers.
      </p>

      <h3>2.3 Product data you create</h3>
      <ul>
        <li>Server-synced watchlists associated with your account</li>
        <li>
          Signal alert settings, including tickers and signal types you follow, notification
          read status, and preferences for watchlist email digests
        </li>
        <li>
          Encrypted holdings data and metadata used to sync your holdings. The encrypted
          contents can include positions, quantities, cost basis, cash, and allocation targets.
          We also store your holdings display-currency preference separately. Your browser
          encrypts and decrypts holdings with a key that stays on your device.
        </li>
        <li>
          Holdings import records, if you import holdings: the source type, any broker label you
          choose, row counts, and whether the import merged or replaced existing holdings. CSV
          files, pasted text, and screenshots are processed in your browser. Screenshot text
          recognition runs on your device, and the image is not uploaded.
        </li>
        <li>Tickers and research queries you submit while using the Service</li>
        <li>First-run setup progress, so an unfinished quick setup can resume after you sign back in</li>
      </ul>

      <h3>2.4 Usage and technical data</h3>
      <ul>
        <li>IP address, approximate location derived from IP, browser type, and device information</li>
        <li>Pages viewed, features used, referral URLs, and timestamps</li>
        <li>Diagnostic logs needed to operate, secure, and improve the Service</li>
      </ul>

      <h3>2.5 Browser/local storage</h3>
      <p>
        The Service may store preferences and local product state in your browser, such as theme,
        onboarding progress, recent searches, and saved simulation presets. Legacy local holdings
        may remain in browser storage until they are moved into your encrypted holdings.
      </p>
      <p>
        We save a holdings key in this browser so Holdings can open while you are signed in,
        without a separate holdings password. The key stays in browsers you approve. A new
        phone or browser can open the same holdings after a browser that already opened them
        allows it and both screens show the same code. Intrisal stores the encrypted holdings
        and that approval message, and cannot read the holdings from the stored data. Anyone
        who can use an approved browser profile while signed in to your account can view your
        holdings. You can clear the site’s data from your browser settings. Holdings saved with
        the previous portfolio password may ask for that password or recovery key once, so this
        browser can keep the key and open them afterward without it.
      </p>

      <h3>2.6 Simulations and exports</h3>
      <p>
        Your browser calculates simulations and holdings action plans, including when you open a
        simulation from Holdings. Calculations can use positions, amounts, dates, allocation
        targets, or rules you enter. The Service sends ticker symbols and related market-data
        requests to our servers to obtain prices, signals, and research inputs. Saved simulation
        presets are stored in your browser and may contain portfolio inputs.
      </p>
      <p>
        When you download or copy a holdings card, simulation receipt, or action plan, your browser
        generates the file or text. Copies can include tickers, allocations, trade history,
        portfolio values, or results, depending on the feature and settings you choose. Anyone you
        share a copy with can see the information in it.
      </p>

      <h2>3. How we use information</h2>
      <p>We use information to:</p>
      <ul>
        <li>Create and authenticate accounts, including Google sign-in</li>
        <li>Provide trials, subscriptions, billing, cancellations, and referral rewards</li>
        <li>Provide, maintain, personalize, and improve the Service</li>
        <li>Sync watchlists and encrypted holdings stored with your account</li>
        <li>Match watchlists and alert settings to signal changes and show in-app notifications</li>
        <li>Secure the Service, prevent fraud and abuse, and enforce our Terms</li>
        <li>Send transactional messages (for example password reset and security notices)</li>
        <li>
          Send optional watchlist emails on days a watched ticker changes signal. The email names
          those stocks and links back to Intrisal, where you can open the platform to see the change
          (you can unsubscribe from the email or turn this off in Billing &amp; Referrals)
        </li>
        <li>Communicate about the Service and material policy or billing changes</li>
        <li>Understand product usage and improve reliability and performance</li>
        <li>Comply with law and respond to lawful requests</li>
      </ul>
      <p>We do not sell your personal information.</p>

      <h2>4. Cookies and similar technologies</h2>
      <p>We use cookies and similar technologies, including:</p>
      <ul>
        <li>
          <strong>Essential session cookie</strong> — keeps you signed in and protects account
          security
        </li>
        <li>
          <strong>OAuth state cookie</strong> — protects Google sign-in flows
        </li>
        <li>
          <strong>Referral cookie (intrisal_ref)</strong> — stores a referral code for up to about
          30 days so we can attribute a signup to a referrer; this is promotional/attribution, not
          required for authentication
        </li>
      </ul>
      <p>
        Disabling essential cookies may prevent sign-in. You can clear the referral cookie through
        your browser controls.
      </p>

      <h2>5. How we share information</h2>
      <p>We may share information with:</p>
      <ul>
        <li>
          <strong>Service providers</strong> that host infrastructure and databases (including
          Vercel and Supabase), deliver email, or provide security tooling under contractual
          purpose limits
        </li>
        <li>
          <strong>Vercel Analytics and Speed Insights</strong> for usage and performance measurements,
          such as pages visited, device and browser information, and page performance
        </li>
        <li>
          <strong>Stripe</strong> for payment processing, customer portal, invoices, and subscription
          management
        </li>
        <li>
          <strong>Identity providers</strong> such as Google when you choose Google sign-in
        </li>
        <li>
          <strong>Data and market providers</strong> as needed to fulfill your requests within the
          Service (subject to their licenses)
        </li>
        <li>
          <strong>Authorities or counterparties</strong> when required by law, legal process, or to
          protect rights, safety, and the integrity of the Service
        </li>
        <li>
          <strong>Successors</strong> in connection with a merger, acquisition, financing, or sale
          of assets, subject to appropriate confidentiality protections
        </li>
      </ul>

      <h2>6. Retention</h2>
      <p>
        We retain account records while your account remains active. After deletion requests, we
        aim to remove or de-identify account profile data within a reasonable period, typically
        within 30 days, except where we must keep limited records longer for billing, tax, fraud
        prevention, dispute resolution, or legal compliance (for example Stripe invoices and
        security logs, which may be retained for up to several years as required).
      </p>
      <p>
        You can contact us to request deletion of your encrypted holdings. Deleting your
        account also removes its synced vault, subject to backup rotation. Referral and billing metadata may be retained as needed
        to administer rewards and financial records. You may request account deletion by contacting{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
      </p>
      <p>
        Deleting holdings removes the synced portfolio. Import records are stored separately.
        Clear your browser data to remove locally stored presets and other site data. Manage
        downloaded or shared copies wherever those copies are stored.
      </p>

      <h2>7. Security</h2>
      <p>
        We use administrative, technical, and organizational measures designed to protect personal
        information, including hashed passwords, HTTPS encrypted transport in production, access
        controls, and session integrity checks. Synced holdings are encrypted in your browser
        before upload. Intrisal does not receive the browser key used to decrypt them, so we
        cannot read what you hold. Anyone with access to this signed-in browser can view your
        holdings. Keep shared copies secure. No method of transmission or storage can
        guarantee absolute security.
      </p>

      <h2>8. Children’s privacy</h2>
      <p>
        The Service is not directed to anyone under 18 (or the age of majority in your jurisdiction).
        We do not knowingly collect personal information from children. If you believe a minor has
        provided information, contact us and we will take appropriate steps to delete it.
      </p>

      <h2>9. International users</h2>
      <p>
        We may process information in the United States, Canada, and other countries where we or our
        providers (including Supabase and Stripe) operate. Those locations may have different
        data-protection laws than your home country. By using the Service, you acknowledge that
        cross-border processing may occur as described in this Policy.
      </p>

      <h2>10. Your choices and rights</h2>
      <ul>
        <li>Update account details where the product allows, or by contacting us</li>
        <li>Sign out to end an active session on that browser</li>
        <li>Manage or cancel billing through the Stripe customer portal</li>
        <li>Disconnect Google access through your Google account permissions settings</li>
        <li>Clear referral and local-storage data through your browser</li>
        <li>Contact us to request deletion of your encrypted holdings</li>
        <li>Manage signal alerts in the platform and disable email digests in Billing &amp; Referrals</li>
        <li>Request access, correction, or deletion where applicable law provides those rights</li>
      </ul>
      <p>
        Depending on your location, you may have additional rights (for example under GDPR or
        CCPA/CPRA, or Canadian privacy law). To exercise them, email{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. We may need to verify
        your identity before fulfilling a request. You may also have the right to complain to a
        supervisory authority in your jurisdiction.
      </p>

      <h2>11. Third-party links and data</h2>
      <p>
        The Service may reference third-party sites, APIs, or filings (including SEC EDGAR). Their
        privacy practices are governed by their own policies. Intrisal is not responsible for
        third-party content or practices.
      </p>

      <h2>12. Changes</h2>
      <p>
        We may update this Policy from time to time. The “Last updated” date will change when we
        do. We may notify you of material changes through the Service or by email. Where the
        law requires consent for a new use or disclosure, we will ask for it.
      </p>

      <h2>13. Contact</h2>
      <p>
        Intrisal Privacy
        <br />
        Email: <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>
        <br />
        Web: <a href={LEGAL_SITE}>{LEGAL_SITE.replace("https://", "")}</a>
      </p>
    </LegalPageShell>
  );
}
