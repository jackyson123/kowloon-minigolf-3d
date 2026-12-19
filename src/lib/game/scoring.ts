export type ScoreKey = "ace" | "eagle" | "birdie" | "par" | "bogey" | "double" | "worse";

export interface ScoreInfo {
  key: ScoreKey;
  zh: string;
  en: string;
  stars: number;
  /** 0..1 how excited the celebration should be. */
  heat: number;
}

export function starsFor(strokes: number, par: number): number {
  if (strokes <= 0) return 0;
  if (strokes <= par - 1) return 3;
  if (strokes === par) return 2;
  if (strokes === par + 1) return 1;
  return 0;
}

export function scoreHole(strokes: number, par: number): ScoreInfo {
  const stars = starsFor(strokes, par);
  if (strokes === 1) return { key: "ace", zh: "一桿入洞！", en: "Hole-in-One!", stars: 3, heat: 1 };
  if (strokes <= par - 2) return { key: "eagle", zh: "老鷹球", en: "Eagle", stars, heat: 0.9 };
  if (strokes === par - 1) return { key: "birdie", zh: "小鳥球", en: "Birdie", stars, heat: 0.75 };
  if (strokes === par) return { key: "par", zh: "標準桿", en: "Par", stars, heat: 0.5 };
  if (strokes === par + 1) return { key: "bogey", zh: "柏忌", en: "Bogey", stars, heat: 0.3 };
  if (strokes === par + 2) return { key: "double", zh: "雙柏忌", en: "Double Bogey", stars, heat: 0.15 };
  return { key: "worse", zh: `+${strokes - par} 桿`, en: `+${strokes - par}`, stars, heat: 0.1 };
}

export interface HoleResult {
  strokes: number;
  stars: number;
  key: ScoreKey;
}

export interface Progress {
  /** Best completed 9-hole total (only set after finishing all nine holes in one round). */
  bestTotal: number | null;
  /** Best strokes per hole id (1-based), ever recorded. */
  bestHole: Record<number, number>;
  /** Most stars collected per hole id (0..3). */
  stars: Record<number, number>;
  muted: boolean;
}

export const EMPTY_PROGRESS: Progress = { bestTotal: null, bestHole: {}, stars: {}, muted: false };

export function totalStars(p: Pick<Progress, "stars">): number {
  return Object.values(p.stars).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
}

/** Merge one finished hole into the saved progress. Pure — returns a new object plus what improved. */
export function mergeHoleResult(
  prev: Progress,
  holeId: number,
  strokes: number,
  stars: number,
): { progress: Progress; newBest: boolean; newStars: boolean } {
  const prevBest = prev.bestHole[holeId];
  const newBest = prevBest === undefined || strokes < prevBest;
  const prevStars = prev.stars[holeId] ?? 0;
  const newStars = stars > prevStars;
  const progress: Progress = {
    ...prev,
    bestHole: newBest ? { ...prev.bestHole, [holeId]: strokes } : prev.bestHole,
    stars: newStars ? { ...prev.stars, [holeId]: stars } : prev.stars,
  };
  return { progress, newBest, newStars };
}

/** Merge a completed round total. Pure. */
export function mergeRoundTotal(
  prev: Progress,
  total: number,
): { progress: Progress; newRecord: boolean } {
  const newRecord = prev.bestTotal === null || total < prev.bestTotal;
  return { progress: newRecord ? { ...prev, bestTotal: total } : prev, newRecord };
}

export interface RoundRank {
  zh: string;
  en: string;
  line: string;
  emoji: string;
}

export function rankFor(totalStrokes: number, par: number): RoundRank {
  const diff = totalStrokes - par;
  if (diff <= -6) return { zh: "天台球王", en: "Rooftop Legend", line: "九龍半島冇人夠你打！", emoji: "👑" };
  if (diff <= -2) return { zh: "霓虹高手", en: "Neon Ace", line: "霓虹燈都為你閃！", emoji: "🏆" };
  if (diff <= 2) return { zh: "九龍好手", en: "Kowloon Regular", line: "穩定過海，唔錯！", emoji: "⛳" };
  if (diff <= 7) return { zh: "天台熟客", en: "Rooftop Regular", line: "多打幾轉就上手。", emoji: "🎯" };
  return { zh: "新手上路", en: "Rooftop Rookie", line: "天台風大，再嚟過！", emoji: "🌆" };
}

export function formatVsPar(diff: number): string {
  if (diff === 0) return "E";
  return diff > 0 ? `+${diff}` : `${diff}`;
}
