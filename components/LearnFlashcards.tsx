"use client";

import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { learnDecks, type LearnDeck } from "@/lib/learnDecks";
import { LearnCoverArt } from "./LearnCoverArt";
import { LearnLessonDemo } from "./LearnLessonDemo";
import styles from "./LearnFlashcards.module.css";

export function LearnFlashcards() {
  const [lesson, setLesson] = useState<{ deckIndex: number; position: number } | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<"all" | LearnDeck["id"]>("all");
  const lessonHeading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<string | null>(null);
  const reading = lesson !== null;

  useEffect(() => {
    if (reading) {
      lessonHeading.current?.focus();
    } else if (returnTo.current) {
      document.getElementById(returnTo.current)?.focus();
      returnTo.current = null;
    }
  }, [reading]);

  if (lesson) {
    const deck = learnDecks[lesson.deckIndex];
    const nextDeck = learnDecks[lesson.deckIndex + 1] ?? null;
    return (
      <LessonViewer
        key={deck.id}
        deck={deck}
        initialPosition={lesson.position}
        headingRef={lessonHeading}
        nextDeckTitle={nextDeck?.title ?? null}
        onNextDeck={
          nextDeck
            ? () => setLesson({ deckIndex: lesson.deckIndex + 1, position: 0 })
            : null
        }
        onBrowse={() => setLesson(null)}
      />
    );
  }

  const totalLessons = learnDecks.reduce((sum, deck) => sum + deck.cards.length, 0);
  const visibleDecks =
    activeDeckId === "all"
      ? learnDecks
      : learnDecks.filter((deck) => deck.id === activeDeckId);

  return (
    <div className={styles.learn + " learn-gallery"}>
      <header className={styles.header}>
        <p className={styles.kicker}>{learnDecks.length} decks · {totalLessons} visual lessons</p>
        <h1>Learn</h1>
        <p>Built for first-time investors to make learning the market clear, visual, and a lot less boring.</p>

        <nav className={styles.deckTabs} aria-label="Filter lessons by category">
          <button
            type="button"
            className={styles.deckTab}
            aria-pressed={activeDeckId === "all"}
            onClick={() => setActiveDeckId("all")}
          >
            All ({totalLessons})
          </button>
          {learnDecks.map((deck) => (
            <button
              key={deck.id}
              type="button"
              className={styles.deckTab}
              aria-pressed={activeDeckId === deck.id}
              onClick={() => setActiveDeckId(deck.id)}
            >
              {deck.title}
            </button>
          ))}
        </nav>
      </header>

      {visibleDecks.map((deck) => {
        const deckIndex = learnDecks.findIndex((d) => d.id === deck.id);
        return (
          <section key={deck.id} className={styles.shelf} aria-labelledby={"learn-" + deck.id}>
            <div className={styles.shelfHead}>
              <div className={styles.shelfTitleWrap}>
                <h2 id={"learn-" + deck.id}>{deck.title}</h2>
                <p className={styles.shelfSub}>{deck.subtitle}</p>
              </div>
              <span className={styles.shelfCount}>{deck.cards.length}</span>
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
                      className={styles.tile}
                      onClick={() => {
                        returnTo.current = tileId;
                        setLesson({ deckIndex, position });
                      }}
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
                        <span className={styles.tileArrow} aria-hidden="true">→</span>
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

function LessonViewer({
  deck,
  initialPosition,
  headingRef,
  nextDeckTitle,
  onNextDeck,
  onBrowse,
}: {
  deck: LearnDeck;
  initialPosition: number;
  headingRef: Ref<HTMLHeadingElement>;
  nextDeckTitle: string | null;
  onNextDeck: (() => void) | null;
  onBrowse: () => void;
}) {
  const [position, setPosition] = useState(initialPosition);
  const [choice, setChoice] = useState<number | null>(null);
  const item = deck.cards[position];
  const [title, mark, hue] = item.cover;
  const lastCard = position === deck.cards.length - 1;

  function showLesson(index: number) {
    setPosition(index);
    setChoice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className={styles.reader + " learn-reader"}>
      <div className={styles.readerTop}>
        <button className={styles.browse} type="button" onClick={onBrowse}>
          <span aria-hidden="true">←</span>
          <span>All lessons</span>
        </button>
        <span className={styles.readerDeckMeta}>
          {deck.title} · {position + 1} / {deck.cards.length}
        </span>
      </div>

      {/* Quick lesson switcher inside the deck */}
      <nav className={styles.lessonStrip} aria-label={`${deck.title} lessons`}>
        {deck.cards.map((card, index) => (
          <button
            key={card.id}
            type="button"
            className={styles.lessonPill}
            aria-current={index === position ? "step" : undefined}
            onClick={() => showLesson(index)}
          >
            <span className={styles.lessonPillNum}>{index + 1}</span>
            <span>{card.cover[0]}</span>
          </button>
        ))}
      </nav>

      <article
        className={styles.card}
        aria-label={deck.title + " lesson"}
        style={{ "--cover-hue": hue } as CSSProperties}
      >
        <div className={styles.progress}>
          <span>{deck.title}</span>
          <progress aria-label="Position in deck" value={position + 1} max={deck.cards.length} />
          <span>{mark}</span>
        </div>

        <header className={styles.lessonHead}>
          <div className={styles.lessonHeadCopy}>
            <p className={styles.cardTopic}>{title}</p>
            <h1 ref={headingRef} tabIndex={-1} className={styles.lessonQuestion}>
              {item.question}
            </h1>
          </div>
          {lastCard && onNextDeck && nextDeckTitle ? (
            <button type="button" className={styles.topNextBtn} onClick={onNextDeck}>
              <span>Next deck</span>
              <span aria-hidden="true">→</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.topNextBtn}
              onClick={() => (lastCard ? onBrowse() : showLesson(position + 1))}
            >
              <span>{lastCard ? "All lessons" : "Next lesson"}</span>
              {!lastCard && <span aria-hidden="true">→</span>}
            </button>
          )}
        </header>

        {/* Looping visual demo */}
        <LearnLessonDemo key={item.id} id={item.id} hue={hue} title={title} />

        {/* Structured beginner explanation */}
        <div className={styles.lessonBody}>
          <section className={styles.plainEnglish}>
            <h2>In plain English</h2>
            <p>{item.summary}</p>
          </section>

          <section className={styles.whyBox}>
            <h3>Why it matters</h3>
            <p>{item.why}</p>
          </section>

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

          {item.more && (
            <details className={styles.check} key={item.id + "-more"}>
              <summary>How Intrisal uses this</summary>
              <p>{item.more}</p>
            </details>
          )}

          {item.check && (
            <section className={styles.check} aria-label="Quick check">
              <h3>Quick check</h3>
              <p>{item.check.question}</p>
              <div className={styles.options} role="group" aria-label={item.check.question}>
                {item.check.options.map((option, index) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={choice === index}
                    onClick={() => setChoice(index)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <div role="status" className={styles.checkStatus}>
                {choice !== null && (
                  <p>
                    {choice === item.check.correct
                      ? "Correct. " + item.check.explanation
                      : "Not quite, give the other option a try."}
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        <footer className={styles.controls}>
          <button
            type="button"
            className={styles.navBtn}
            disabled={position === 0}
            onClick={() => showLesson(position - 1)}
          >
            <span aria-hidden="true">←</span>
            <span>Previous</span>
          </button>

          {lastCard && onNextDeck && nextDeckTitle ? (
            <button type="button" className={styles.nextBtn} onClick={onNextDeck}>
              <span>Next deck: {nextDeckTitle}</span>
              <span aria-hidden="true">→</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.nextBtn}
              onClick={() => (lastCard ? onBrowse() : showLesson(position + 1))}
            >
              <span>{lastCard ? "Back to all lessons" : "Next lesson"}</span>
              {!lastCard && <span aria-hidden="true">→</span>}
            </button>
          )}
        </footer>
      </article>
    </div>
  );
}
