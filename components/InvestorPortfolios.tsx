import { useEffect, useRef, useState } from "react";
import { PortfolioReturn, FundHistory, HouseView, HoldingsView, household, portfolio, quarter, type Profile, type Report } from "./DisclosureHistory";
import { BrandLogo } from "./BrandLogo";

const percent = (value: number) => value < 0.005 ? "<0.01%" : value.toFixed(2) + "%";
const pershing = "0002026053";
const scion = "0001649339";

function directory(managers: Profile[], disclosures: { history: Record<string, Report[]>; house: Parameters<typeof household>[0][] }) {
  const ackman = disclosures.history["2026053"];
  const profiles = managers.map(manager => {
    if (manager.cik !== pershing) return manager;
    const matches = manager.periodEnd === ackman[0].date && manager.filedAt === ackman[0].filed;
    return { ...manager, person: "Bill Ackman", reports: matches ? ackman : undefined };
  });
  const reports = disclosures.history["1649339"];
  const latest = reports[0];
  const featured: Profile[] = [{
    cik: scion, person: "Michael Burry", name: "Scion Asset Management", reports,
    periodEnd: latest.date, filedAt: latest.filed, url: latest.url, holdings: portfolio(latest),
  }];
  featured.push(...disclosures.house.map(household));
  profiles.splice(2, 0, ...featured);
  return profiles;
}

type ReturnView = {
  cik: string; query: string; quarter: number; search: string; slice?: number;
  dialogTop: number; listTop: number; pageTop: number;
};

let lastManagers: Profile[] | undefined;

function PortfolioCard({ manager, open }: { manager: Profile; open: () => void }) {
  const top = manager.holdings.slice(0, 3);
  const concentration = top.reduce((sum, position) => sum + position.weight, 0);
  const initials = (manager.person ?? manager.name).split(/\s+/).slice(0, 2).map(word => word[0]).join("");
  return (
    <button type="button" className="manager-card" onClick={open} aria-haspopup="dialog">
      <span className="manager-name">
        <span className="manager-mark" aria-hidden="true">{initials}</span>
        <span><strong>{manager.person ?? manager.name}</strong>
          <small>{manager.person && manager.name + " · "}{manager.member ? "Estimated household stocks" :
            (manager.cik === scion ? "Historical · " : "") + quarter(manager.periodEnd)}
            {!manager.person && " · " + manager.holdings.length + " positions"}</small>
        </span>
        <span aria-hidden="true">↗</span>
      </span>
      <span className="manager-caption">Top holdings <span>Weight</span></span>
      {top.map(({ ticker, name, weight }, i) => (
        <span className="manager-position" key={i}>
          <span className="manager-logo">{ticker ? <BrandLogo tk={ticker} /> : i + 1}</span>
          <span>{name}</span><b>{percent(weight)}</b>
        </span>
      ))}
      <span className="manager-total">
        <span>Top {top.length} combined <b>{percent(concentration)}</b></span>
        <span className="manager-bar">{top.map((item, i) => <i key={i} style={{ width: item.weight + "%" }} />)}</span>
      </span>
    </button>
  );
}

export function InvestorPortfolios({ expanded, onExpand, onSelect }: {
  expanded: boolean; onExpand: () => void; onSelect: (ticker: string) => void;
}) {
  const [managers, setManagers] = useState<Profile[] | null | undefined>(() => lastManagers);
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState<ReturnView | undefined>(() =>
    typeof window === "undefined" ? undefined : window.history.state?.portfolioReturn);
  const [query, setQuery] = useState(saved?.query ?? "");
  const [selected, setSelected] = useState<Profile>();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/invest/peer-portfolios?disclosures", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Portfolios unavailable");
        const data: { managers: Profile[]; disclosures: Parameters<typeof directory>[1] } = await response.json();
        for (const manager of data.managers) manager.holdings.sort((a, b) => b.weight - a.weight);
        if (controller.signal.aborted) return;
        data.managers = directory(data.managers, data.disclosures);
        if (data.managers.length) {
          lastManagers = data.managers;
          setManagers(data.managers);
        } else {
          setManagers(current => current ?? null);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setManagers(current => current ?? null); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    if (saved && !selected && managers) setSelected(managers.find(manager => manager.cik === saved.cik));
  }, [saved, selected, managers]);

  useEffect(() => {
    const modal = dialog.current;
    if (!selected || !modal) return;
    modal.showModal();
    if (!saved) return;
    const frame = requestAnimationFrame(() => {
      modal.scrollTop = saved.dialogTop;
      const list = modal.querySelector(".positions");
      if (list) list.scrollTop = saved.listTop;
      document.querySelector("main.center")?.scrollTo({ top: saved.pageTop, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, saved]);

  async function closePortfolio() {
    const modal = dialog.current;
    if (!modal?.open || modal.hasAttribute("data-closing")) return;
    modal.setAttribute("data-closing", "");
    await Promise.allSettled(modal.getAnimations().map(animation => animation.finished));
    modal.close();
    modal.removeAttribute("data-closing");
  }

  function openStock(ticker: string) {
    const modal = dialog.current;
    if (modal && selected) {
      const slice = modal.querySelector<HTMLElement>(".portfolio-mix")?.dataset.slice;
      const portfolioReturn: ReturnView = {
        cik: selected.cik, query,
        quarter: modal.querySelector("select")?.selectedIndex ?? 0,
        search: modal.querySelector("input")?.value ?? "",
        slice: slice == null ? undefined : Number(slice),
        dialogTop: modal.scrollTop,
        listTop: modal.querySelector(".positions")?.scrollTop ?? 0,
        pageTop: document.querySelector("main.center")?.scrollTop ?? 0,
      };
      window.history.replaceState({ portfolioReturn }, "");
      modal.close();
    }
    onSelect(ticker);
  }

  const [suggest, setSuggest] = useState(false);
  const [active, setActive] = useState(-1);
  const term = query.trim().toLowerCase();
  const names = new Set(managers?.flatMap(m => [m.person, m.name]));
  const suggestions = new Set<string>();
  const shown = expanded ? managers?.filter(manager => {
    if (!term) return true;
    const matches = [manager.person, manager.name,
      ...manager.holdings.flatMap(h => [h.ticker, h.name]),
      ...(manager.reports?.flatMap(r => r.positions.flatMap(p => [p.ticker, p.name])) ?? [])]
      .filter((value): value is string => !!value && value.toLowerCase().includes(term));
    matches.forEach(value => suggestions.add(value));
    return matches.length > 0;
  }) : managers?.slice(0, 3);
  const options = [...suggestions].sort((a, b) =>
    Number(names.has(b)) - Number(names.has(a)) ||
    Number(b.toLowerCase().startsWith(term)) - Number(a.toLowerCase().startsWith(term))).slice(0, 6);
  const open = suggest && options.length > 0;
  function choose(value: string) {
    setQuery(value);
    setSuggest(false);
    setActive(-1);
  }

  return (
    <section className="manager-directory" data-expanded={expanded}>
      <header>
        <div>
          <h2 className="workspace-title">Investor Portfolios {managers && <small>{managers.length} tracked</small>}</h2>
        </div>
        {expanded ? <div className="profile-search">
          <input type="search" role="combobox" aria-label="Search managers or holdings" autoComplete="off"
            placeholder="Search people, funds or holdings" aria-expanded={open} aria-controls="profile-options"
            aria-autocomplete="list" aria-activedescendant={open && options[active] ? "suggest-" + active : undefined}
            value={query} onFocus={() => setSuggest(true)} onBlur={() => setSuggest(false)}
            onChange={event => { setQuery(event.target.value); setSuggest(true); setActive(-1); }}
            onKeyDown={event => {
              if (event.key === "Escape" && open) { event.preventDefault(); setSuggest(false); }
              if (event.key === "Enter" && open) choose(options[active] ?? query);
              if (options.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                event.preventDefault();
                setSuggest(true);
                setActive(event.key === "ArrowDown" ? (active + 1) % options.length :
                  active <= 0 ? options.length - 1 : active - 1);
              }
            }} />
          {open && <div role="listbox" id="profile-options">{options.map((value, i) =>
            <button type="button" key={value} role="option" id={"suggest-" + i} aria-selected={active === i}
              tabIndex={-1} onMouseDown={event => event.preventDefault()} onClick={() => choose(value)}>{value}</button>)}</div>}
        </div>
          : managers && <button type="button" className="manager-view-all" onClick={onExpand}>View all portfolios <span aria-hidden="true">→</span></button>}
      </header>
      {managers === undefined && <p role="status">Loading portfolios…</p>}
      {managers === null && <p role="alert">Portfolios are unavailable. <button type="button" className="manager-link"
        onClick={() => { setManagers(undefined); setRetry(value => value + 1); }}>Try again</button></p>}
      {shown?.length === 0 && <p role="status">No matching portfolios.</p>}
      <div className="manager-grid" key={String(expanded)}>
        {shown?.map(manager => <PortfolioCard key={manager.cik} manager={manager} open={() => setSelected(manager)} />)}
      </div>
      <dialog ref={dialog} className="research-detail" aria-labelledby="manager-title"
        onCancel={event => { event.preventDefault(); void closePortfolio(); }}
        onClose={() => {
          if (window.location.pathname === "/research" && window.history.state?.portfolioReturn) {
            window.history.replaceState(null, "");
          }
          setSaved(undefined);
          setSelected(undefined);
        }} onClick={event => { if (event.target === dialog.current) void closePortfolio(); }}>
        {selected && <PortfolioReturn.Provider value={saved ?? null}><div>
          <header>
            <span className="profile-monogram" aria-hidden="true">{(selected.person ?? selected.name).split(/\s+/).slice(0, 2).map(word => word[0]).join("")}</span>
            <div><h2 id="manager-title">{selected.person ?? selected.name}</h2>
              {selected.reports || selected.member ? <p>{selected.name}{selected.cik === scion && " · Historical"}</p> :
              <p>{quarter(selected.periodEnd)}</p>}
            </div>
            <button type="button" className="strong-buys-watch" aria-label="Close portfolio" onClick={closePortfolio}>×</button>
          </header>
          {selected.member
            ? <HouseView member={selected.member} holdings={selected.holdings} onSelect={openStock} />
            : selected.reports
              ? <FundHistory reports={selected.reports} onSelect={openStock} />
              : <HoldingsView holdings={selected.holdings} onSelect={openStock} />}
        </div></PortfolioReturn.Provider>}
      </dialog>
    </section>
  );
}
