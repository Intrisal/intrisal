# Intrisal data review, December 16, 2026

The attached Review-flags.csv contains 7,315 records across 539 ticker symbols. Reviewed-flags.csv retains each input row and its original line number. This is a read-only review of the flagged population. The matching observations outside the supplied CSV were not re-audited. The evidence files use the same line numbers. No database writes or interpolated quarters.

## Priority findings

32 Q4 revenue candidates across 14 symbols pass two checks. The direct quarter and fiscal year use the same concept, currency and filing accession. Adding that quarter to the three stored quarters reproduces the filed year within 0.000001 billion. Both the snapshot and fundamentals_quarterly currently contain the flagged amount. Revenue-candidates.csv gives the differences. Confirm the intended filing vintage before publication, particularly where later annual revisions are involved. Rebuild affected trailing values and derived outputs from consistent periods.

For 2023 Q4, HIG has 0.341 billion stored versus 6.400 billion reported. For MET the corresponding figures are 0.567 and 19.028 billion. CCI’s 2019 Q4 has 0.125 versus 1.426 billion. Each cited amount is in USD. For IRM the negative 2019 Q4 comes with inconsistent earlier quarters. APTV’s 2025 stored quarters add to the annual total even though its last quarter differs from the filed quarter. Review entire years for those names.

Of 208 revenue rows, another 38 reconcile to same-filing net interest plus noninterest income at HBAN and MTB. Another 93 can be reproduced by subtracting nine months from annual results. Different vintages can make this subtraction unreliable. Thirteen close the year with the stored fourth quarter but disagree with a standalone quarter, 24 fail to close under either quarter and seven need further source work. One TELUS revenue flag and its three income and tax flags reflect original and later comparative amounts. Toyota's original pretax line precedes equity earnings and the subsequent IFRS comparative uses a different basis. See the issuer links in Reviewed-flags.csv.

## Per-share amounts

Among 3,392 EPS comparisons, 2,516 reconcile numerically to combinations of later SEC split tags, 776 to ratios of diluted share counts disclosed for the same periods in different filings, 12 to alternate EPS disclosures, and ten to Alibaba’s eight-share ADS basis. Calculations screen for differences of at most 0.000001 per share. Share count ratios are matched within 0.3% to common factors. They are supporting evidence only. Neither test proves the effective date or rules out restatements. Another 22 reproduce only using the stored split basis and 56 remain unresolved. ICE has extreme SEC comparison amounts requiring unit review. No historical EPS was overwritten.

## Advanced

Of 1,672 long intervals, 19 have 22 additional observations in the selected SEC tags for premiums earned, net interest income and remaining performance obligations. Each has a matching prior endpoint in the same currency. Check consolidation and fiscal dates before adding them. For 489 others both adjacent quarters agree and same-concept fiscal-year and nine-month inputs exist. KPI-residuals.csv shows that arithmetic only. Verify filing consistency before use. The remaining 1,164 intervals need specific disclosure checks. Among 178 lags, 27 have later data under a different reporting frequency and 151 need newer source checks. The 15 HD and FERG close dates are flagged for overlapping calendars. Both endpoint sources are linked. Keep separate periods unless the reporting windows are proved identical.

## Fundamental and issuer coverage

725 series across 257 symbols end early. At the report date, 512 lacked at least one screened input group and 213 had all screened groups present. The 1,121 historical series have 2,272 long intervals. Chart-inputs.csv checks selected SEC concepts at the flagged endpoint or at observed revenue dates within each historical break. A present concept only establishes that a fact ends on the date in the screened currency. Duration, prior periods, price, debt, scope and other calculation requirements can still prevent a chart value. Missing tags can reflect alternate concepts or separate sources. No estimated data was used.

Issuer-review.csv covers the 16 delayed histories, seven missing snapshot series and four Company Facts exceptions. Issuer-evidence.csv lists selected concepts with the latest dates by duration in the screened currency. BNS has separate quarterly revenue through July 2026. SYF has both income components, but requires an issuer-specific definition. CNI’s stored revenue history ends in September 2009. Prioritize its interim filings. No annual observation was assigned to a missing quarter. ASML, FER and PDD have ticker-level CIKs. Currency, trailing periods and separate disclosures still require reconciliation. No selected comparable facts were found for IBN.

## Scope

Every flag has a disposition. Open disclosure checks require the original interim statements or segment tables, and issuer-specific decisions on filing vintage or presentation. Any proposed data changes are staged for review only. The primary links point to issuer documents, SEC Company Facts or the stored filing sources. The results describe the reviewed snapshot and later SEC revisions may change comparisons.
