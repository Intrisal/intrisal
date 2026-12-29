"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { learnDecks, type LearnDeck, type LearnLessonId } from "@/lib/learnDecks";
import { lessonCheck } from "@/lib/learnChecks";
import { lessons, localDay, practiceStreak, readProgress, recordCheck, type LearnProgress } from "@/lib/learnProgress";
import { LearnCoverArt } from "./LearnCoverArt";
import { LearnLessonDemo } from "./LearnLessonDemo";
import styles from "./LearnFlashcards.module.css";
import { investorStyles, LearnInvestorSetup, readInvestorStyle, type InvestorStyle } from "./LearnInvestorSetup";

const ranks = ["Explorer", "Researcher", "Analyst", "Strategist", "Course graduate"];

export function LearnFlashcards({ ownerId }: { ownerId?: string }) {
  const key = ownerId ? "intrisal.learn.v1." + ownerId : null;
  const [progress, setProgress] = useState(() => readProgress(key));
  const styleKey = key ? key + ".investor-style" : null;
  const [investorStyle, setInvestorStyle] = useState<InvestorStyle | null>(null);
  const [setupOpen, setSetupOpen] = useState<boolean | null>(styleKey ? null : false);
  const setupTrigger = useRef<HTMLButtonElement>(null);
  const restoreSetupFocus = useRef(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lessonId, setLessonId] = useState<LearnLessonId | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<"all" | LearnDeck["id"]>("all");
  const [choice, setChoice] = useState<number | null>(null);
  const [earned, setEarned] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const returnTo = useRef<string | null>(null);
  const currentStep = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const quiz = useRef<HTMLElement>(null);
  const done = (id: LearnLessonId) => progress.completed[id] !== undefined;
  const count = Object.keys(progress.completed).length;
  const percent = Math.round(count / lessons.length * 100);
  const finished = count === lessons.length;
  const today = localDay();
  const daily = progress.daily?.day === today ? progress.daily.ids.length : 0;
  const practiceNext = finished && lessons.find(card => !daily || !progress.daily?.ids.includes(card.id));
  const deckCount = learnDecks.filter(deck => deck.cards.every(card => done(card.id))).length;
  const next = lessons.find(card => card.id === progress.resume && !done(card.id))
    ?? (investorStyle
      ? lessons.find(card => card.id === investorStyles[investorStyle].lesson && !done(card.id))
      : undefined)
    ?? lessons.find(card => !done(card.id));
  const streak = practiceStreak(progress, today);

  useEffect(() => {
    if (!key || !styleKey) return;
    const saved = readInvestorStyle(styleKey);
    const existing = readProgress(key);
    setInvestorStyle(saved);
    setSetupOpen(!saved && !existing.resume && Object.keys(existing.completed).length === 0);
  }, [key, styleKey]);

  useEffect(() => {
    if (!setupOpen && restoreSetupFocus.current) {
      restoreSetupFocus.current = false;
      setupTrigger.current?.focus({ preventScroll: true });
    }
  }, [setupOpen]);

  function closeInvestorSetup(value: InvestorStyle) {
    setInvestorStyle(value);
    if (styleKey) {
      try {
        localStorage.setItem(styleKey, value);
      } catch {
        setSaveFailed(true);
      }
    }
    restoreSetupFocus.current = true;
    setSetupOpen(false);
  }

  useEffect(() => {
    if (!key) return;
    function sync(event: StorageEvent) {
      if (event.key === key) setProgress(readProgress(key));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  useEffect(() => {
    if (lessonId) {
      currentStep.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
      window.scrollTo({ top: 0, behavior: "instant" });
      heading.current?.focus({ preventScroll: true });
    } else if (returnTo.current) {
      (document.getElementById(returnTo.current) ?? document.getElementById("learn-start"))?.focus();
      returnTo.current = null;
    }
  }, [lessonId]);

  function save(value: LearnProgress) {
    setProgress(value);
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

  function openLesson(id: LearnLessonId, review = false) {
    if (!lessonId) returnTo.current = document.activeElement?.id || "learn-start";
    setChoice(null);
    setEarned(false);
    setReviewing(review);
    setLessonId(id);
    if (!done(id) && !review) save({ ...progress, resume: id });
  }

  const warning = saveFailed && <p role="alert">Browser storage is unavailable. Progress is temporary.</p>;
  const deck = learnDecks.find(group => group.cards.some(card => card.id === lessonId));
  if (deck && lessonId) {
    const position = deck.cards.findIndex(card => card.id === lessonId);
    const item = deck.cards[position];
    const [title, , hue] = item.cover;
    const check = lessonCheck(item);
    const passed = choice === check.correct;
    const deckDone = deck.cards.filter(card => done(card.id)).length;
    const reviewNext = reviewing ? progress.review[0] : undefined;
    const destination = reviewNext ?? next?.id ?? (!earned && practiceNext ? practiceNext.id : undefined);
    const advance = () => destination ? openLesson(destination, !!reviewNext) : setLessonId(null);
    return (
      <div className={styles.reader + " panel learn-reader"} key={lessonId}>
        <h1 className={"workspace-title " + styles.readerHeading}>Learn</h1>
        <div className={styles.readerTop}>
          <button className={styles.browse} onClick={() => setLessonId(null)}>← All lessons</button>
          <span className={styles.readerDeckMeta}>{count}/{lessons.length} complete · {count * 10} XP</span>
        </div>
        {warning}
        <nav className={styles.lessonStrip} aria-label={deck.title + " lessons"}>
          {deck.cards.map((card, index) => (
            <button key={card.id} ref={index === position ? currentStep : undefined}
              className={styles.lessonPill} aria-current={index === position ? "step" : undefined}
              onClick={() => openLesson(card.id)}>
              <span className={styles.lessonPillNum}>{done(card.id) ? "✓" : index + 1}</span>
              {card.cover[0]}
            </button>
          ))}
        </nav>
        <article className={styles.card} style={{ "--cover-hue": hue } as CSSProperties}>
          <div className={styles.progress}>
            <span>{deck.title}</span>
            <progress aria-label="Lessons completed in deck" value={deckDone} max={deck.cards.length} />
            <span>{deckDone}/{deck.cards.length}</span>
          </div>
          <header className={styles.lessonHead}>
            <div className={styles.lessonHeadCopy}>
              <p className={styles.cardTopic}>{title}</p>
              <h1 ref={heading} tabIndex={-1} className={styles.lessonQuestion}>{item.question}</h1>
            </div>
            <button className={styles.topNextBtn} onClick={() => quiz.current?.focus()}>
              {done(item.id) ? "Practice" : "Quick check · 10 XP"} ↓
            </button>
          </header>
          <LearnLessonDemo id={item.id} hue={hue} title={title} />
          <div className={styles.lessonBody}>
          <section className={styles.plainEnglish}>
            <h2>In plain English</h2>
            <p>{item.summary}</p>
          </section>

          <section className={styles.whyBox}>
            <h3>Why it matters</h3>
            <p>{item.why}</p>
          </section>


          <details className={styles.check}>
            <summary>Examples and key terms</summary>
          <div className={styles.lessonGrid}>
            <section className={styles.analogyCard}>
              <h3>Real-world analogy · {item.analogy[0]}</h3>
              <p>{item.analogy[1]}</p>
            </section>

            <section className={styles.exampleCard}>
              <h3>Simple example</h3>
              <p>{item.example}</p>
            </section>
          </div>

          {item.terms.length > 0 && (
            <section className={styles.termsSection}>
              <h3>Key terms</h3>
              <dl className={styles.termsList}>
                {item.terms.map((entry) => (
                  <div key={entry.term} className={styles.termItem}>
                    <dt>{entry.term}</dt>
                    <dd>{entry.meaning}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}


          </details>
          {item.more && (
            <details className={styles.check} key={item.id + "-more"}>
              <summary>How Intrisal uses this</summary>
              <p>{item.more}</p>
            </details>
          )}


          <section ref={quiz} tabIndex={-1} className={styles.check} aria-label="Quick check">
            <h3>Quick check</h3>
            <p>{check.question}</p>
            <div className={styles.options} role="group" aria-label={check.question}>
              {check.options.map((option, index) => (
                <button key={option} aria-pressed={choice === index} disabled={passed}
                  data-result={choice === index ? passed ? "right" : "wrong" : undefined}
                  data-tour-answer={!key && index === check.correct ? true : undefined}
                  onClick={() => {
                    const correct = index === check.correct;
                    setChoice(index);
                    setEarned(correct && !done(item.id));
                    save(recordCheck(progress, item.id, correct));
                  }}>{option}</button>
              ))}
            </div>
            <div role="status" className={styles.checkStatus}>
              {choice !== null && (passed ? (
                <div className={styles.reward}>
                  <strong>✓ {earned ? "Lesson complete · +10 XP" : "Correct · Practice complete"}</strong>
                  {earned && finished ? <p>Course complete! You finished all {count} lessons.</p>
                    : earned && deckDone === deck.cards.length ? <p>{deck.title} badge earned!</p> : null}
                  <p>{check.explanation}</p>
                  <progress aria-label="Overall course progress" value={count} max={lessons.length} />
                  <small>{percent}% complete · {count * 10} XP · {streak} day streak · {daily >= 3 ? "Daily goal reached ✓" : daily + "/3 today"}</small>
                </div>
              ) : <p>Try again. {check.explanation} This lesson is saved for review until you answer correctly.</p>)}
            </div>
          </section>
          </div>
          <footer className={styles.controls}>
            <button className={styles.navBtn} onClick={() => setLessonId(null)}>All lessons</button>
            {passed ? <button className={styles.nextBtn} onClick={advance}>
              {reviewNext ? "Next review" : next ? "Continue learning" : destination ? "Next practice" : "See achievements"} →
            </button> : <button className={styles.navBtn} onClick={() => {
              const following = lessons[lessons.indexOf(item) + 1];
              if (following) openLesson(following.id);
              else setLessonId(null);
            }}>Skip for now →</button>}
          </footer>
        </article>
      </div>
    );
  }

  if (styleKey && setupOpen !== false) {
    return (
      <div className={styles.learn}>
        {setupOpen === null ? <p role="status">Loading Learn…</p> : (
          <LearnInvestorSetup initialStyle={investorStyle} onFinish={closeInvestorSetup} />
        )}
      </div>
    );
  }

  const visibleDecks = learnDecks.filter(deck => activeDeckId === "all" || activeDeckId === deck.id);
  return (
    <div className={styles.learn + " panel learn-gallery"}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1 className="workspace-title">Learn</h1>
          {styleKey && (
            <button type="button" ref={setupTrigger} className={styles.deckTab + " " + styles.investingStyleButton} onClick={() => setSetupOpen(true)}>
              Change Investing Style
            </button>
          )}
        </div>
        {warning}
        <div className={styles.journey}>
          <div className={styles.ring} style={{ "--completion": percent + "%" } as CSSProperties}>
            <strong>{percent}%</strong>
          </div>
          <div className={styles.resume}>
            <small>{finished ? "Course complete" : count || progress.resume ? "Continue learning" : "Your first lesson"}</small>
            <h2>{next?.question ?? "You’ve completed every lesson!"}</h2>
            <span>{count} of {lessons.length} lessons complete · {deckCount} of {learnDecks.length} badges</span>
            <div className={styles.actions}>
              <button id="learn-start" onClick={() => openLesson(next?.id ?? (practiceNext || lessons[0]).id)}>
                {finished ? "Practice again" : count || progress.resume ? "Continue" : "Start learning"} →
              </button>
              {progress.review.length > 0 && <button id="learn-review" onClick={() => openLesson(progress.review[0], true)}>
                Review ({progress.review.length})
              </button>}
            </div>
          </div>
          <div className={styles.stats}>
            <strong>{ranks[deckCount]} · {count * 10} XP</strong>
            <span>{streak} day streak</span>
            <span>{daily >= 3 ? "Daily goal reached ✓" : "Today · " + daily + " / 3 lessons"}</span>
            <progress aria-label="Daily goal" value={Math.min(daily, 3)} max={3} />
          </div>
        </div>
        <div className={styles.badges}>
          {learnDecks.map(group => {
            const earned = group.cards.filter(card => done(card.id)).length;
            return <button key={group.id} data-earned={earned === group.cards.length}
              onClick={() => setActiveDeckId(group.id)} aria-pressed={activeDeckId === group.id}>
              <strong>{earned === group.cards.length ? "★ " : ""}{group.title}</strong>
              <span>{earned === group.cards.length ? "Badge earned" : earned + " / " + group.cards.length}</span>
              <progress aria-label={group.title} value={earned} max={group.cards.length} />
            </button>;
          })}
        </div>
        <button className={styles.deckTab} aria-pressed={activeDeckId === "all"} onClick={() => setActiveDeckId("all")}>
          All lessons ({lessons.length})
        </button>
      </header>
      {visibleDecks.map((deck) => {
        return (
          <section key={deck.id} className={styles.shelf} aria-labelledby={"learn-" + deck.id}>
            <div className={styles.shelfHead}>
              <div className={styles.shelfTitleWrap}>
                <h2 id={"learn-" + deck.id}>{deck.title}</h2>
                <p className={styles.shelfSub}>{deck.subtitle}</p>
              </div>
              <span className={styles.shelfCount}>{deck.cards.filter(card => done(card.id)).length}/{deck.cards.length}</span>
            </div>
            <ul className={styles.gallery}>
              {deck.cards.map((item, position) => {
                const [title, mark, hue] = item.cover;
                const tileId = "learn-tile-" + deck.id + "-" + position;
                return (
                  <li key={item.id}>
                    <button
                      id={tileId}
                      type="button"
                      className={styles.tile} data-done={done(item.id)}
                      onClick={() => openLesson(item.id)}
                    >
                      <span
                        className={styles.cover}
                        data-topic={deck.id}
                        style={{ "--cover-hue": hue } as CSSProperties}
                        aria-hidden="true"
                      >
                        <span className={styles.coverInner}>
                          <LearnCoverArt id={item.id} className={styles.coverSvg} />
                          <span className={styles.coverCopy}>
                            <span className={styles.coverMark}>{mark}</span>
                            <span className={styles.coverTitle}>{title}</span>
                          </span>
                        </span>
                      </span>
                      <span className={styles.tileMeta}>
                        <span className={styles.tileTitle}>{item.question}</span>
                        <span className={styles.tileArrow}>{progress.review.includes(item.id) ? "Review" : done(item.id) ? "✓ Done" : "+10 XP"}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
