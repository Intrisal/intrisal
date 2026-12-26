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
  hedgedHoldingTickers,
  holdingAvailabilityMessage,
  holdingSymbol,
  isCoveredHoldingTicker,
  loadSavedColumnMapping,
  mappingComplete,
  looksLikeHoldingsPaste,
  markHedgedHoldings,
  normalizeParsedCsv,
  parseHoldingsCsv,
  parseHoldingsPaste,
  previewRowsToPositions,
  recognizeHoldingsScreenshot,
  reclassifyHoldingCoverage,
  saveColumnMapping,
  screenshotBrokerLabel,
  setPlatformHoldingTickers,
  setPricedHoldingTickers,
  summarizeImport,
  unavailableHoldingsMessage,
  HEDGED_HOLDING,
  UNAVAILABLE_HOLDING,
  UNRECOGNIZABLE_HOLDING,
  warmHoldingsOcr,
  type ColumnMapping,
  type DetectedFormat,
  type ImportField,
  type ImportPreviewRow,
  type ImportSource,
  type ParsedCsv,
} from "@/lib/holdingsImport";
import { displayCompanyName } from "@/lib/market";

let platformTickersReady: Promise<void> | null = null;

function loadPlatformHoldingTickers() {
  platformTickersReady ??= Promise.all([
    fetch("/api/stock/search?directory=1"),
    fetch("/api/stock/search?priced=1"),
  ])
    .then(async ([directoryResponse, pricedResponse]) => {
      if (!pricedResponse.ok) return;
      const priced = await pricedResponse.json() as string[];
      setPricedHoldingTickers(priced);
      if (!directoryResponse.ok) return;
      const rows = await directoryResponse.json() as [string, string][];
      const pricedSet = new Set(priced);
      setPlatformHoldingTickers(rows.map(([ticker]) => ticker).filter(ticker => pricedSet.has(ticker)));
    })
    .catch(() => {});
  return platformTickersReady;
}

async function loadHedgeContext(rows: ImportPreviewRow[]) {
  const symbols = [...new Set(rows.filter(row => row.currency === "CAD" && row.ticker).map(row => row.ticker))].slice(0, 60);
  if (!symbols.length) return {};
  try {
    const [quotesResponse, fxResponse] = await Promise.all([
      fetch(`/api/market/quotes?symbols=${encodeURIComponent(symbols.join(","))}`),
      fetch("/api/market/usd-cad"),
    ]);
    const quotesBody = quotesResponse.ok
      ? await quotesResponse.json() as { quotes?: Record<string, { price?: number }> }
      : null;
    const fxBody = fxResponse.ok ? await fxResponse.json() as { cadPerUsd?: number } : null;
    const quotes = Object.fromEntries(
      Object.entries(quotesBody?.quotes ?? {})
        .map(([ticker, quote]) => [ticker, quote.price])
        .filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0),
    );
    return {
      quotes,
      cadPerUsd: typeof fxBody?.cadPerUsd === "number" ? fxBody.cadPerUsd : null,
    };
  } catch {
    return {};
  }
}

function classifyImportRows(rows: ImportPreviewRow[], hedge: { broker?: string | null; quotes?: Record<string, number>; cadPerUsd?: number | null } = {}) {
  return markHedgedHoldings(rows.map(row => reclassifyHoldingCoverage(row)), hedge);
}

const FIELDS: { id: ImportField; label: string; required?: boolean }[] = [
  { id: "ticker", label: "Ticker", required: true },
  { id: "shares", label: "Shares", required: true },
  { id: "avgCost", label: "Avg price" },
  { id: "currency", label: "Currency" },
  { id: "marketPrice", label: "Market price" },
  { id: "marketValue", label: "Market value" },
];

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "image/heif"]);
const EMPTY_OPTION = "None";

function holdingsReadCopy(status: string) {
  const value = status.toLowerCase();
  if (value.includes("done")) return "Opening the review";
  if (value.includes("prepar")) return "Preparing the screenshot";
  if (value.includes("holding")) return "Finding tickers and share counts";
  if (value.includes("text") || value.includes("recogniz")) return "Reading the screenshot";
  return "Getting the reader ready";
}

type Props = {
  existing: HoldingPosition[];
  disabled?: boolean;
  intent?: "csv" | "screenshot" | null;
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

export function HoldingsImportDialog({ existing, disabled, intent = null, onClose, onConfirm }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const previewUrl = useRef<string | null>(null);
  const closeTimer = useRef<number | null>(null);
  const hedgeContext = useRef<{ broker?: string | null; quotes?: Record<string, number>; cadPerUsd?: number | null }>({});
  const exitAction = useRef<(() => void) | null>(null);
  const [closing, setClosing] = useState(false);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [needsMapping, setNeedsMapping] = useState(false);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [mode, setMode] = useState<ImportMode>("merge");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState("");
  const [ocrProgress, setOcrProgress] = useState(0);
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
    void loadPlatformHoldingTickers().then(() => {
      setRows(current => classifyImportRows(current, hedgeContext.current));
    });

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
    hedgeContext.current = {};
    setMode("merge");
    setError("");
    setBusy(false);
    setOcrStatus("");
    setOcrProgress(0);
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

  function applyCsvPreview(nextParsed: ParsedCsv, nextMapping: ColumnMapping) {
    const preview = normalizeParsedCsv(nextParsed, nextMapping, existing, DEFAULT_ACCOUNT);
    const brokerId = nextParsed.detected.broker;
    hedgeContext.current = { broker: brokerId };
    setRows(classifyImportRows(preview.rows, hedgeContext.current));
    void Promise.all([loadPlatformHoldingTickers(), loadHedgeContext(preview.rows)]).then(([, hedge]) => {
      hedgeContext.current = { ...hedge, broker: brokerId };
      setRows(current => classifyImportRows(current, hedgeContext.current));
    });
    setError("");
    setReviewed(false);
  }

  function applyScreenshotRows(extracted: ImportPreviewRow[], brokerId?: string | null) {
    hedgeContext.current = { broker: brokerId };
    setRows(classifyImportRows(extracted, hedgeContext.current));
    void Promise.all([loadPlatformHoldingTickers(), loadHedgeContext(extracted)]).then(([, hedge]) => {
      hedgeContext.current = { ...hedge, broker: brokerId };
      setRows(current => classifyImportRows(current, hedgeContext.current));
    });
    setError("");
    setReviewed(false);
  }

  function ingestTabular(next: ParsedCsv, nextSource: "csv" | "paste") {
    void loadPlatformHoldingTickers();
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
    await loadPlatformHoldingTickers();
    ingestTabular(parseHoldingsCsv(await file.text()), "csv");
  }

  function ingestPaste(text: string) {
    ingestTabular(parseHoldingsPaste(text), "paste");
  }

  async function ingestScreenshot(file: File) {
    setBusy(true);
    setOcrStatus("Preparing the screenshot");
    setOcrProgress(0.06);
    setSource("screenshot");
    setParsed(null);
    setNeedsMapping(false);
    setBroker("custom");
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = URL.createObjectURL(file);
    setScreenshotPreview(previewUrl.current);
    const readStarted = Date.now();
    try {
      await loadPlatformHoldingTickers();
      const result = await recognizeHoldingsScreenshot(file, {
        defaultAccount: DEFAULT_ACCOUNT,
        onProgress: update => {
          setOcrStatus(holdingsReadCopy(update.status));
          setOcrProgress(current => Math.max(current, Math.min(0.96, update.progress || 0)));
        },
      });
      const preview = buildImportPreview(result.rows, existing, { broker: result.brokerId });
      setOcrStatus("Opening the review");
      setOcrProgress(1);
      const remain = 640 - (Date.now() - readStarted);
      if (remain > 0) await new Promise(resolve => window.setTimeout(resolve, remain));
      applyScreenshotRows(preview.rows, result.brokerId);
      setScreenshotBroker(result.brokerId);
      setOcrStatus("");
      setOcrProgress(0);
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
      if (intent === "csv" && !isCsv) setError("Choose a CSV file.");
      else if (intent === "screenshot" && !isImage) setError("Choose a holdings screenshot (PNG, JPG, or WebP).");
      else if (isCsv) await ingestCsv(file);
      else if (isImage) await ingestScreenshot(file);
      else setError("Choose a CSV file or a holdings screenshot (PNG, JPG, or WebP).");
    } catch (err) {
      setParsed(null);
      setRows([]);
      setSource(null);
      setError(err instanceof Error ? err.message : "Could not read that file.");
      setBusy(false);
      setOcrStatus("");
      setOcrProgress(0);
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
    if (image && intent !== "csv") {
      event.preventDefault();
      void ingestFile(image);
      return;
    }
    if (intent === "screenshot") return;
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

  const unavailableTickers = rows
    .filter(row => holdingAvailabilityMessage(row) === UNAVAILABLE_HOLDING)
    .map(row => row.ticker);
  const hedgedTickers = hedgedHoldingTickers(rows);
  const reviewRows = rows.filter(row => {
    const availability = holdingAvailabilityMessage(row);
    return availability !== HEDGED_HOLDING && availability !== UNAVAILABLE_HOLDING;
  });
  const unavailableMessage = unavailableHoldingsMessage(unavailableTickers);
  const summary = summarizeImport(reviewRows);
  const hasPreview = (reviewRows.length > 0 || unavailableTickers.length > 0 || hedgedTickers.length > 0) && !needsMapping;
  const screenshotBrokerName = screenshotBroker && screenshotBroker !== "generic"
    ? screenshotBrokerLabel(screenshotBroker)
    : "";
  const csvBrokerName = broker && (broker === "wealthsimple" || broker === "questrade")
    ? brokerLabel(broker)
    : "";
  const summaryTitle = source === "screenshot"
    ? (screenshotBrokerName ? `${screenshotBrokerName} screenshot` : "Screenshot")
    : source === "paste"
      ? (csvBrokerName ? `${csvBrokerName} copied table` : "Copied table")
      : source === "csv"
        ? (csvBrokerName ? `${csvBrokerName} CSV` : "CSV")
        : "Import";
  const summaryDetail = [
    `${summary.imported} ready`,
    summary.skipped ? `${summary.skipped} skipped` : "",
    summary.warned ? `${summary.warned} to review` : "",
  ].filter(Boolean).join(", ");
  const confirmReady = hasPreview
    && reviewRows.some(r => r.selected && !r.unsupported)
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
    const availability = holdingAvailabilityMessage(row);
    return [
      row.identicalExisting ? "Matches existing" : "",
      row.confidence === "low" && !availability ? "Low confidence" : "",
      row.confidence === "medium" && !availability ? "Review quantity" : "",
      ...row.warnings.filter(w =>
        !/confidence|screenshot OCR|verify before|Canadian|CDR|Cboe|Unavailable|Unrecognizable|Hedged|Average cost calculated|Average cost read from the holdings table/i.test(w),
      ),
    ].filter(Boolean).slice(0, 2);
  }

  function coveragePatch(row: ImportPreviewRow, ticker: string, shares = row.shares) {
    const id = ticker.trim().toUpperCase();
    const recognized = Boolean(holdingSymbol(id));
    const covered = Boolean(id && isCoveredHoldingTicker(id));
    const warnings = row.warnings.filter(warning => warning !== UNAVAILABLE_HOLDING && warning !== UNRECOGNIZABLE_HOLDING && warning !== HEDGED_HOLDING);
    if (!recognized) warnings.push(UNRECOGNIZABLE_HOLDING);
    else if (!covered) warnings.push(UNAVAILABLE_HOLDING);
    const blocked = !covered || !(shares > 0);
    return {
      ticker: id,
      warnings,
      unsupported: blocked,
      selected: !blocked && row.selected,
    };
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
            <p>{intent === "csv" ? "Upload a CSV of your holdings."
              : intent === "screenshot" ? "Upload a screenshot of your holdings. The image stays on this device."
              : "Upload a holdings screenshot, take a photo, paste an image, or import a CSV."}</p>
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
                <p>{intent === "csv" ? "Drop a CSV, or choose a file from this device"
                  : "Drop a holdings screenshot, or choose a photo from this device"}</p>
                <div className="hold-import-path-actions">
                  {intent !== "csv" && <button type="button" className="hold-control hold-import-primary-action" onClick={() => photoRef.current?.click()}>
                    Upload screenshot
                  </button>}
                  {intent !== "csv" && <button type="button" className="hold-control" onClick={() => cameraRef.current?.click()}>
                    Take photo
                  </button>}
                  {intent !== "screenshot" && <button type="button" className={`hold-control${intent === "csv" ? " hold-import-primary-action" : ""}`} onClick={() => inputRef.current?.click()}>
                    Upload CSV
                  </button>}
                  {intent !== "screenshot" && <button type="button" className="hold-control" onClick={() => setShowPaste(value => !value)}>
                    {showPaste ? "Hide paste box" : "Paste table"}
                  </button>}
                </div>
                <small>{intent === "csv" ? "Use a table with ticker and shares. You can review every row before it is saved."
                  : "Works with light or dark brokerage screens. The image stays on this device. If a list hides shares or average cost, open that holding and screenshot the detail page."}</small>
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
                    placeholder={"Ticker\tShares\tAvg Price\tCurrency\nAAPL\t10\t190\tUSD"}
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

          {busy && source === "screenshot" && (
            <div className="hold-import-ocr-busy" role="status" aria-live="polite">
              <div className="hold-import-scan">
                {screenshotPreview && (
                  <img className="hold-import-shot" src={screenshotPreview} alt="Holdings screenshot being read" />
                )}
                <span className="hold-import-scan-line" aria-hidden="true" />
              </div>
              <div className="hold-import-ocr-copy">
                <strong>Reading your holdings</strong>
                <small>{ocrStatus || "Preparing the screenshot"}</small>
              </div>
              <div className="hold-import-ocr-meter" aria-hidden="true">
                <span style={{ width: `${Math.max(8, Math.round(ocrProgress * 100))}%` }} />
              </div>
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
                  <strong>{summaryTitle}</strong>
                  <span>{summaryDetail}</span>
                </p>
                <div className="hold-import-toolbar-controls">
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
                  <p className="hold-import-review-banner" role="note">Check the rows before confirming.</p>
                </div>
              )}

              {unavailableMessage && (
                <p className="hold-import-unavailable" role="status">{unavailableMessage}</p>
              )}

              <div className="hold-import-list" role="table" aria-label="Import preview">
                <div className="hold-import-list-head" role="row">
                  <span role="columnheader">Keep</span>
                  <span role="columnheader">Holding</span>
                  <span role="columnheader">Shares</span>
                  <span role="columnheader">Avg</span>
                  <span role="columnheader">CCY</span>
                </div>
                {reviewRows.map(row => {
                  const index = rows.indexOf(row);
                  const badge = listingBadge(row);
                  const issues = rowIssues(row);
                  const availability = holdingAvailabilityMessage(row);
                  return (
                    <div
                      key={`${row.line}-${row.ticker}-${index}`}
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
                            aria-label={`Import ${row.ticker || "holding"}`}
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
                                  ...coveragePatch(row, event.target.value),
                                  confidence: "high",
                                })}
                              />
                            </div>
                            <div className="hold-import-holding-meta">
                              <small>{availability || displayCompanyName(row.ticker) || "Unknown company"}</small>
                              {badge && <span className="hold-import-badge">{badge}</span>}
                            </div>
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
                            const nextShares = Number.isFinite(shares) ? shares : row.shares;
                            updateRow(index, {
                              shares: nextShares,
                              ...coveragePatch(row, row.ticker, nextShares),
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
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {error && <p className="hold-form-message" role="alert">{error}</p>}

        {!(busy && source === "screenshot") && <footer className="hold-import-footer">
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
                  required
                  disabled={busy || closing}
                  onChange={event => setReviewed(event.target.checked)}
                />
                <span>I reviewed every row<span className="hold-import-required" aria-hidden="true">*</span></span>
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
        </footer>}
      </div>
    </dialog>
  );
}
