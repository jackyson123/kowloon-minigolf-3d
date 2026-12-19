"use client";

import { HOLES, TOTAL_PAR } from "@/lib/game/holes";
import type { HudState } from "@/lib/game/engine";
import { formatVsPar, rankFor, scoreHole, totalStars, type ScoreKey } from "@/lib/game/scoring";
import { CloseIcon, StarIcon, TrophyIcon } from "@/components/icons";

interface ScorecardProps {
  hud: HudState;
  onClose: () => void;
  onSelectHole: (index: number) => void;
  onRestart: () => void;
}

function StarRow({ n }: { n: number }) {
  return (
    <span className="col-stars" aria-label={`${n} / 3 星`}>
      {Array.from({ length: 3 }, (_, i) => (
        <span key={i} className={i < n ? "" : "dim"}>
          ★
        </span>
      ))}
    </span>
  );
}

function labelClass(key: ScoreKey): string {
  if (key === "ace" || key === "eagle" || key === "birdie") return "good";
  if (key === "par") return "";
  return "bad";
}

export function ScorecardModal({ hud, onClose, onSelectHole, onRestart }: ScorecardProps) {
  const total = hud.totalStrokes;
  const diff = total - hud.totalPar;
  const best = hud.progress.bestTotal;
  const stars = Math.min(27, totalStars(hud.progress));

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="成績表" data-testid="scorecard-modal" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2 className="modal-title">九龍天台成績表</h2>
            <div className="modal-subtitle">Scorecard · Hole Select</div>
          </div>
          <button type="button" className="round-btn icon-only" onClick={onClose} aria-label="閂成績表" data-testid="close-scorecard">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="score-summary">
          <div className="score-stat">
            <div className="stat-label">已完成</div>
            <div className="stat-value">
              {hud.completed}/{HOLES.length}
            </div>
          </div>
          <div className="score-stat">
            <div className="stat-label">總桿數</div>
            <div className="stat-value">{total}</div>
          </div>
          <div className="score-stat">
            <div className="stat-label">對標準桿</div>
            <div className={`stat-value ${diff <= 0 ? "good" : ""}`}>{formatVsPar(diff)}</div>
          </div>
          <div className="score-stat">
            <div className="stat-label">星星</div>
            <div className="stat-value gold">
              ★ {stars}/{hud.results.length * 3}
            </div>
          </div>
        </div>

        <div className="score-head" aria-hidden="true">
          <span>洞</span>
          <span className="h-name">球洞</span>
          <span>PAR</span>
          <span>桿</span>
          <span>星</span>
          <span>跳去</span>
        </div>

        <div className="score-table" data-testid="scorecard-table">
          {HOLES.map((h, i) => {
            const r = hud.results[i];
            const info = r ? scoreHole(r.strokes, h.par) : null;
            const bestHole = hud.progress.bestHole[h.id];
            const isCurrent = i === hud.holeIndex;
            return (
              <div key={h.id} className={`score-row${isCurrent ? " current" : ""}`} data-testid={`score-row-${i}`}>
                <span className="col-num">{h.id}</span>
                <span className="col-name">
                  <b>{h.name}</b>
                  {r && info ? (
                    <span className={`name-score ${labelClass(info.key)}`}>
                      {info.zh} · {info.en}
                    </span>
                  ) : (
                    <span>{h.nameEn}</span>
                  )}
                </span>
                <span className="col-par">{h.par}</span>
                <span className="col-strokes" data-testid={`score-strokes-${i}`}>
                  {r ? r.strokes : isCurrent && hud.strokes > 0 ? hud.strokes : "—"}
                </span>
                <StarRow n={r ? r.stars : 0} />
                <button
                  type="button"
                  className="col-play"
                  onClick={() => onSelectHole(i)}
                  data-testid={`play-hole-${i}`}
                  aria-label={`去打第 ${h.id} 洞 ${h.name}`}
                >
                  {isCurrent ? "重打" : "打呢洞"}
                  {bestHole ? <span title="最佳桿數"> · 最佳{bestHole}</span> : null}
                </button>
              </div>
            );
          })}
        </div>

        <div className="score-total">
          <span>
            總桿數 <b>{total}</b> · 標準桿 {TOTAL_PAR} · 對標準 <b>{formatVsPar(diff)}</b>
          </span>
          <span className="total-stars">
            ★ {stars}/27 · 最佳總桿 {best !== null ? `${best} 桿` : "未有紀錄"}
          </span>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onRestart} data-testid="restart-round">
            由頭重玩 9 洞
          </button>
          <button type="button" className="btn primary" onClick={onClose} data-testid="resume-play">
            繼續打
          </button>
        </div>
      </div>
    </div>
  );
}

interface CompleteProps {
  hud: HudState;
  total: number;
  newRecord: boolean;
  onRestart: () => void;
  onOpenScorecard: () => void;
}

export function CompleteModal({ hud, total, newRecord, onRestart, onOpenScorecard }: CompleteProps) {
  const diff = total - TOTAL_PAR;
  const rank = rankFor(total, TOTAL_PAR);
  const stars = Math.min(27, totalStars(hud.progress));
  const best = hud.progress.bestTotal;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="九洞完成" data-testid="complete-modal">
      <div className="complete-card">
        <div className="complete-emoji">{rank.emoji}</div>
        <div className="complete-rank-zh">{rank.zh}</div>
        <div className="complete-rank-en">{rank.en}</div>
        <div className="complete-line">{rank.line}</div>

        <div className="complete-stats">
          <div className="score-stat">
            <div className="stat-label">總桿數</div>
            <div className="stat-value" data-testid="final-total">
              {total}
            </div>
          </div>
          <div className="score-stat">
            <div className="stat-label">對標準桿</div>
            <div className={`stat-value ${diff <= 0 ? "good" : ""}`} data-testid="final-vs-par">
              {formatVsPar(diff)}
            </div>
          </div>
          <div className="score-stat">
            <div className="stat-label">星星</div>
            <div className="stat-value gold">
              ★ {stars}/27
            </div>
          </div>
        </div>

        <div className="complete-hole-strip">
          {HOLES.map((h, i) => {
            const r = hud.results[i];
            if (!r) return null;
            const d = r.strokes - h.par;
            return (
              <div key={h.id} className={`complete-hole-chip ${d < 0 ? "under" : d > 0 ? "over" : ""}`} title={`${h.name}：${r.strokes} 桿`}>
                {r.strokes}
                <small>{d === 0 ? "PAR" : formatVsPar(d)}</small>
              </div>
            );
          })}
        </div>

        {newRecord ? (
          <div className="score-total" style={{ justifyContent: "center" }}>
            <span>
              <TrophyIcon size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
              新紀錄！最佳總桿 <b>{best}</b> 桿
            </span>
          </div>
        ) : (
          <div className="complete-line" style={{ marginTop: 12 }}>
            <StarIcon size={14} filled style={{ verticalAlign: "-2px", color: "var(--amber)" }} /> 最佳總桿 {best !== null ? `${best} 桿` : "未有紀錄"}
          </div>
        )}

        <div className="modal-actions" style={{ justifyContent: "center" }}>
          <button type="button" className="btn" onClick={onOpenScorecard} data-testid="complete-scorecard">
            睇成績表
          </button>
          <button type="button" className="btn primary" onClick={onRestart} data-testid="play-again">
            再打一場 9 洞
          </button>
        </div>
      </div>
    </div>
  );
}
