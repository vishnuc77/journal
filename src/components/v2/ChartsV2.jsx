import { useState } from 'react'
import { formatUsd } from '../../lib/v2/tradeMath'

export function EquityCurveV2({ points }) {
  const [hovered, setHovered] = useState(null)

  if (!points || points.length < 2) {
    return (
      <div className="v2-card v2-muted" style={{ textAlign: 'center', padding: 36 }}>
        Need at least 2 closed trades to render an equity curve.
      </div>
    )
  }

  const width = 760
  const height = 220
  const padX = 16
  const padY = 18

  const values = points.map((p) => p.cumulativePnl)
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const range = max - min || 1
  const usableW = width - padX * 2
  const usableH = height - padY * 2

  const toX = (i) => padX + (i / (points.length - 1)) * usableW
  const toY = (v) => padY + usableH - ((v - min) / range) * usableH

  const zeroY = toY(0)
  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.cumulativePnl).toFixed(1)}`)
    .join(' ')
  const areaPath = `${linePath} L${toX(points.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${toX(0).toFixed(1)},${zeroY.toFixed(1)} Z`
  const last = points[points.length - 1].cumulativePnl
  const strokeColor = last >= 0 ? 'var(--long)' : 'var(--short)'
  const fillColor = last >= 0 ? 'var(--long-soft)' : 'var(--short-soft)'

  return (
    <div className="v2-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span className="v2-muted">
          {hovered
            ? `#${hovered.index} · ${hovered.trade_day} · ${hovered.setup} · Trade ${formatUsd(hovered.pnl)} · Equity ${formatUsd(hovered.cumulativePnl)}`
            : 'Hover points to inspect individual trades'}
        </span>
        <span className={`v2-mono ${last >= 0 ? 'v2-long' : 'v2-short'}`} style={{ fontWeight: 600 }}>
          {formatUsd(last)}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 220, display: 'block' }}>
        <line
          x1={padX}
          y1={zeroY}
          x2={width - padX}
          y2={zeroY}
          stroke="var(--border-strong)"
          strokeDasharray="4 4"
        />
        <path d={areaPath} fill={fillColor} />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.2" />
        {points.map((p, i) => (
          <circle
            key={p.id || i}
            cx={toX(i)}
            cy={toY(p.cumulativePnl)}
            r={hovered?.index === p.index ? 5 : 3}
            fill={p.pnl >= 0 ? 'var(--long)' : 'var(--short)'}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHovered(p)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}
      </svg>
    </div>
  )
}

export function MaeMfeScatter({ points }) {
  const [hovered, setHovered] = useState(null)

  if (!points || points.length === 0) {
    return (
      <div className="v2-card v2-muted" style={{ textAlign: 'center', padding: 32 }}>
        Enter MAE and MFE prices on trades to view the excursion scatter plot.
      </div>
    )
  }

  const width = 560
  const height = 220
  const pad = 28

  const maxMae = Math.max(1, ...points.map((p) => Math.max(0, p.maePct)))
  const maxMfe = Math.max(1, ...points.map((p) => Math.max(0, p.mfePct)))

  const toX = (mae) => pad + (Math.max(0, mae) / maxMae) * (width - pad * 2)
  const toY = (mfe) => height - pad - (Math.max(0, mfe) / maxMfe) * (height - pad * 2)

  return (
    <div className="v2-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span className="v2-muted">
          {hovered
            ? `${hovered.trade_day} · ${hovered.setup} · MAE ${hovered.maePct}% · MFE ${hovered.mfePct}% · ${formatUsd(hovered.pnl)}`
            : 'X: MAE % (adverse) · Y: MFE % (favorable)'}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 220, display: 'block' }}>
        <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="var(--border-strong)" />
        <line x1={pad} y1={pad} x2={pad} y2={height - pad} stroke="var(--border-strong)" />
        {points.map((p, i) => (
          <circle
            key={p.id || i}
            cx={toX(p.maePct)}
            cy={toY(p.mfePct)}
            r={hovered?.id === p.id ? 6 : 4}
            fill={p.isWin ? 'var(--long)' : 'var(--short)'}
            fillOpacity={0.85}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHovered(p)}
            onMouseLeave={() => setHovered(null)}
          />
        ))}
      </svg>
    </div>
  )
}
