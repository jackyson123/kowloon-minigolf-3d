import { describe, expect, it } from "vitest";
import {
  EMPTY_PROGRESS,
  formatVsPar,
  mergeHoleResult,
  mergeRoundTotal,
  rankFor,
  scoreHole,
  starsFor,
  totalStars,
  type Progress,
} from "@/lib/game/scoring";

const empty = (): Progress => ({ ...EMPTY_PROGRESS, bestHole: {}, stars: {} });

describe("score labels & stars", () => {
  it("labels a hole-in-one as an ace with 3 stars", () => {
    const s = scoreHole(1, 3);
    expect(s.key).toBe("ace");
    expect(s.zh).toBe("一桿入洞！");
    expect(s.stars).toBe(3);
  });

  it("maps strokes against par to eagle / birdie / par / bogey / double / worse", () => {
    expect(scoreHole(2, 4).key).toBe("eagle");
    expect(scoreHole(3, 4).key).toBe("birdie");
    expect(scoreHole(4, 4).key).toBe("par");
    expect(scoreHole(5, 4).key).toBe("bogey");
    expect(scoreHole(6, 4).key).toBe("double");
    expect(scoreHole(8, 4).key).toBe("worse");
    expect(scoreHole(8, 4).zh).toBe("+4 桿");
  });

  it("awards 3 / 2 / 1 / 0 stars by strokes vs par", () => {
    expect(starsFor(2, 3)).toBe(3); // birdie
    expect(starsFor(3, 3)).toBe(2); // par
    expect(starsFor(4, 3)).toBe(1); // bogey
    expect(starsFor(5, 3)).toBe(0); // double bogey
    expect(starsFor(1, 4)).toBe(3); // ace
  });
});

describe("progress merging", () => {
  it("keeps the best strokes and the most stars per hole", () => {
    const first = mergeHoleResult(empty(), 2, 4, 2);
    expect(first.newBest).toBe(true);
    expect(first.newStars).toBe(true);
    expect(first.progress.bestHole[2]).toBe(4);
    expect(first.progress.stars[2]).toBe(2);

    const worse = mergeHoleResult(first.progress, 2, 5, 1);
    expect(worse.newBest).toBe(false);
    expect(worse.newStars).toBe(false);
    expect(worse.progress.bestHole[2]).toBe(4);
    expect(worse.progress.stars[2]).toBe(2);

    const better = mergeHoleResult(worse.progress, 2, 2, 3);
    expect(better.newBest).toBe(true);
    expect(better.newStars).toBe(true);
    expect(better.progress.bestHole[2]).toBe(2);
    expect(better.progress.stars[2]).toBe(3);
    expect(totalStars(better.progress)).toBe(3);
  });

  it("records the best round total only when it improves", () => {
    const a = mergeRoundTotal(empty(), 34);
    expect(a.newRecord).toBe(true);
    expect(a.progress.bestTotal).toBe(34);
    const b = mergeRoundTotal(a.progress, 37);
    expect(b.newRecord).toBe(false);
    expect(b.progress.bestTotal).toBe(34);
    const c = mergeRoundTotal(b.progress, 29);
    expect(c.newRecord).toBe(true);
    expect(c.progress.bestTotal).toBe(29);
  });

  it("does not mutate the previous progress object", () => {
    const base = empty();
    mergeHoleResult(base, 1, 3, 2);
    expect(base.bestHole[1]).toBeUndefined();
    expect(base.stars[1]).toBeUndefined();
  });
});

describe("totals & ranks", () => {
  it("formats score to par like a golf scorecard", () => {
    expect(formatVsPar(0)).toBe("E");
    expect(formatVsPar(3)).toBe("+3");
    expect(formatVsPar(-2)).toBe("-2");
  });

  it("ranks a finished round from rooftop rookie to rooftop legend", () => {
    expect(rankFor(23, 29).zh).toBe("天台球王");
    expect(rankFor(27, 29).zh).toBe("霓虹高手");
    expect(rankFor(31, 29).zh).toBe("九龍好手");
    expect(rankFor(36, 29).zh).toBe("天台熟客");
    expect(rankFor(40, 29).zh).toBe("新手上路");
  });
});
