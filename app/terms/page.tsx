import type { Metadata } from "next";
import { LegalPageShell } from "@/components/landing/LegalPageShell";
import { LEGAL_CONTACT_EMAIL, LEGAL_SITE, TERMS_VERSION } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service · Intrisal",
  description: "End-user agreement governing use of the Intrisal website and research platform.",
};

export default function TermsPage() {
  return (
    <LegalPageShell title="Terms of Service" updated="December 22, 2026">
      <p>
        These Terms of Service (“Terms”) are the end-user agreement between you and the operator of
        Intrisal. They govern your access to and use of the Intrisal website, applications, and
        research tools available at{" "}
        <a href={LEGAL_SITE}>{LEGAL_SITE.replace("https://", "")}</a> (the “Service”). By creating an
        account, starting a free trial, subscribing, signing in, or using the Service, you agree to
        these Terms and our <a href="/privacy">Privacy Policy</a>.
      </p>
      <p>If you do not agree, do not use the Service.</p>
      <p>
        The contracting party is the operator of the Service under the Intrisal brand, reachable at{" "}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>. Where Intrisal is
        operated through a registered legal entity, that entity is the contracting party. These Terms
        are version {TERMS_VERSION}.
      </p>

      <h2>1. The Service</h2>
      <p>
        Intrisal provides informational software for exploring securities-related data, including
        price history, fundamentals, valuation context, filing-derived summaries, Risk Outlook
        labels, research signals, screeners, watchlists, holdings tools, simulations, investor
        portfolio filings, and educational material. Features may change. Some landing-page demos
        use sample or illustrative data. Coverage of fundamentals, KPIs, filings, and prices varies
        by issuer and may be incomplete.
      </p>
      <p>
        Intrisal does not execute securities transactions, open brokerage accounts, custody cash or
        securities, or move money on your behalf. Any buy, sell, deposit, or rebalance figures shown
        in the Service are calculations for you to review. You decide whether to act, and any trade
        happens outside Intrisal.
      </p>

      <h2>2. Not investment advice</h2>
      <p>
        <strong>
          Intrisal is for informational and educational purposes only. Nothing on the Service is
          investment, tax, legal, or accounting advice, a personalized recommendation, a research
          report prepared for you, an offer, or a solicitation to buy, sell, or hold any security,
          strategy, or product.
        </strong>
      </p>
      <p>
        That limit applies to every output of the Service, including Strong Buy, Buy, Hold, Sell, or
        similar labels; screener and Research results; stock ideas shown after you choose a risk
        setting; valuation metrics; Risk Outlook text; filing summaries; investor-portfolio data;
        charts; alerts; watchlist signal emails; simulation results; and holdings or deposit plans.
      </p>
      <p>
        Signals and related labels are rule-based research outputs generated from available data.
        The same general rules are applied to covered securities. The Service does not review your
        income, debts, goals, time horizon, tax situation, liquidity needs, or overall financial
        circumstances, and it does not determine whether any security or strategy is suitable for
        you. A risk setting, watchlist, or holdings entry you provide is an input to a calculation.
        It is not a suitability assessment.
      </p>
      <p>
        Using the Service does not create an adviser-client, broker-customer, or fiduciary
        relationship. Intrisal does not undertake to act in your interest when you view a signal,
        idea, or plan. You should not treat any output as a recommendation to trade.
      </p>
      <p>
        Markets involve risk, including loss of principal. Past performance, including any
        historical signal result or simulation, is not indicative of future results. A signal can
        be wrong, late, or based on incomplete data. Following signals will not necessarily match
        or beat buying and holding, and it can produce losses.
      </p>

      <h2>3. Your decisions</h2>
      <p>
        You are solely responsible for your investment decisions and for any profit or loss that
        results from them. Before acting, review primary filings and official market sources, and
        consult a qualified professional who can consider your circumstances. Do not rely on the
        Service as the basis for a trade.
      </p>
      <p>
        Holdings imports, including CSV files, pasted rows, and screenshots, can be misread or
        incomplete. Screenshot text recognition runs on your device. You must review imported rows
        before relying on any holdings figure or plan. Action plans use the targets you set and the
        latest prices available to the Service. Those prices can be delayed or wrong, and the plan
        does not place an order.
      </p>
      <p>
        You can use Holdings to record positions and cash, set allocation targets, and calculate
        deposit or rebalancing plans using the figures you enter. Verify prices, exchange rates,
        quantities, cost basis, and allocation targets before relying on a result. Use your
        broker’s records to confirm your positions, balances, and transactions.
      </p>
      <p>
        For encrypted holdings, keep your vault password and recovery key somewhere safe. Losing
        both can make the vault inaccessible. Intrisal cannot recover the contents of a vault for
        you. Lock Holdings when you finish using a shared device. Copies you download, copy to
        your clipboard, or share may contain readable portfolio or simulation information.
      </p>

      <h2>4. Eligibility and accounts</h2>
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

      <h2>5. Free trials</h2>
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

      <h2>6. Subscriptions, billing, and auto-renewal</h2>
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

      <h2>7. Cancellation and refunds</h2>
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

      <h2>8. Referral program</h2>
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

      <h2>9. Alerts, digests, simulations, and filings</h2>
      <p>
        Signal alerts and watchlist signal emails are informational notices. They may be delayed,
        incomplete, or fail to send. They are not instructions to trade, and you should not treat a
        missed or late notice as a promise that a signal did not change.
      </p>
      <p>
        Simulations, including holdings backtests, signal-following simulations, and examples on
        the landing page, show hypothetical results. Results depend on the securities, dates,
        cash flows, trading rules, price history, and benchmarks used. Missing price or signal
        history can limit the results. Historical signals may be reconstructed with data that was
        revised after the period shown. Simulations may omit taxes, trading costs, slippage, and
        liquidity constraints. A simulated trade price may differ from a price you could obtain.
      </p>
      <p>
        Some public examples use securities and rules selected with hindsight. That selection can
        materially affect the results. A comparison against an ETF such as SPY reflects the
        simulated ETF investment shown. Third-party statistics about active funds describe a
        separate population and period. Review each example’s dates, benchmark, and methodology
        before drawing conclusions.
      </p>
      <p>
        Investor portfolio views are based on public filings, including Form 13F, which can be
        delayed and incomplete. They are not a recommendation to copy another person’s holdings.
        Automatically generated company descriptions and filing summaries are not prepared,
        verified, or endorsed by the SEC or any other regulator.
      </p>

      <h2>10. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use the Service for unlawful, deceptive, or harmful purposes</li>
        <li>Attempt to bypass authentication, rate limits, paywalls, or security controls</li>
        <li>Scrape, harvest, or bulk-export data except as the product interface expressly allows</li>
        <li>Reverse engineer, interfere with, or disrupt the Service or its infrastructure</li>
        <li>Misrepresent your identity or affiliation</li>
        <li>Present Service output as personalized investment advice, or use the Service to provide regulated investment advice to others without any license the law requires</li>
        <li>Upload malware or engage in abusive automated traffic</li>
        <li>Abuse trials, referrals, or billing systems</li>
      </ul>
      <p>
        We may investigate violations and take action including suspension, termination, and
        reporting to authorities where appropriate.
      </p>

      <h2>11. Data sources and accuracy</h2>
      <p>
        Market prices, fundamentals, filing-derived metrics, automatically generated filing
        summaries, and other figures may come from third-party providers, public sources (including
        SEC EDGAR), or derived calculations. Data may be delayed, incomplete, estimated, restated,
        or incorrect. We do not warrant that any figure, signal, chart, summary, ranking, alert, or
        plan is accurate, complete, current, or suitable for any purpose.
      </p>
      <p>
        Signals and risk assessments may change as new data becomes available or as we update
        the models. Valuation and other research views may indicate mixed or limited coverage
        when the underlying measures disagree or some inputs are unavailable.
      </p>
      <p>
        You should verify material information independently, including from primary filings and
        official market sources, before making decisions.
      </p>

      <h2>12. Intellectual property</h2>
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
      <p>
        You keep ownership of holdings, watchlists, and other content you enter. You give Intrisal
        permission to host, process, and display that content only as needed to operate the Service
        for you, as described in the Privacy Policy.
      </p>

      <h2>13. Third-party services</h2>
      <p>
        The Service may integrate third parties (for example Google authentication, Stripe payment
        processing, hosting and database providers, email delivery, and market-data vendors). Your
        use of those services may be subject to their terms. Intrisal is not responsible for
        third-party services outside our reasonable control.
      </p>

      <h2>14. Disclaimers</h2>
      <p>
        THE SERVICE IS PROVIDED “AS IS” AND “AS AVAILABLE.” TO THE MAXIMUM EXTENT PERMITTED BY LAW,
        INTRISAL DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS
        FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT. WE DO NOT WARRANT UNINTERRUPTED OR
        ERROR-FREE OPERATION, THAT DEFECTS WILL BE CORRECTED, OR THAT ANY SIGNAL, SCREEN, ALERT,
        SIMULATION, OR PLAN WILL BE PROFITABLE OR SUITABLE FOR YOU.
      </p>

      <h2>15. Limitation of liability</h2>
      <p>
        TO THE MAXIMUM EXTENT PERMITTED BY LAW, INTRISAL AND ITS AFFILIATES, OFFICERS, EMPLOYEES,
        AND PROVIDERS WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL,
        EXEMPLARY, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS, DATA, GOODWILL, OR TRADING OR
        INVESTMENT LOSSES, ARISING FROM OR RELATED TO YOUR USE OF THE SERVICE OR ANY DECISION MADE
        AFTER USING THE SERVICE, EVEN IF ADVISED OF THE POSSIBILITY.
      </p>
      <p>
        OUR TOTAL LIABILITY FOR ANY CLAIM ARISING OUT OF THESE TERMS OR THE SERVICE WILL NOT EXCEED
        THE GREATER OF (A) THE AMOUNTS YOU PAID TO INTRISAL FOR THE SERVICE IN THE TWELVE (12)
        MONTHS BEFORE THE CLAIM OR (B) ONE HUNDRED U.S. DOLLARS (US $100), IF YOU HAVE NOT PAID.
      </p>
      <p>
        Some jurisdictions do not allow certain limitations. In those cases, our liability is
        limited to the fullest extent permitted. Nothing in these Terms excludes or limits liability
        that cannot be excluded or limited under applicable law, including liability for fraud or
        fraudulent misrepresentation where that exclusion is prohibited. Mandatory consumer
        protections in your place of residence may apply notwithstanding a venue or governing-law
        clause.
      </p>

      <h2>16. Indemnity</h2>
      <p>
        To the extent permitted by law, you agree to defend, indemnify, and hold harmless Intrisal
        and its affiliates, officers, and employees from claims, damages, losses, and expenses
        (including reasonable attorneys’ fees) arising out of your use of the Service, your content
        or investment decisions, or your violation of these Terms or applicable law.
      </p>

      <h2>17. Suspension and termination</h2>
      <p>
        You may stop using the Service at any time and may cancel paid subscriptions as described
        above. We may suspend or terminate access immediately if you breach these Terms, if
        required by law, or if needed to protect the Service or others. Provisions that by nature
        should survive (including ownership, billing obligations already incurred, disclaimers,
        limitations, and indemnity) will survive termination.
      </p>

      <h2>18. Changes to the Service or Terms</h2>
      <p>
        We may modify or discontinue features at any time. We may update these Terms by posting a
        revised version with an updated date. For material changes to billing terms, we will provide
        reasonable notice through the Service or by email where appropriate. If we require you to
        accept updated Terms before continued use, we will ask you to do so. Otherwise, continued
        use after changes become effective constitutes acceptance, except where applicable law
        requires a different process. If you do not agree, stop using the Service and cancel any
        subscription.
      </p>

      <h2>19. Governing law</h2>
      <p>
        These Terms are governed by the laws of the State of Delaware, excluding conflict-of-law
        rules, unless mandatory consumer protections in your place of residence provide otherwise.
        Exclusive venue for disputes that are not subject to a mandatory contrary rule will be the
        state or federal courts located in Delaware, and you consent to personal jurisdiction
        there.
      </p>

      <h2>20. Miscellaneous</h2>
      <p>
        These Terms and the Privacy Policy are the entire agreement between you and Intrisal
        regarding the Service. If any provision is unenforceable, the remainder stays in effect.
        Failure to enforce a provision is not a waiver. You may not assign these Terms without our
        consent; we may assign them in connection with a corporate transaction. Headings are for
        convenience only. You may not use the Service if you are prohibited from doing so under
        applicable sanctions or export-control laws.
      </p>

      <h2>21. Contact</h2>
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
