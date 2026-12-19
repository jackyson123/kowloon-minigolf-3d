"use client";

interface PowerGaugeProps {
  power: number;
  active: boolean;
  cancel: boolean;
}

/** Quarter-arc power meter that wraps the SWING button (bottom-right), like the pitched preview. */
export function PowerGauge({ power, active, cancel }: PowerGaugeProps) {
  const shown = active && !cancel ? Math.max(0, Math.min(1, power)) : 0;
  // pathLength=100 lets the dash math speak in percent
  const path = "M 34 112 A 104 104 0 0 1 138 8";
  // needle position along the arc: angle from 180° (left) to 270° (up), centre (138,112) r=104
  const ang = Math.PI * (1 + (active ? Math.max(0.02, Math.min(1, cancel ? 0.02 : power)) : 0) * 0.5);
  const nx = 138 + Math.cos(ang) * 104;
  const ny = 112 + Math.sin(ang) * 104;

  return (
    <svg className="power-gauge" viewBox="0 0 160 128" aria-hidden="true">
      <defs>
        <linearGradient id="pg-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#4fe3ff" />
          <stop offset="38%" stopColor="#58f08a" />
          <stop offset="68%" stopColor="#ffe14d" />
          <stop offset="88%" stopColor="#ff9a3c" />
          <stop offset="100%" stopColor="#ff5a4d" />
        </linearGradient>
        <filter id="pg-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* track */}
      <path d={path} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="11" strokeLinecap="round" />
      <path d={path} fill="none" stroke="rgba(13,16,42,0.7)" strokeWidth="6" strokeLinecap="round" />
      {/* value */}
      {shown > 0.001 ? (
        <path
          d={path}
          fill="none"
          stroke="url(#pg-grad)"
          strokeWidth="9"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${shown * 100} 100`}
          filter="url(#pg-glow)"
        />
      ) : null}
      {/* needle dot */}
      <circle
        cx={active && !cancel ? nx : 34}
        cy={active && !cancel ? ny : 112}
        r={active && !cancel ? 5.5 : 3.5}
        fill={cancel ? "#9aa4bd" : "#fff8e8"}
        stroke={cancel ? "#5a6580" : active ? "#ffb43c" : "rgba(255,255,255,0.5)"}
        strokeWidth="2.5"
      />
      {active && !cancel ? (
        <text
          x="150"
          y="70"
          textAnchor="end"
          fontSize="13"
          fontWeight="900"
          fill="#fff"
          fontFamily="Orbitron, monospace"
        >
          {Math.round(shown * 100)}%
        </text>
      ) : null}
    </svg>
  );
}
