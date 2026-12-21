"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import type { HoldingPosition } from "@/components/HoldingsSession";
import { BrandLogo } from "@/components/BrandLogo";
import {
  applyImportedHoldings,
  DEFAULT_ACCOUNT,
  type ImportMode,
} from "@/lib/holdingsPortfolio";
import {
  brokerLabel,
  buildImportPreview,
  loadSavedColumnMapping,
  mappingComplete,
  looksLikeHoldingsPaste,
  normalizeParsedCsv,
  parseHoldingsCsv,
  parseHoldingsPaste,
  previewRowsToPositions,
  recognizeHoldingsScreenshot,
  saveColumnMapping,
  screenshotBrokerLabel,
  sourceLabel,
  summarizeImport,
  warmHoldingsOcr,
  type ColumnMapping,
  type DetectedFormat,
  type ImportField,
  type ImportPreviewRow,
  type ImportSource,
  type ParsedCsv,
} from "@/lib/holdingsImport";
import { displayCompanyName } from "@/lib/market";

const FIELDS: { id: ImportField; label: string; required?: boolean }[] = [
  { id: "ticker", label: "Ticker", required: true },
  { id: "shares", label: "Shares", required: true },
  { id: "avgCost", label: "Avg price" },
  { id: "currency", label: "Currency" },
  { id: "account", label: "Account" },
  { id: "marketPrice", label: "Market price" },
  { id: "marketValue", label: "Market value" },
];

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "image/heif"]);
const EMPTY_OPTION = "None";

type Props = {
  existing: HoldingPosition[];
  disabled?: boolean;
  onClose: () => void;
  onConfirm: (positions: HoldingPosition[], meta: {
    source: ImportSource;
    broker: DetectedFormat["broker"] | null;
    mode: ImportMode;
    rowCount: number;
    importedCount: number;
    skippedCount: number;
    warnedCount: number;
  }) => Promise<void> | void;
};

export function HoldingsImportDialog({ existing, disabled, onClose, onConfirm }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const previewUrl = useRef<string | null>(null);
  const closeTimer = useRef<number | null>(null);
  const exitAction = useRef<(() => void) | null>(null);
  const [closing, setClosing] = useState(false);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [needsMapping, setNeedsMapping] = useState(false);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [mode, setMode] = useState<ImportMode>("merge");
  const [defaultAccount, setDefaultAccount] = useState(DEFAULT_ACCOUNT);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [broker, setBroker] = useState<DetectedFormat["broker"] | null>(null);
  const [screenshotBroker, setScreenshotBroker] = useState<string | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [pasteDraft, setPasteDraft] = useState("");
  const [showPaste, setShowPaste] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    warmHoldingsOcr();

    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      dialog.close();
    };
  }, []);

  function reset() {
    setSource(null);
    setParsed(null);
    setMapping({});
    setNeedsMapping(false);
    setRows([]);
    setMode("merge");
    setDefaultAccount(DEFAULT_ACCOUNT);
    setError("");
    setBusy(false);
    setOcrStatus("");
    setDragOver(false);
    setReviewed(false);
    setBroker(null);
    setScreenshotBroker(null);
    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }
    setScreenshotPreview(null);
    setPasteDraft("");
    setShowPaste(false);
    if (inputRef.current) inputRef.current.value = "";
    if (photoRef.current) photoRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  }

  function finishClose() {
    const finish = exitAction.current;
    exitAction.current = null;
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    reset();
    dialogRef.current?.close();
    finish?.();
  }

  function requestClose(after?: () => void) {
    if (busy || closing || closeTimer.current !== null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reset();
      dialogRef.current?.close();
      after?.();
      onClose();
      return;
    }
    exitAction.current = () => {
      after?.();
      onClose();
    };
    setClosing(true);
    closeTimer.current = window.setTimeout(finishClose, 260);
  }

  function applyCsvPreview(nextParsed: ParsedCsv, nextMapping: ColumnMapping, account = defaultAccount) {
    const preview = normalizeParsedCsv(nextParsed, nextMapping, existing, account);
    setRows(preview.rows);
    setError("");
    setReviewed(false);
  }

  function applyScreenshotRows(extracted: ImportPreviewRow[]) {
    setRows(extracted);
    setError("");
    setReviewed(false);
  }

  function ingestTabular(next: ParsedCsv, nextSource: "csv" | "paste") {
    const saved = loadSavedColumnMapping(next.headers);
    const nextMapping = saved ?? next.detected.mapping;
    setSource(nextSource);
    setParsed(next);
    setBroker(next.detected.broker);
    setMapping(nextMapping);
    setShowPaste(false);
    if (mappingComplete(nextMapping)) {
      setNeedsMapping(false);
      applyCsvPreview(next, nextMapping);
    } else {
      setNeedsMapping(true);
      setRows([]);
    }
  }

  async function ingestCsv(file: File) {
    ingestTabular(parseHoldingsCsv(await file.text()), "csv");
  }

  function ingestPaste(text: string) {
    ingestTabular(parseHoldingsPaste(text), "paste");
  }

  async function ingestScreenshot(file: File) {
    setBusy(true);
    setOcrStatus("Preparing image…");
    setSource("screenshot");
    setParsed(null);
    setNeedsMapping(false);
    setBroker("custom");
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = URL.createObjectURL(file);
    setScreenshotPreview(previewUrl.current);
    try {
      const result = await recognizeHoldingsScreenshot(file, {
        defaultAccount,
        onProgress: update => {
          const pct = Math.round((update.progress || 0) * 100);
          setOcrStatus(`${update.status}${pct ? ` (${pct}%)` : ""}`);
        },
      });
      const preview = buildImportPreview(result.rows, existing);
      applyScreenshotRows(preview.rows);
      setScreenshotBroker(result.brokerId);
      setOcrStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function ingestFile(file: File) {
    setError("");
    const name = file.name.toLowerCase();
    const isCsv = name.endsWith(".csv") || file.type === "text/csv" || file.type === "application/vnd.ms-excel";
    const isImage = IMAGE_TYPES.has(file.type) || file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(name);
    try {
      if (isCsv) await ingestCsv(file);
      else if (isImage) await ingestScreenshot(file);
      else setError("Choose a CSV file or a holdings screenshot (PNG, JPG, or WebP).");
    } catch (err) {
      setParsed(null);
      setRows([]);
      setSource(null);
      setError(err instanceof Error ? err.message : "Could not read that file.");
      setBusy(false);
      setOcrStatus("");
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void ingestFile(file);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void ingestFile(file);
  }

  function onPasteClipboard(event: { clipboardData: DataTransfer | null; preventDefault: () => void }) {
    if (busy || source) return;
    const image = [...(event.clipboardData?.items ?? [])]
      .find(item => item.type.startsWith("image/"))
      ?.getAsFile();
    if (image) {
      event.preventDefault();
      void ingestFile(image);
      return;
    }
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!looksLikeHoldingsPaste(text)) return;
    event.preventDefault();
    try { ingestPaste(text); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not read that paste."); }
  }

  function updateMapping(field: ImportField, header: string) {
    const next = { ...mapping, [field]: header || undefined };
    if (!header) delete next[field];
    setMapping(next);
  }

  function confirmMapping() {
    if (!parsed) return;
    if (!mappingComplete(mapping)) {
      setError("Map Ticker and Shares before continuing.");
      return;
    }
    saveColumnMapping(parsed.headers, mapping);
    setNeedsMapping(false);
    applyCsvPreview(parsed, mapping);
  }

  function updateRow(index: number, patch: Partial<ImportPreviewRow>) {
    setRows(current => current.map((row, i) => i === index ? { ...row, ...patch } : row));
    setReviewed(false);
  }

  const summary = summarizeImport(rows);
  const accounts = [...new Set([
    DEFAULT_ACCOUNT,
    ...rows.map(r => r.account),
    ...existing.map(p => p.account || DEFAULT_ACCOUNT),
  ])];
  const hasPreview = rows.length > 0 && !needsMapping;
  const confirmReady = hasPreview
    && rows.some(r => r.selected && !r.unsupported)
    && (source !== "screenshot" || reviewed);
  const stage = !source && !busy ? "start"
    : needsMapping ? "mapping"
    : hasPreview ? "preview"
    : "loading";

  async function confirm() {
    if (!source || !rows.length) return;
    if (source === "screenshot" && !reviewed) {
      setError("Check the review box after verifying every screenshot row.");
      return;
    }
    const selected = previewRowsToPositions(rows);
    if (!selected.length) {
      setError("Select at least one supported row to import.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const next = applyImportedHoldings(existing, selected, mode);
      await onConfirm(next, {
        source,
        broker,
        mode,
        rowCount: summary.total,
        importedCount: summary.imported,
        skippedCount: summary.skipped,
        warnedCount: summary.warned,
      });
      requestClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
      setBusy(false);
    }
  }

  function listingBadge(row: ImportPreviewRow) {
    if (row.listingHint === "tsx") return "TSX";
    if (row.listingHint === "cdr") return "CDR";
    return null;
  }

  function rowIssues(row: ImportPreviewRow) {
    return [
      row.unsupported ? "Unsupported" : "",
      row.identicalExisting ? "Matches existing" : "",
      row.confidence === "low" ? "Low confidence" : "",
      row.confidence === "medium" ? "Review quantity" : "",
      ...row.warnings.filter(w =>
        !/confidence|screenshot OCR|verify before|Canadian|CDR|Cboe/i.test(w),
      ),
    ].filter(Boolean).slice(0, 2);
  }

  return (
    <dialog
      ref={dialogRef}
      className={`hold-import-dialog${closing ? " is-closing" : ""}`}
      aria-labelledby={titleId}
      onPaste={onPasteClipboard}
      onCancel={event => {
        event.preventDefault();
        if (!busy) requestClose();
      }}
      onAnimationEnd={event => {
        if (closing && event.target === dialogRef.current) finishClose();
      }}
    >
      <div className="hold-import-shell" data-stage={stage}>
        <header className="hold-import-header">
          <div>
            <h3 id={titleId}>Import holdings</h3>
            <p>Upload a holdings screenshot, take a photo, paste an image, or import a CSV.</p>
          </div>
          <button type="button" className="hold-control" onClick={() => requestClose()} disabled={busy || closing}>
            Close
          </button>
        </header>

        <div className="hold-import-stage" key={stage}>
          {!source && !busy && (
            <div className="hold-import-paths">
              <div
                className={`hold-import-drop${dragOver ? " is-over" : ""}`}
                onDragOver={event => { event.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                tabIndex={0}
                onPaste={onPasteClipboard}
              >
                <p>Drop a holdings screenshot, or choose a photo from this device</p>
                <div className="hold-import-path-actions">
                  <button type="button" className="hold-control hold-import-primary-action" onClick={() => photoRef.current?.click()}>
                    Upload screenshot
                  </button>
                  <button type="button" className="hold-control" onClick={() => cameraRef.current?.click()}>
                    Take photo
                  </button>
                  <button type="button" className="hold-control" onClick={() => inputRef.current?.click()}>
                    Upload CSV
                  </button>
                  <button type="button" className="hold-control" onClick={() => setShowPaste(value => !value)}>
                    {showPaste ? "Hide paste box" : "Paste table"}
                  </button>
                </div>
                <small>Works with light or dark brokerage screens. The image stays on this device. If a list hides shares or average cost, open that holding and screenshot the detail page.</small>
                <input
                  ref={photoRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,image/*"
                  hidden
                  onChange={onFileChange}
                />
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={onFileChange}
                />
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  onChange={onFileChange}
                />
              </div>
              {showPaste && (
                <label className="hold-import-paste hold-import-panel-enter">
                  Paste ticker and shares rows
                  <textarea
                    value={pasteDraft}
                    rows={5}
                    placeholder={"Ticker\tShares\tAvg Price\tCurrency\tAccount\nAAPL\t10\t190\tUSD\tTFSA"}
                    onChange={event => setPasteDraft(event.target.value)}
                  />
                  <button
                    type="button"
                    className="hold-control hold-import-confirm"
                    disabled={!pasteDraft.trim()}
                    onClick={() => {
                      try { ingestPaste(pasteDraft); }
                      catch (err) { setError(err instanceof Error ? err.message : "Could not read that paste."); }
                    }}
                  >
                    Preview paste
                  </button>
                </label>
              )}
            </div>
          )}

          {busy && ocrStatus && (
            <div className="hold-import-ocr-busy">
              {screenshotPreview && (
                <img className="hold-import-shot" src={screenshotPreview} alt="Holdings screenshot being read" />
              )}
              <p className="hold-import-ocr-status" role="status">{ocrStatus}</p>
            </div>
          )}

          {parsed && needsMapping && (
            <section className="hold-import-mapping hold-import-panel-enter" aria-label="Column mapping">
              <p>
                Could not auto-detect ticker and shares for this layout
                ({brokerLabel(parsed.detected.broker)}). Map those two columns; everything else is optional.
              </p>
              <div className="hold-import-map-grid">
                {FIELDS.map(field => (
                  <label key={field.id}>
                    {field.label}{field.required ? " *" : ""}
                    <select
                      value={mapping[field.id] ?? ""}
                      onChange={event => updateMapping(field.id, event.target.value)}
                    >
                      <option value="">{EMPTY_OPTION}</option>
                      {parsed.headers.map(header => (
                        <option key={header} value={header}>{header}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <button type="button" className="hold-control" onClick={confirmMapping}>Use this mapping</button>
            </section>
          )}

          {hasPreview && (
            <div className="hold-import-preview hold-import-panel-enter">
              <div className="hold-import-toolbar">
                <p className="hold-import-summary">
                  <span>{source ? sourceLabel(source) : "Import"}</span>
                  {broker && (source === "csv" || source === "paste") ? <span>{brokerLabel(broker)}</span> : null}
                  {source === "screenshot" && screenshotBroker ? <span>{screenshotBrokerLabel(screenshotBroker)}</span> : null}
                  <span>{summary.imported} ready</span>
                  {summary.skipped ? <span>{summary.skipped} skipped</span> : null}
                  {summary.warned ? <span>{summary.warned} to review</span> : null}
                </p>
                <div className="hold-import-toolbar-controls">
                  <label className="hold-import-field">
                    Default account
                    <select value={defaultAccount} onChange={event => {
                      const value = event.target.value;
                      setDefaultAccount(value);
                      if ((source === "csv" || source === "paste") && parsed) applyCsvPreview(parsed, mapping, value);
                      else {
                        setRows(current => current.map(row => ({
                          ...row,
                          account: row.account === defaultAccount ? value : row.account,
                        })));
                      }
                    }}>
                      {accounts.map(account => <option key={account} value={account}>{account}</option>)}
                    </select>
                  </label>
                  <div className="hold-import-mode" role="group" aria-label="Existing holdings">
                    <button type="button" aria-pressed={mode === "merge"} onClick={() => setMode("merge")}>Merge</button>
                    <button type="button" aria-pressed={mode === "replace"} onClick={() => setMode("replace")}>Replace</button>
                  </div>
                </div>
              </div>

              {source === "screenshot" && (
                <div className="hold-import-shot-review">
                  {screenshotPreview && (
                    <img className="hold-import-shot" src={screenshotPreview} alt="Uploaded holdings screenshot" />
                  )}
                  <p className="hold-import-review-banner" role="note">
                    Screenshot draft: edit anything wrong before confirming. Average cost is filled from a labeled average, a labeled book value, or total value with all-time return.
                  </p>
                </div>
              )}

              <div className="hold-import-list" role="table" aria-label="Import preview">
                <div className="hold-import-list-head" role="row">
                  <span role="columnheader">Keep</span>
                  <span role="columnheader">Holding</span>
                  <span role="columnheader">Shares</span>
                  <span role="columnheader">Avg</span>
                  <span role="columnheader">CCY</span>
                  <span role="columnheader">Account</span>
                </div>
                {rows.map((row, index) => {
                  const badge = listingBadge(row);
                  const issues = rowIssues(row);
                  return (
                    <div
                      key={`${row.line}-${row.ticker}-${row.account}-${index}`}
                      className="hold-import-row"
                      role="row"
                      style={{ animationDelay: `${Math.min(index, 12) * 18}ms` }}
                      data-confidence={row.confidence || undefined}
                      data-skip={row.unsupported || undefined}
                    >
                      <div className="hold-import-row-main">
                        <label className="hold-import-keep">
                          <input
                            type="checkbox"
                            checked={row.selected && !row.unsupported}
                            disabled={row.unsupported || busy}
                            onChange={event => updateRow(index, { selected: event.target.checked })}
                            aria-label={`Import ${row.ticker}`}
                          />
                        </label>
                        <div className="hold-import-holding">
                          <span className="hold-import-logo" aria-hidden="true">
                            <BrandLogo tk={row.ticker || "?"} />
                          </span>
                          <div className="hold-import-holding-copy">
                            <div className="hold-import-ticker-line">
                              <input
                                className="hold-import-ticker"
                                value={row.ticker}
                                disabled={busy}
                                aria-label="Ticker"
                                onChange={event => updateRow(index, {
                                  ticker: event.target.value.toUpperCase(),
                                  unsupported: false,
                                  confidence: "high",
                                })}
                              />
                              {badge && <span className="hold-import-badge">{badge}</span>}
                            </div>
                            <small>{displayCompanyName(row.ticker) || "Unknown company"}</small>
                            {issues.length > 0 && (
                              <small className="hold-import-issue">{issues.join(" · ")}</small>
                            )}
                          </div>
                        </div>
                        <input
                          className="hold-import-shares"
                          type="text"
                          inputMode="decimal"
                          value={String(row.shares)}
                          disabled={busy}
                          aria-label="Shares"
                          onChange={event => {
                            const shares = Number(event.target.value);
                            updateRow(index, {
                              shares: Number.isFinite(shares) ? shares : row.shares,
                              unsupported: !(Number.isFinite(shares) && shares > 0),
                              confidence: "high",
                            });
                          }}
                        />
                        <input
                          className="hold-import-avg"
                          type="text"
                          inputMode="decimal"
                          value={row.avgCost ?? ""}
                          placeholder="Optional"
                          disabled={busy}
                          aria-label="Average price"
                          onChange={event => {
                            const raw = event.target.value.trim();
                            if (!raw) {
                              updateRow(index, { avgCost: null });
                              return;
                            }
                            const avgCost = Number(raw);
                            updateRow(index, { avgCost: Number.isFinite(avgCost) ? avgCost : row.avgCost });
                          }}
                        />
                        <select
                          className="hold-import-ccy"
                          value={row.currency ?? ""}
                          disabled={busy}
                          aria-label="Currency"
                          onChange={event => updateRow(index, {
                            currency: event.target.value === "USD" || event.target.value === "CAD"
                              ? event.target.value
                              : null,
                          })}
                        >
                          <option value="">{EMPTY_OPTION}</option>
                          <option value="USD">USD</option>
                          <option value="CAD">CAD</option>
                        </select>
                        <input
                          className="hold-import-account"
                          value={row.account}
                          disabled={busy}
                          aria-label="Account"
                          onChange={event => updateRow(index, { account: event.target.value || DEFAULT_ACCOUNT })}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {error && <p className="hold-form-message" role="alert">{error}</p>}

        <footer className="hold-import-footer">
          <div className="hold-import-footer-start">
            {source && (
              <button type="button" className="hold-control" disabled={busy || closing} onClick={() => reset()}>
                Choose another
              </button>
            )}
            {source === "screenshot" && hasPreview && (
              <label className="hold-import-review-check">
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={busy || closing}
                  onChange={event => setReviewed(event.target.checked)}
                />
                I reviewed every row
              </label>
            )}
          </div>
          <div className="hold-import-footer-actions">
            <button type="button" className="hold-control" disabled={busy || closing} onClick={() => requestClose()}>
              Cancel
            </button>
            <button
              type="button"
              className="hold-control hold-import-confirm"
              disabled={busy || closing || disabled || !confirmReady}
              onClick={() => void confirm()}
            >
              {busy && !ocrStatus ? "Importing…" : "Confirm import"}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
