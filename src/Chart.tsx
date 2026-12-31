import { useEffect, useRef, useState } from 'react'
import { num, ticks } from './lib'

export type Point = { label: string; value: number | null }

/** One series over weeks: columns for totals, a line for measurements. */
export function Chart({ title, unit, points, kind, empty }: {
  title: string; unit: string; points: Point[]; kind: 'column' | 'line'; empty: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width)))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])

  const vals = points.flatMap(p => (p.value === null ? [] : [p.value]))
  const has = kind === 'column' ? vals.some(v => v > 0) : vals.length > 0
  const H = 170, top = 18, bottom = 24, left = 44, right = 14
  const t = has ? ticks(Math.min(...vals), Math.max(...vals), kind === 'column') : [0, 1]
  const lo = t[0], hi = t[t.length - 1]
  const band = (w - left - right) / points.length
  const x = (i: number) => left + band * (i + 0.5)
  const y = (v: number) => top + (H - top - bottom) * (1 - (v - lo) / (hi - lo))
  const marks = points.flatMap((p, i) => (p.value === null ? [] : [{ i, v: p.value }]))
  const lastMark = marks[marks.length - 1]
  const bw = Math.min(24, band - 2)
  const show = hover !== null && points[hover] ? points[hover] : null
  const text = (v: number | null) => (v === null ? 'No entry' : `${num(v)} ${unit}`)

  return (
    <figure className="card chart">
      <figcaption>{title} <span className="muted">({unit})</span></figcaption>
      <div ref={box} className="plot">
        {!has ? <p className="center muted">{empty}</p> : <>
          <svg width={w} height={H} role="img" aria-label={`${title}. Latest: ${text(lastMark?.v ?? null)}. All values are in the table below.`}
            onPointerLeave={() => setHover(null)}
            onPointerMove={e => {
              const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / band)
              setHover(i >= 0 && i < points.length ? i : null)
            }}>
            {t.map(v => <g key={v}><line className={v === lo ? 'axis' : 'gridline'} x1={left} x2={w - right} y1={y(v)} y2={y(v)} />
              <text x={left - 6} y={y(v) + 4} textAnchor="end">{hi >= 10000 ? (v ? `${num(v / 1000)}K` : 0) : num(v, 2)}</text></g>)}
            {points.map((p, i) => (points.length - 1 - i) % Math.ceil(56 / band) === 0 &&
              <text key={i} x={x(i)} y={H - 6} textAnchor={i === points.length - 1 ? 'end' : 'middle'} dx={i === points.length - 1 ? band / 2 : 0}>{p.label}</text>)}
            {hover !== null && <line className="axis" x1={x(hover)} x2={x(hover)} y1={top} y2={H - bottom} />}
            {kind === 'column' ? marks.filter(m => m.v > 0).map(({ i, v }) => {
              const r = Math.min(4, bw / 2, y(lo) - y(v)), a = x(i) - bw / 2, b = a + bw
              return <path key={i} className="mark" opacity={hover === null || hover === i ? 1 : 0.55}
                d={`M${a},${y(lo)}V${y(v) + r}Q${a},${y(v)} ${a + r},${y(v)}H${b - r}Q${b},${y(v)} ${b},${y(v) + r}V${y(lo)}Z`} />
            }) : <>
              <polyline className="line" points={marks.map(m => `${x(m.i)},${y(m.v)}`).join(' ')} />
              {marks.map(m => <circle key={m.i} className="dot" cx={x(m.i)} cy={y(m.v)} r={m.i === hover ? 6 : 4} />)}
            </>}
            {lastMark && lastMark.v > 0 && hover === null &&
              <text className="value" x={Math.min(x(lastMark.i), w - right)} y={y(lastMark.v) - 8} textAnchor={lastMark.i > points.length - 3 ? 'end' : 'middle'}
                dx={lastMark.i > points.length - 3 ? bw / 2 : 0}>{num(lastMark.v)}</text>}
          </svg>
          {show && <div className="tip" style={{ left: Math.max(60, Math.min(w - 60, x(hover!))) }}><strong>{text(show.value)}</strong><br />Week of {show.label}</div>}
        </>}
      </div>
      {has && <details><summary>Show as table</summary><table><thead><tr><th>Week of</th><th>{unit}</th></tr></thead>
        <tbody>{points.map((p, i) => <tr key={i}><td>{p.label}</td><td>{p.value === null ? '–' : num(p.value)}</td></tr>)}</tbody></table></details>}
    </figure>
  )
}
