import { learnDecks, type LearnLessonId } from "./learnDecks";

export const lessons = learnDecks.flatMap(deck => deck.cards);
export type LearnProgress = {
  completed: Partial<Record<LearnLessonId, number>>;
  review: LearnLessonId[];
  resume?: LearnLessonId;
  practice: number[];
  daily?: { day: number; ids: LearnLessonId[] };
};

export function readProgress(key: string | null): LearnProgress {
  const empty = { completed: {}, review: [], practice: [] };
  if (!key || typeof window === "undefined") return empty;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved) return empty;
    const completed: LearnProgress["completed"] = {};
    const review: LearnLessonId[] = [];
    for (const { id } of lessons) {
      if (Number.isInteger(saved.completed?.[id])) completed[id] = saved.completed[id];
      if (Array.isArray(saved.review) && saved.review.includes(id)) review.push(id);
    }
    return {
      completed, review,
      resume: lessons.find(item => item.id === saved.resume)?.id,
      practice: Array.isArray(saved.practice) ? saved.practice.filter(Number.isInteger) : [],
      daily: Array.isArray(saved.daily?.ids) && saved.daily.day === localDay()
        ? { day: saved.daily.day, ids: lessons.map(card => card.id).filter(id => saved.daily.ids.includes(id)) }
        : undefined,
    };
  } catch {
    return empty;
  }
}

export function localDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

export function practiceStreak(progress: LearnProgress, today = localDay()) {
  const days = new Set(progress.practice);
  const end = days.has(today) ? today : today - 1;
  let count = 0;
  while (days.has(end - count)) count++;
  return count;
}

export function recordCheck(progress: LearnProgress, id: LearnLessonId, correct: boolean, day = localDay()): LearnProgress {
  const review = new Set(progress.review);
  if (!correct) {
    review.add(id);
    return { ...progress, review: [...review], resume: id };
  }
  review.delete(id);
  const completed = { ...progress.completed, [id]: progress.completed[id] ?? day };
  const index = lessons.findIndex(card => card.id === id);
  const order = [...lessons.slice(index + 1), ...lessons.slice(0, index)];
  const resume = order.find(card => completed[card.id] === undefined)?.id;
  const ids = new Set(progress.daily?.day === day ? progress.daily.ids : []);
  ids.add(id);
  return { completed, review: [...review], resume, practice: [...new Set([...progress.practice, day])], daily: { day, ids: [...ids] } };
}
