import type { Metadata } from "next";
import { LegalPageShell } from "@/components/landing/LegalPageShell";
import { LEGAL_CONTACT_EMAIL, LEGAL_SITE, TERMS_VERSION } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service · Intrisal",
  description: "Terms governing use of the Intrisal website and research platform.",
};

export default function TermsPage() {
  return (
    <LegalPageShell title="Terms of Service" updated="December 5, 2026">
      <p>
        These Terms of Service (“Terms”) govern your access to and use of Intrisal’s website,
        applications, and research tools available at{" "}
        <a href={LEGAL_SITE}>{LEGAL_SITE.replace("https://", "")}</a> (the “Service”). By creating an
        account, starting a free trial, subscribing, signing in, or using the Service, you agree to
        these Terms and our <a href="/privacy">Privacy Policy</a>.
      </p>
      <p>If you do not agree, do not use the Service.</p>
      <p>
        The contracting party is the operator of the Service under the Intrisal brand, reachable at{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. Where Intrisal is
        operated through a registered legal entity, that entity is the contracting party. These Terms
        reference Terms version {TERMS_VERSION}.
      </p>

      <h2>1. The Service</h2>
      <p>
        Intrisal provides informational software for exploring securities-related data such as
        price history, fundamentals, valuation context, filing-derived summaries, and related
        research signals. Features may change. Some landing-page demos use sample or illustrative
        data. Coverage of fundamentals, KPIs, filings, and prices varies by issuer and may be
        incomplete.
      </p>

      <h2>2. Not investment advice</h2>
      <p>
        <strong>
          Intrisal is for informational and educational purposes only. Nothing on the Service,
          including any Strong Buy, Buy, Hold, Sell, or similar label, ranking, screener result,
          chart, filing summary, valuation metric, simulation outcome, or walkthrough, is investment
          advice, a personalized recommendation, an offer, or a solicitation to buy or sell any
          security, strategy, or product.
        </strong>
      </p>
      <p>
        Signals are rule-based research outputs generated from available data. They may be delayed,
        incomplete, restated, or incorrect. We do not provide tax, legal, or accounting advice.
        Markets involve risk, including loss of principal. Past performance is not indicative of
        future results. You are solely responsible for your investment decisions. Before acting,
        consult a qualified professional and do your own due diligence, including review of primary
        filings and official market sources.
      </p>
      <p>
        Intrisal is not a registered investment adviser, broker-dealer, exchange, clearing house, or
        fiduciary. No client–adviser relationship is created by your use of the Service.
      </p>

      <h2>3. Eligibility and accounts</h2>
      <p>
        You must be at least 18 years old (or the age of majority in your jurisdiction, if higher)
        and legally able to enter a binding contract. The Service is not directed to minors. You
        agree to provide accurate registration information and keep it updated.
      </p>
      <p>
        You may create an account with email and password or through Google sign-in. An email
        address may be associated with only one account method. If an email is registered via
        Google, you may not create a separate password account with that same email, and vice
        versa, except as we expressly allow.
      </p>
      <p>
        When you create an account, you affirmatively agree to the then-current Terms and
        acknowledge the Privacy Policy. We may record the Terms version and acceptance time with
        your account. You are responsible for safeguarding your credentials and for activity under
        your account. Notify us promptly at{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> if you suspect
        unauthorized access. We may suspend or terminate accounts to protect the Service or other
        users.
      </p>

      <h2>4. Free trials</h2>
      <p>
        New accounts may be offered one free trial after you explicitly start it from the pricing
        page or another Intrisal trial control. Standard trials last seven (7) days. Accounts that
        sign up with a valid referral code may receive a thirty (30)-day free trial instead. One
        free trial per account. Starting a trial does not require a payment method.
      </p>
      <p>
        Trial access ends at the stated trial end time. If you do not subscribe before then, paid
        features become unavailable until you purchase a subscription.
      </p>

      <h2>5. Subscriptions, billing, and auto-renewal</h2>
      <p>
        Paid plans currently include Monthly at US $5.99 per month and Yearly at US $49.99 per year,
        plus any applicable taxes. Prices are shown in USD and may change; the price presented at
        checkout controls for that purchase. Subscriptions renew automatically at the then-current
        plan price until you cancel.
      </p>
      <p>
        Payment processing is handled by Stripe. By subscribing, you authorize Intrisal and Stripe
        to charge your payment method for the selected plan and renewals. Stripe’s interface shows
        the first charge timing before you confirm.
      </p>
      <p>
        <strong>Subscribing during a free trial.</strong> If you subscribe while a free trial is
        still active, we collect your payment method at checkout. The first charge is deferred until
        your Intrisal free trial ends (subject to Stripe’s minimum trial rules, which can require
        the first charge to occur at least about 48 hours after checkout). Your paid subscription
        period begins when that first charge occurs. Cancel before the first charge date shown in
        Stripe or the billing portal to avoid being charged.
      </p>
      <p>
        If you subscribe after a trial has ended (or with no remaining trial), billing begins
        according to the checkout confirmation.
      </p>
      <p>
        Failed payments may result in retries by Stripe and suspension or termination of access if
        payment is not completed. We may treat past-due accounts as described in Stripe’s billing
        status until payment succeeds or the subscription ends.
      </p>

      <h2>6. Cancellation and refunds</h2>
      <p>
        You may cancel a subscription through the Stripe billing portal linked from Intrisal
        (Billing &amp; Referrals or similar account controls). Cancellation stops future renewals.
        You generally retain access through the end of the then-current paid period unless otherwise
        stated at cancellation.
      </p>
      <p>
        Except where required by applicable law, fees already charged are non-refundable and we do
        not prorate unused time after cancellation. If you believe a charge was made in error,
        contact <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> promptly and we
        will review in good faith.
      </p>

      <h2>7. Referral program</h2>
      <p>
        Intrisal may offer a referral program. When a referred friend creates an account with your
        valid referral code, they may receive an extended free trial as described above. After that
        friend becomes a paying subscriber and Intrisal receives a qualifying paid invoice (after
        any free trial), you may receive a subscription credit or bonus access month, subject to a
        maximum of twelve (12) referral rewards per account unless we publish a different limit.
      </p>
      <p>
        Referral rewards relate only to Intrisal subscriptions. They are not compensation for buying
        or selling securities. Rewards have no cash value, are non-transferable except as we
        expressly allow, and may be modified, suspended, or terminated at any time. Self-referrals,
        fraud, abuse, or circumvention may void rewards and related accounts. If you promote
        Intrisal publicly using a referral link, you should disclose that you may receive a benefit
        if others subscribe.
      </p>
      <p>
        Invited users are notified in product copy when a referral code is applied. The referring
        user may receive value if the invitee later becomes a paying Intrisal subscriber.
      </p>

      <h2>8. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use the Service for unlawful, deceptive, or harmful purposes</li>
        <li>Attempt to bypass authentication, rate limits, paywalls, or security controls</li>
        <li>Scrape, harvest, or bulk-export data except as the product interface expressly allows</li>
        <li>Reverse engineer, interfere with, or disrupt the Service or its infrastructure</li>
        <li>Misrepresent your identity or affiliation</li>
        <li>Use the Service to provide regulated investment advice to others without required licenses</li>
        <li>Upload malware or engage in abusive automated traffic</li>
        <li>Abuse trials, referrals, or billing systems</li>
      </ul>
      <p>
        We may investigate violations and take action including suspension, termination, and
        reporting to authorities where appropriate.
      </p>

      <h2>9. Data sources, filings, and accuracy</h2>
      <p>
        Market prices, fundamentals, filings-derived metrics, automatically generated filing
        summaries, and other figures may come from third-party providers, public sources (including
        SEC EDGAR), or derived calculations. Summaries and extracted fields are not prepared,
        verified, or endorsed by the SEC or any regulator. Data may be delayed, incomplete,
        estimated, restated, or incorrect. We do not warrant that any figure, signal, chart,
        summary, or ranking is accurate, complete, current, or suitable for any purpose.
      </p>
      <p>
        You should verify material information independently, including from primary filings and
        official market sources, before making decisions.
      </p>

      <h2>10. Intellectual property</h2>
      <p>
        The Service, including software, design, branding, text, and original compilations, is owned
        by Intrisal or its licensors and is protected by intellectual property laws. We grant you a
        limited, revocable, non-exclusive, non-transferable license to use the Service for your
        personal or internal business research, subject to these Terms and your subscription or
        trial status.
      </p>
      <p>
        You may not copy, modify, distribute, sell, or create derivative works from the Service
        except as expressly permitted in writing. Third-party market data may be subject to
        additional license restrictions; you may not redistribute vendor data outside the Service.
      </p>

      <h2>11. Third-party services</h2>
      <p>
        The Service may integrate third parties (for example Google authentication, Stripe payment
        processing, hosting and database providers, email delivery, and market-data vendors). Your
        use of those services may be subject to their terms. Intrisal is not responsible for
        third-party services outside our reasonable control.
      </p>

      <h2>12. Disclaimers</h2>
      <p>
        THE SERVICE IS PROVIDED “AS IS” AND “AS AVAILABLE.” TO THE MAXIMUM EXTENT PERMITTED BY LAW,
        INTRISAL DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS
        FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT. WE DO NOT WARRANT UNINTERRUPTED OR
        ERROR-FREE OPERATION, OR THAT DEFECTS WILL BE CORRECTED.
      </p>

      <h2>13. Limitation of liability</h2>
      <p>
        TO THE MAXIMUM EXTENT PERMITTED BY LAW, INTRISAL AND ITS AFFILIATES, OFFICERS, EMPLOYEES,
        AND PROVIDERS WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL,
        EXEMPLARY, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS, DATA, GOODWILL, OR TRADING LOSSES,
        ARISING FROM OR RELATED TO YOUR USE OF THE SERVICE, EVEN IF ADVISED OF THE POSSIBILITY.
      </p>
      <p>
        OUR TOTAL LIABILITY FOR ANY CLAIM ARISING OUT OF THESE TERMS OR THE SERVICE WILL NOT EXCEED
        THE GREATER OF (A) THE AMOUNTS YOU PAID TO INTRISAL FOR THE SERVICE IN THE TWELVE (12)
        MONTHS BEFORE THE CLAIM OR (B) ONE HUNDRED U.S. DOLLARS (US $100), IF YOU HAVE NOT PAID.
      </p>
      <p>
        Some jurisdictions do not allow certain limitations; in those cases, our liability is
        limited to the fullest extent permitted. Mandatory consumer protections in your place of
        residence may apply notwithstanding a venue or governing-law clause.
      </p>

      <h2>14. Indemnity</h2>
      <p>
        You agree to defend, indemnify, and hold harmless Intrisal and its affiliates, officers,
        and employees from claims, damages, losses, and expenses (including reasonable attorneys’
        fees) arising out of your use of the Service, your content or decisions, or your violation
        of these Terms or applicable law.
      </p>

      <h2>15. Suspension and termination</h2>
      <p>
        You may stop using the Service at any time and may cancel paid subscriptions as described
        above. We may suspend or terminate access immediately if you breach these Terms, if
        required by law, or if needed to protect the Service or others. Provisions that by nature
        should survive (including ownership, billing obligations already incurred, disclaimers,
        limitations, and indemnity) will survive termination.
      </p>

      <h2>16. Changes to the Service or Terms</h2>
      <p>
        We may modify or discontinue features at any time. We may update these Terms by posting a
        revised version with an updated date. For material changes to billing terms, we will provide
        reasonable notice through the Service or by email where appropriate. Continued use after
        changes become effective constitutes acceptance, except where applicable law requires a
        different process. If you do not agree, stop using the Service and cancel any subscription.
      </p>

      <h2>17. Governing law</h2>
      <p>
        These Terms are governed by the laws of the State of Delaware, excluding conflict-of-law
        rules, unless mandatory consumer protections in your place of residence provide otherwise.
        Exclusive venue for disputes that are not subject to a mandatory contrary rule will be the
        state or federal courts located in Delaware, and you consent to personal jurisdiction
        there.
      </p>

      <h2>18. Miscellaneous</h2>
      <p>
        These Terms and the Privacy Policy are the entire agreement between you and Intrisal
        regarding the Service. If any provision is unenforceable, the remainder stays in effect.
        Failure to enforce a provision is not a waiver. You may not assign these Terms without our
        consent; we may assign them in connection with a corporate transaction. Headings are for
        convenience only.
      </p>

      <h2>19. Contact</h2>
      <p>
        Intrisal
        <br />
        Email: <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>
        <br />
        Web: <a href={LEGAL_SITE}>{LEGAL_SITE.replace("https://", "")}</a>
      </p>
    </LegalPageShell>
  );
}
