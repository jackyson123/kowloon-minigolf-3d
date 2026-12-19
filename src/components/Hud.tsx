"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import type { HudState } from "@/lib/game/engine";
import { scoreHole } from "@/lib/game/scoring";
import { PowerGauge } from "@/components/PowerGauge";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CardIcon,
  CloseIcon,
  FlagIcon,
  HandDragIcon,
  ResetIcon,
  SoundOffIcon,
  SoundOnIcon,
  StarIcon,
} from "@/components/icons";

export interface ToastItem {
  id: number;
  text: string;
  sub?: string;
  color?: string;
}

export interface BannerState {
  id: number;
  zh: string;
  en: string;
  stars: number;
  strokes: number;
  par: number;
  newBest: boolean;
  newStars: boolean;
  color: string;
}

interface HudProps {
  hud: HudState;
  introVisible: boolean;
  toasts: ToastItem[];
  banner: BannerState | null;
  showHint: boolean;
  scorecardOpen: boolean;
  onOpenScorecard: () => void;
  onToggleMute: () => void;
  onOrbit: (dAz: number, dEl: number) => void;
  onResetView: () => void;
  onSwingStart: (e: ReactPointerEvent<HTMLButtonElement>) => void;
}

function Stars({ n, max = 3 }: { n: number; max?: number }) {
  return (
    <span aria-label={`${n} / ${max} 星`}>
      {Array.from({ length: max }, (_, i) => (
        <StarIcon key={i} size={15} filled={i < n} style={{ opacity: i < n ? 1 : 0.22 }} />
      ))}
    </span>
  );
}

export function Hud({
  hud,
  introVisible,
  toasts,
  banner,
  showHint,
  scorecardOpen,
  onOpenScorecard,
  onToggleMute,
  onOrbit,
  onResetView,
  onSwingStart,
}: HudProps) {
  const aiming = hud.phase === "aiming";
  const totalStars = Math.min(27, hud.starsCollected);
  const maxStars = hud.results.length * 3;
  const swingSub = hud.aimActive ? (hud.aimCancel ? "放手取消" : "放手推桿") : aiming ? "向後拉" : hud.phase === "rolling" ? "滾動中" : "—";
  const swingMain = hud.aimActive && !hud.aimCancel ? `${Math.round(hud.aimPower * 100)}%` : "SWING";

  return (
    <div className="hud-layer" data-testid="hud">
      {/* ---------------- top bar ---------------- */}
      <div className="hud-top">
        <div className="hud-pill" data-testid="hole-pill">
          <span className="hud-hole-icon">
            <FlagIcon size={22} />
          </span>
          <span className="hud-hole-text">
            <span className="hud-hole-label" data-testid="hole-label">
              HOLE {hud.holeIndex + 1}/{9}
            </span>
            <span className="hud-hole-par">PAR {hud.par}</span>
          </span>
        </div>

        <div className="hud-strokes-wrap">
          <div className="hud-pill hud-strokes" data-testid="strokes-pill">
            <span className="hud-strokes-text">
              <span className="hud-strokes-label">
                STROKES <span className="hud-stroke-num" data-testid="strokes-value">{hud.strokes}</span>
              </span>
              <span className="hud-strokes-sub" data-testid="stars-total">
                ★ {totalStars}/{maxStars}
              </span>
            </span>
          </div>
          <div className="hud-buttons">
            <button
              type="button"
              className={`round-btn${scorecardOpen ? " active" : ""}`}
              onClick={onOpenScorecard}
              data-testid="open-scorecard"
              aria-label="成績表"
            >
              <CardIcon size={18} />
              <span>成績表</span>
            </button>
            <button
              type="button"
              className="round-btn icon-only"
              onClick={onToggleMute}
              data-testid="mute-button"
              aria-label={hud.muted ? "開啟聲音" : "靜音"}
              title={hud.muted ? "開啟聲音" : "靜音"}
            >
              {hud.muted ? <SoundOffIcon size={19} /> : <SoundOnIcon size={19} />}
            </button>
          </div>
        </div>
      </div>

      <div className="hud-title">KOWLOON ROOFTOP MINI-GOLF 3D</div>

      {/* ---------------- hole intro chip ---------------- */}
      {introVisible && !banner ? (
        <div className="hole-intro" data-testid="hole-intro">
          <div className="hole-intro-head">
            <span className="hole-intro-num">HOLE {hud.holeIndex + 1}</span>
            <span className="hole-intro-name">{hud.name}</span>
            <span className="hole-intro-en">{hud.nameEn}</span>
          </div>
          <div className="hole-intro-blurb">{hud.blurb}</div>
        </div>
      ) : null}

      {/* ---------------- toasts ---------------- */}
      {toasts.length > 0 ? (
        <div className="toast-wrap" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast" style={{ borderColor: t.color ? `${t.color}99` : undefined }}>
              <div className="toast-main" style={{ color: t.color ?? "#fff" }}>
                {t.text}
              </div>
              {t.sub ? (
                <div className="toast-sub" style={{ color: t.color ?? "rgba(255,244,220,0.8)" }}>
                  {t.sub}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {/* ---------------- hole result banner ---------------- */}
      {banner ? (
        <div className="result-banner" data-testid="result-banner">
          <div className="banner-zh">{banner.zh}</div>
          <div className="banner-en">{banner.en}</div>
          <div className="banner-stars">
            {Array.from({ length: 3 }, (_, i) => (
              <span key={i} className={i < banner.stars ? "" : "dim"}>
                ★
              </span>
            ))}
          </div>
          <div className="banner-line">
            {banner.strokes} 桿 · 標準桿 {banner.par}
          </div>
          {banner.newBest || banner.newStars ? <span className="banner-badge">✦ 新紀錄！</span> : null}
        </div>
      ) : null}

      {/* ---------------- bottom controls ---------------- */}
      <div className="hud-bottom">
        <div className="dpad" role="group" aria-label="視角控制">
          <button type="button" className="dpad-btn up" onClick={() => onOrbit(0, 0.09)} aria-label="鏡頭拉高" data-testid="cam-up">
            <ArrowUpIcon size={18} />
          </button>
          <button type="button" className="dpad-btn down" onClick={() => onOrbit(0, -0.09)} aria-label="鏡頭壓低" data-testid="cam-down">
            <ArrowDownIcon size={18} />
          </button>
          <button type="button" className="dpad-btn left" onClick={() => onOrbit(-0.24, 0)} aria-label="鏡頭向左轉" data-testid="cam-left">
            <ArrowLeftIcon size={18} />
          </button>
          <button type="button" className="dpad-btn right" onClick={() => onOrbit(0.24, 0)} aria-label="鏡頭向右轉" data-testid="cam-right">
            <ArrowRightIcon size={18} />
          </button>
          <button type="button" className="dpad-center" onClick={onResetView} aria-label="重設視角" title="重設視角" data-testid="cam-reset">
            <ResetIcon size={19} />
          </button>
          <span className="dpad-label">視角</span>
        </div>

        <div className="swing-cluster">
          <PowerGauge power={hud.aimPower} active={hud.aimActive} cancel={hud.aimCancel} />
          <button
            type="button"
            className={`swing-btn${hud.aimActive ? " dragging" : ""}${hud.aimActive && hud.aimCancel ? " cancel" : ""}`}
            onPointerDown={onSwingStart}
            disabled={!aiming}
            data-testid="swing-button"
            aria-label="按住向後拉再放手推桿"
          >
            <span className="swing-main">{swingMain}</span>
            <span className="swing-sub">{swingSub}</span>
          </button>
        </div>
      </div>

      {/* ---------------- first-shot drag hint ---------------- */}
      {showHint && aiming && !hud.aimActive ? (
        <div className="drag-hint" data-testid="drag-hint">
          <span className="hint-arrow">
            <HandDragIcon size={16} />
          </span>
          <span>
            按住畫面（或橙色掣）向後拉，再放手推桿
            <small>向後拉再放手 · 拖返原位取消</small>
          </span>
        </div>
      ) : null}
    </div>
  );
}

export { Stars, scoreHole, CloseIcon };
