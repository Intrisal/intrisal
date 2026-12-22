import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";

function rotateStocks(section: HTMLElement, lenis: Lenis) {
  const stage = section.querySelector<HTMLElement>(".reel-stage")!;
  const wheel = section.querySelector<HTMLElement>(".reel-wheel")!;
  const type = section.querySelector<HTMLElement>(".reel-type")!;
  const cards = [...section.querySelectorAll<HTMLElement>(".reel-stock")];
  const buttons = [...section.querySelectorAll<HTMLButtonElement>(".reel-picker button")];
  const step = 360 / cards.length;
  const last = cards.length - 1;
  let active = -1;

  section.toggleAttribute("data-spin", true);
  cards.forEach((card, i) => card.style.setProperty("--angle", i * step + "deg"));

  function render(progress: number) {
    const index = progress * last;
    // Ease gently through each face without accelerating sharply between stocks.
    const turn = index - Math.sin(2 * Math.PI * index) * 0.045;
    wheel.style.transform = `translateZ(calc(-1 * var(--radius))) rotateY(${-turn * step}deg)`;
    type.style.transform = `translate3d(${-5 - progress * 50}%,0,0)`;
    const front = Math.round(index);
    if (front === active) return;
    active = front;
    cards.forEach((card, i) => {
      card.inert = i !== front;
      card.toggleAttribute("data-front", i === front);
      buttons[i].setAttribute("aria-pressed", String(i === front));
    });
  }

  // Start the first trace when the chart enters the viewport, before the wheel turns.
  ScrollTrigger.create({
    trigger: section,
    start: "top 46%",
    once: true,
    onEnter: () => section.toggleAttribute("data-trace", true),
  });
  const reel = { progress: 0 };
  const trigger = gsap.to(reel, {
    progress: 1,
    ease: "none",
    onUpdate: () => render(reel.progress),
    scrollTrigger: {
      trigger: section,
      start: "top top",
      end: () => "+=" + (section.offsetHeight - stage.offsetHeight),
      scrub: 0.18,
    },
  }).scrollTrigger!;
  render(trigger.progress);

  // Let Lenis own both navigation and snapping so new wheel input can interrupt either.
  const position = (i: number) => trigger.start + (trigger.end - trigger.start) * i / last;
  let timer = 0;
  function settle() {
    const y = lenis.scroll;
    if (lenis.isTouching || lenis.isStopped || y <= trigger.start || y >= trigger.end) return;
    const nearest = Math.round((y - trigger.start) * last / (trigger.end - trigger.start));
    const target = position(nearest);
    if (Math.abs(target - y) < 1) return;
    lenis.scrollTo(target, { duration: 0.42, easing: t => t * t * (3 - 2 * t) });
  }
  const unsubscribe = lenis.on("scroll", () => {
    clearTimeout(timer);
    if (lenis.isScrolling === "smooth" || !trigger.isActive) return;
    timer = window.setTimeout(settle, lenis.isScrolling === "native" ? 150 : 60);
  });
  const events = new AbortController();
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => {
      clearTimeout(timer);
      lenis.scrollTo(position(i), { duration: 0.65 });
    }, { signal: events.signal });
  });

  return () => {
    unsubscribe();
    clearTimeout(timer);
    events.abort();
    section.removeAttribute("data-spin");
    section.removeAttribute("data-trace");
    wheel.style.removeProperty("transform");
    type.style.removeProperty("transform");
    cards.forEach(card => {
      card.inert = false;
      card.removeAttribute("data-front");
      card.style.removeProperty("--angle");
    });
  };
}

export function startLandingMotion(root: HTMLElement, lenis: Lenis) {
  gsap.registerPlugin(ScrollTrigger);
  const media = gsap.matchMedia(root);
  media.add({
    motion: "(prefers-reduced-motion: no-preference)",
    desktop: "(min-width: 961px)",
    riskMotion: "(min-height: 660px)",
    tall: "(min-height: 620px)",
  }, ({ conditions }) => {
    if (!conditions?.motion) return;
    const desktop = conditions.desktop;
    const select = gsap.utils.selector(root);
    const travel = desktop ? 54 : 22;
    const stopReel = conditions.tall ? rotateStocks(select(".signal-reel")[0], lenis) : undefined;

    function scene(trigger: Element, start = "top 98%", end = "clamp(top 67%)") {
      return gsap.timeline({
        defaults: { ease: "power2.out" },
        scrollTrigger: { trigger, start, end, invalidateOnRefresh: true, scrub: desktop ? 0.32 : true },
      });
    }

    const stage = select(".market-stage")[0];
    scene(stage, "top top", "top -48%")
      .to(".market-intro h1", { y: -travel, scale: 0.94, opacity: 0.2, ease: "none" });

    // Individual scale composes with the existing CSS wordmark/terminal entrance.
    scene(stage, "top top", "top -34%")
      .from(".research-window", { "--terminal-scale": desktop ? 0.91 : 0.97 });

    for (const section of select(".learn-preview")) {
      scene(section, "top 99%", "top 52%").fromTo(section, {
        clipPath: desktop ? "inset(0% 6% round 52px)" : "inset(0% 3% round 24px)",
      }, {
        clipPath: "inset(0% 0% round 0px)", ease: "power1.inOut",
      });
    }

    for (const heading of select(".company-research .research-inner h2, .market-features h2, .learn-preview h2, .market-close h2")) {
      scene(heading).fromTo(heading, {
        y: travel, opacity: 0.25, clipPath: "inset(-10% -5% 95% -5%)",
      }, {
        y: 0, opacity: 1, clipPath: "inset(-10% -5% -15% -5%)",
      });
    }

    // Separate triggers let each part enter on narrow screens where the chart sits below the stats.
    function revealOnce(selector: string) {
      return gsap.timeline({
        defaults: { ease: "power3.out", duration: 0.6, clearProps: "transform,opacity,clipPath" },
        scrollTrigger: { trigger: select(selector)[0], start: "top 92%", once: true },
      });
    }

    revealOnce(".signal-replay .research-kicker")
      .from(".signal-replay .research-kicker", { opacity: 0, y: 12 })
      .fromTo(".signal-replay h2", { y: travel / 2, opacity: 0, clipPath: "inset(-10% -5% 100% -5%)" },
        { y: 0, opacity: 1, clipPath: "inset(-10% -5% -15% -5%)" }, 0.08);

    revealOnce(".benchmark-stat")
      .from(".benchmark-stat p:first-child", { y: 20, opacity: 0 })
      .from(".benchmark-stat strong", { scale: 0.88, transformOrigin: "left bottom" }, 0)
      .from(".benchmark-dots i", { scale: 0.1, opacity: 0, duration: 0.32, stagger: { amount: 0.45 } }, 0.15)
      .from(".benchmark-stat p:last-of-type, .benchmark-stat small", { y: 10, opacity: 0, stagger: 0.08 }, 0.38);

    revealOnce(".replay-controls")
      .from(".replay-controls", { y: 14, opacity: 0 })
      .from(".replay-totals > div", { y: 18, opacity: 0, stagger: 0.1 }, 0.12);

    revealOnce(".replay-plot")
      .from(".replay-plot small", { opacity: 0, stagger: 0.035, duration: 0.32 })
      .fromTo(".replay-plot svg", { clipPath: "inset(0 100% 0 0)" },
        { clipPath: "inset(0 0% 0 0)", ease: "power2.inOut", duration: 0.85 }, 0.08)
      .from(".replay-endpoint", { scale: 0, opacity: 0, duration: 0.28, ease: "back.out(1.6)" }, 0.87)
      .from(".replay-summary", { y: 10, opacity: 0 }, 0.65);

    for (const group of select(".kpi-lab, .tool-index, .lesson-totals")) {
      const items = group.querySelectorAll(":scope > button, :scope > div:not(.example-kpi-plot)");
      if (items.length) scene(group).from(items, {
        y: travel * 0.65, opacity: 0.3, stagger: { amount: 0.22 },
      });
    }

    // Move the shared frame so switching tools keeps the same scroll position.
    scene(select(".tool-stage")[0], "top 99%", "top 62%")
      .from(".tool-stage", { scale: desktop ? 0.94 : 0.98, y: travel, transformOrigin: "50% 0%" });

    // Let each demo settle independently of scroll speed, even on a short swipe.
    for (const demo of select(".example-kpi-plot, .company-financials article")) {
      gsap.from(demo, {
        y: travel * 0.5, opacity: 0.25, duration: 0.46, ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: { trigger: demo, start: "top 96%", once: true },
      });
    }
    if (conditions.riskMotion) {
      const risk = select(".risk-profiles")[0];
      const drift = scene(risk, "top bottom", "bottom top");
      for (const tile of select(".risk-tile")) {
        const depth = tile.classList.contains("risk-art") ? 1 : tile.classList.contains("risk-stat") ? 0.65 : 0.4;
        const distance = () => window.innerHeight * (desktop ? 0.28 : 0.08) * depth;
        drift.fromTo(tile, { y: distance }, {
          y: () => -distance(), duration: 1, ease: "none",
        }, 0);
      }
      scene(risk, "top 50%", "bottom 50%")
        .from(".risk-copy", { y: 28, opacity: 0, duration: 0.28 })
        .to(".risk-copy", { y: -24, opacity: 0, duration: 0.23, ease: "power1.in" }, 0.77);
    }

    // Reveal the actual series from left to right without changing data heights.
    // Complete on first pass so revisiting or editing a chart always shows all data.
    for (const plot of select(".lesson-bars")) {
      const marks = plot.querySelectorAll(":scope > div, :scope > svg");
      gsap.fromTo(marks, {
        clipPath: "inset(0% 100% 0% 0%)",
      }, {
        clipPath: "inset(0% 0% 0% 0%)", clearProps: "clipPath",
        stagger: { amount: marks.length > 1 ? 0.85 : 0 },
        duration: marks.length > 1 ? 0.16 : 1,
        ease: "none",
        scrollTrigger: {
          trigger: plot, start: "top 99%", end: "top 68%", scrub: true, once: true,
        },
      });
    }

    scene(select(".market-close")[0], "top 100%", "clamp(top 45%)")
      .from(".closing-trace path", { strokeDashoffset: 1, stagger: 0.05, ease: "power1.inOut" })
      .from(".market-close .market-actions", { y: travel / 2, opacity: 0.45 }, 0.25);

    // Tab changes and expanded explanations move downstream triggers.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => ScrollTrigger.refresh());
    });
    observer.observe(root.querySelector("main")!);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      stopReel?.();
    };
  });
  return () => media.revert();
}
