"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Hud, type BannerState, type ToastItem } from "@/components/Hud";
import { CompleteModal, ScorecardModal } from "@/components/Scorecard";
import { MiniGolfEngine, type HudState, type UiEvent } from "@/lib/game/engine";
import { scoreHole } from "@/lib/game/scoring";

interface CompleteInfo {
  total: number;
  newRecord: boolean;
}

async function waitForFonts(): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    const load = Promise.all([
      document.fonts.load('700 32px "Noto Sans HK"', "九龍天台"),
      document.fonts.load('900 32px "Noto Sans HK"', "九龍天台"),
      document.fonts.load('900 24px "Orbitron"', "HOLE 1"),
    ]);
    await Promise.race([load, new Promise((resolve) => setTimeout(resolve, 1400))]);
  } catch {
    // fall through with system fonts
  }
}

export function GameShell() {
  const holder = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MiniGolfEngine | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [introVisible, setIntroVisible] = useState(true);
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [complete, setComplete] = useState<CompleteInfo | null>(null);
  const [dragging, setDragging] = useState(false);
  const toastId = useRef(0);
  const bannerId = useRef(0);
  const introTimer = useRef<number | null>(null);
  const bannerTimer = useRef<number | null>(null);
  const lastHoleRef = useRef(0);
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const aimPointer = useRef<number | null>(null);
  const orbitPointer = useRef<number | null>(null);
  const orbitLast = useRef<{ x: number; y: number } | null>(null);

  /* ------------------------------------------------------------ events from engine */

  const showIntro = useCallback(() => {
    setIntroVisible(true);
    if (introTimer.current) window.clearTimeout(introTimer.current);
    introTimer.current = window.setTimeout(() => setIntroVisible(false), 3600);
  }, []);

  const onHud = useCallback(
    (next: HudState) => {
      setHud(next);
      if (next.holeIndex !== lastHoleRef.current) {
        lastHoleRef.current = next.holeIndex;
        setBanner(null);
        setComplete(null);
        showIntro();
      }
    },
    [showIntro],
  );

  const onEvent = useCallback((event: UiEvent) => {
    if (event.kind === "toast") {
      toastId.current += 1;
      const id = toastId.current;
      setToasts((prev) => [...prev.slice(-2), { id, text: event.text, sub: event.sub, color: event.color }]);
      window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 1700);
    } else if (event.kind === "holeDone") {
      const par = hudRef.current?.par ?? event.result.strokes;
      const info = scoreHole(event.result.strokes, par);
      bannerId.current += 1;
      setBanner({
        id: bannerId.current,
        zh: info.zh,
        en: info.en,
        stars: event.result.stars,
        strokes: event.result.strokes,
        par,
        newBest: event.newBest,
        newStars: event.newStars,
        color: "#ffb43c",
      });
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
      bannerTimer.current = window.setTimeout(() => setBanner(null), 1500);
    } else if (event.kind === "roundDone") {
      setComplete({ total: event.total, newRecord: event.newRecord });
    }
  }, []);

  // ref read inside onEvent for the latest hole info without re-subscribing
  const hudRef = useRef<HudState | null>(null);
  useEffect(() => {
    hudRef.current = hud;
  }, [hud]);

  /* ------------------------------------------------------------ engine creation */

  useEffect(() => {
    let cancelled = false;
    let engine: MiniGolfEngine | null = null;
    const container = holder.current;
    if (!container) return;

    (async () => {
      await waitForFonts();
      if (cancelled || !holder.current) return;
      const canvas = document.createElement("canvas");
      canvas.className = "game-canvas";
      canvas.setAttribute("aria-label", "九龍天台霓虹高爾夫 3D 遊戲畫面");
      canvas.tabIndex = 0;
      container.appendChild(canvas);
      try {
        engine = new MiniGolfEngine(canvas, {
          onHud,
          onEvent,
          reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "WebGL 未能啟動");
        canvas.remove();
        return;
      }
      engineRef.current = engine;
      engine.mountDebugHooks();
      setReady(true);
      showIntro();
    })();

    return () => {
      cancelled = true;
      if (introTimer.current) window.clearTimeout(introTimer.current);
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
      engine?.dispose();
      engineRef.current = null;
    };
  }, [onHud, onEvent, showIntro]);

  /* ------------------------------------------------------------ pointer handling on the canvas */

  useEffect(() => {
    if (!ready || !holder.current) return;
    const container = holder.current;
    const canvas = container.querySelector("canvas");
    if (!canvas) return;

    const findCanvas = () => container.querySelector("canvas") as HTMLCanvasElement | null;
    const capture = (cv: HTMLCanvasElement, pointerId: number) => {
      try {
        cv.setPointerCapture?.(pointerId);
      } catch {
        // the pointer may already be released — window-level move/up listeners still handle it
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const eng = engineRef.current;
      const cv = findCanvas();
      if (!eng || !cv) return;
      if (e.target !== cv) return; // let UI buttons handle their own events
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // right mouse button / shift / two-finger → orbit camera
      const wantsOrbit = e.button === 2 || e.shiftKey || pointers.current.size >= 2;
      if (wantsOrbit) {
        if (aimPointer.current !== null) {
          eng.cancelAim();
          aimPointer.current = null;
          setDragging(false);
        }
        if (orbitPointer.current === null) {
          orbitPointer.current = e.pointerId;
          orbitLast.current = { x: e.clientX, y: e.clientY };
        }
        capture(cv, e.pointerId);
        return;
      }
      if (e.button !== 0) return;
      if (eng.pointerDown(e.clientX, e.clientY, e.pointerId)) {
        aimPointer.current = e.pointerId;
        setDragging(true);
        capture(cv, e.pointerId);
        eng.uiSound();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (orbitPointer.current !== null && orbitLast.current) {
        // two-finger orbit: follow the centroid of all pointers
        let cx = e.clientX;
        let cy = e.clientY;
        if (pointers.current.size >= 2) {
          let sx = 0;
          let sy = 0;
          pointers.current.forEach((p) => {
            sx += p.x;
            sy += p.y;
          });
          cx = sx / pointers.current.size;
          cy = sy / pointers.current.size;
        }
        const dx = cx - orbitLast.current.x;
        const dy = cy - orbitLast.current.y;
        orbitLast.current = { x: cx, y: cy };
        eng.orbit(-dx * 0.0062, dy * 0.0042);
        return;
      }
      if (aimPointer.current === e.pointerId) {
        eng.pointerMove(e.clientX, e.clientY, e.pointerId);
      }
    };

    const endPointer = (e: PointerEvent) => {
      const eng = engineRef.current;
      pointers.current.delete(e.pointerId);
      if (!eng) return;
      if (aimPointer.current === e.pointerId) {
        if (e.type === "pointercancel") {
          // Android Chrome may fire pointercancel with cleared (0,0) coordinates on a system
          // gesture / palm rejection; release using the last known aim state instead of a wild shot.
          eng.pointerUp(undefined, undefined, e.pointerId);
        } else {
          eng.pointerUp(e.clientX, e.clientY, e.pointerId);
        }
        aimPointer.current = null;
        setDragging(false);
      }
      if (orbitPointer.current === e.pointerId) {
        // hand orbit over to another remaining pointer if any
        orbitPointer.current = null;
        orbitLast.current = null;
        const rest = [...pointers.current.entries()];
        if (rest.length > 0) {
          orbitPointer.current = rest[0][0];
          orbitLast.current = { x: rest[0][1].x, y: rest[0][1].y };
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      engineRef.current?.zoom(e.deltaY > 0 ? 1.07 : 0.935);
    };

    const onContextMenu = (e: Event) => e.preventDefault();

    canvas.addEventListener("pointerdown", onPointerDown as EventListener);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown as EventListener);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", endPointer);
      window.removeEventListener("pointercancel", endPointer);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
    };
  }, [ready]);

  /* ------------------------------------------------------------ keyboard shortcuts */

  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (scorecardOpen) setScorecardOpen(false);
        else if (complete) setComplete(null);
        else eng.cancelAim();
      } else if (k === "m") {
        eng.toggleMute();
      } else if (k === "r") {
        eng.resetView();
      } else if (k === "c") {
        setScorecardOpen((v) => !v);
      } else if (k === "arrowleft") {
        eng.orbit(-0.2, 0);
      } else if (k === "arrowright") {
        eng.orbit(0.2, 0);
      } else if (k === "arrowup") {
        eng.orbit(0, 0.08);
      } else if (k === "arrowdown") {
        eng.orbit(0, -0.08);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, scorecardOpen, complete]);

  /* ------------------------------------------------------------ UI callbacks */

  const onSwingStart = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const eng = engineRef.current;
    if (!eng) return;
    e.preventDefault();
    e.stopPropagation();
    if (eng.pointerDown(e.clientX, e.clientY, e.pointerId)) {
      aimPointer.current = e.pointerId;
      setDragging(true);
      eng.uiSound();
    }
  }, []);

  const onOpenScorecard = useCallback(() => {
    engineRef.current?.uiSound();
    setScorecardOpen(true);
  }, []);

  const onToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const onOrbit = useCallback((dAz: number, dEl: number) => {
    engineRef.current?.orbit(dAz, dEl);
    engineRef.current?.uiSound();
  }, []);

  const onResetView = useCallback(() => {
    engineRef.current?.resetView();
    engineRef.current?.uiSound();
  }, []);

  const onSelectHole = useCallback((index: number) => {
    engineRef.current?.goToHole(index);
    engineRef.current?.uiSound();
    setScorecardOpen(false);
    setComplete(null);
  }, []);

  const onRestart = useCallback(() => {
    engineRef.current?.restartRound();
    engineRef.current?.uiSound();
    setScorecardOpen(false);
    setComplete(null);
  }, []);

  const modalOpen = scorecardOpen || complete !== null;
  const showHint = Boolean(hud && hud.phase === "aiming" && hud.strokes === 0 && hud.totalStrokes === 0 && !modalOpen);

  return (
    <main className={`game-root${dragging ? " is-dragging" : ""}`} ref={holder}>
      {!ready && !error ? (
        <div className="loading-screen" data-testid="loading">
          <div className="loading-spinner" />
          <h1>九龍天台・霓虹高爾夫 3D</h1>
          <p>Kowloon Rooftop Mini-Golf 3D · 天台亮燈中…</p>
        </div>
      ) : null}
      {error ? (
        <div className="loading-screen" data-testid="error-screen">
          <h1>未能啟動 3D 畫面</h1>
          <p>{error}</p>
          <p>請用支援 WebGL 嘅瀏覽器再開一次。</p>
        </div>
      ) : null}

      {ready && hud ? (
        <Hud
          hud={hud}
          introVisible={introVisible}
          toasts={toasts}
          banner={banner}
          showHint={showHint}
          scorecardOpen={scorecardOpen}
          onOpenScorecard={onOpenScorecard}
          onToggleMute={onToggleMute}
          onOrbit={onOrbit}
          onResetView={onResetView}
          onSwingStart={onSwingStart}
        />
      ) : null}

      {ready && hud && complete && !scorecardOpen ? (
        <CompleteModal
          hud={hud}
          total={complete.total}
          newRecord={complete.newRecord}
          onRestart={onRestart}
          onOpenScorecard={() => {
            engineRef.current?.uiSound();
            setScorecardOpen(true);
          }}
        />
      ) : null}

      {ready && hud && scorecardOpen ? (
        <ScorecardModal hud={hud} onClose={() => setScorecardOpen(false)} onSelectHole={onSelectHole} onRestart={onRestart} />
      ) : null}
    </main>
  );
}
