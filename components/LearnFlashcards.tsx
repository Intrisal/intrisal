"use client";

import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { learnDecks } from "@/lib/learnDecks";
import styles from "./LearnFlashcards.module.css";

export function LearnFlashcards() {
  const [lesson, setLesson] = useState<{ deckIndex: number; position: number } | null>(null);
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
    return (
      <LessonReader
        key={deck.id}
        deck={deck}
        initialPosition={lesson.position}
        headingRef={lessonHeading}
        onBrowse={() => setLesson(null)}
      />
    );
  }

  return (
    <div className={styles.learn + " learn-gallery"}>
      <header className={styles.header}>
        <h1>Learn</h1>
        <p>Get comfortable with investing, one concept at a time.</p>
      </header>

      {learnDecks.map((deck, deckIndex) => (
        <section key={deck.id} className={styles.shelf} aria-labelledby={"learn-" + deck.id}>
          <h2 id={"learn-" + deck.id}>{deck.title}</h2>
          <ul className={styles.gallery}>
            {deck.cards.map(([[title, mark, hue], question], position) => {
              const tileId = "learn-tile-" + deck.id + "-" + position;
              return (
                <li key={question}>
                  <button
                    id={tileId}
                    type="button"
                    className={styles.tile}
                    onClick={() => {
                      returnTo.current = tileId;
                      setLesson({ deckIndex, position });
                    }}
                  >
                    <span className={styles.cover} data-topic={deck.id} style={{ "--cover-hue": hue } as CSSProperties} aria-hidden="true">
                      <span className={styles.coverInner}>
                        <span className={styles.coverArt}><i /><i /><i /><i /></span>
                        <span className={styles.coverTitle}>{title}</span>
                        <span className={styles.coverMark}>{mark}</span>
                      </span>
                    </span>
                    <span className={styles.tileTitle}>{question}<span aria-hidden="true">→</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function LessonReader({ deck, initialPosition, headingRef, onBrowse }: {
  deck: (typeof learnDecks)[number];
  initialPosition: number;
  headingRef: Ref<HTMLHeadingElement>;
  onBrowse: () => void;
}) {
  const [position, setPosition] = useState(initialPosition);
  const [revealed, setRevealed] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const [, question, answer, example, why, check, more] = deck.cards[position];
  const lastCard = position === deck.cards.length - 1;

  function showCard(index: number) {
    setPosition(index);
    setRevealed(false);
    setChoice(null);
  }

  return (
    <div className={styles.reader}>
      <button className={styles.browse} type="button" onClick={onBrowse}>← All lessons</button>
      <section className={styles.card} aria-label={deck.title + " flashcards"}>
        <div className={styles.progress}>
          <span>{deck.title}</span>
          <progress aria-label="Position in deck" value={position + 1} max={deck.cards.length} />
          <span>{position + 1} of {deck.cards.length}</span>
        </div>
        <div className={styles.cardBody}>
          <h1 ref={headingRef} tabIndex={-1} className={styles.question} aria-live="polite"><span key={question}>{question}</span></h1>
          <div id="learn-card-answer" hidden={!revealed} aria-live="polite">
            {revealed && (
              <div className={styles.answer}>
                <p>{answer}</p>
                <div className={styles.example}><strong>Example</strong><p>{example}</p></div>
                <div className={styles.why}><strong>Why it matters</strong><p>{why}</p></div>
              </div>
            )}
          </div>
        </div>
        <div className={styles.controls}>
          <button type="button" disabled={position === 0} onClick={() => showCard(position - 1)}>Back</button>
          <button className={styles.reveal} type="button" aria-expanded={revealed} aria-controls="learn-card-answer" onClick={() => setRevealed(!revealed)}>
            {revealed ? "Hide answer" : "Reveal answer"}
          </button>
          <button type="button" onClick={() => showCard(lastCard ? 0 : position + 1)}>
            {lastCard ? "Start over" : "Next"}
          </button>
        </div>

        {revealed && more && (
          <details className={styles.check} key={question + "-more"}>
            <summary>Learn a little more</summary>
            <p>{more}</p>
          </details>
        )}
        {revealed && check && (
          <details className={styles.check}>
            <summary>Quick check</summary>
            <p>{check[0]}</p>
            <div className={styles.options} role="group" aria-label={check[0]}>
              {check[1].map((option, index) => (
                <button key={option} type="button" aria-pressed={choice === index} onClick={() => setChoice(index)}>{option}</button>
              ))}
            </div>
            <div role="status">
              {choice !== null && <p>{choice === check[2] ? "Correct. " + check[3] : "Try again."}</p>}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
