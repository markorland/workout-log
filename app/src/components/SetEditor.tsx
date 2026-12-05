import { useEffect, useRef, useState } from 'react'
import { breakdownText, countsFor, fmtPlates, isLoadable, loadableNeighbors, pickerPlates, platesFromCounts, weightFromCounts } from '../lib/plates'
import { fmtLb } from '../lib/targets'
import type { Settings } from '../lib/types'
import { useScrollLock } from '../lib/useScrollLock'

interface Props {
  title: string
  initialWeight: number | null
  initialReps: number | null
  onSave: (weight: number | null, reps: number | null, completed: boolean) => Promise<void>
  onCancel: () => void
  /** Plate settings for barbell lifts; null means don't check loadability. */
  plateSettings?: Pick<Settings, 'bar_weight_lb' | 'fractional_plates'> | null
}

const toNum = (s: string): number | null => {
  const n = Number(s.replace(',', '.'))
  return s.trim() === '' || Number.isNaN(n) ? null : n
}

/**
 * Weight/reps editor. Opens near the top so the keyboard never covers it.
 * Fields start empty with the current value shown in gray: typing replaces
 * it, and leaving a field empty keeps the gray value.
 */
export default function SetEditor({ title, initialWeight, initialReps, onSave, onCancel, plateSettings }: Props) {
  useScrollLock()
  const weightRef = useRef<HTMLInputElement>(null)
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('')
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState<{ typed: number; below: number | null; above: number | null } | null>(null)
  // Plates per side for the picker; kept in step with the weight box both ways.
  const [counts, setCounts] = useState<Record<string, number>>(() => (plateSettings ? countsFor(initialWeight, plateSettings) : {}))
  // After Clear: the box is empty (gray value showing) and no plates are picked,
  // so the breakdown line stays hidden until you type or pick plates.
  const [cleared, setCleared] = useState(false)
  const shownWeight = toNum(weight) ?? (cleared ? null : initialWeight)
  // The line confirms what's on the bar: the picked plates when they make the
  // weight shown, otherwise the plate math for the typed weight.
  const picked = platesFromCounts(counts)
  const breakdown =
    plateSettings && picked.length && shownWeight !== null && Math.abs(weightFromCounts(counts, plateSettings) - shownWeight) < 0.001
      ? `Per side: ${fmtPlates(picked)}`
      : plateSettings
        ? breakdownText(shownWeight, plateSettings)
        : null

  useEffect(() => {
    // Focus without letting the browser scroll the page.
    weightRef.current?.focus({ preventScroll: true })
  }, [])

  async function save(completed: boolean, weightOverride?: number) {
    const w = weightOverride ?? toNum(weight) ?? initialWeight
    // A barbell weight the plates can't make: ask before saving.
    if (completed && weightOverride === undefined && plateSettings && w !== null && w > plateSettings.bar_weight_lb && !isLoadable(w, plateSettings)) {
      setWarn({ typed: w, ...loadableNeighbors(w, plateSettings) })
      return
    }
    setBusy(true)
    try {
      await onSave(w, toNum(reps) ?? initialReps, completed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-backdrop top" onClick={onCancel}>
      <div className="sheet dialog" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save(true)
          }}
        >
          <div className="fields">
            <label>
              Weight (lb)
              <input
                ref={weightRef}
                inputMode="decimal"
                enterKeyHint="next"
                placeholder={initialWeight === null ? '—' : fmtLb(initialWeight)}
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value)
                  setWarn(null)
                  if (plateSettings) setCounts(countsFor(toNum(e.target.value) ?? (cleared ? null : initialWeight), plateSettings))
                }}
              />
            </label>
            <label>
              Reps
              <input
                inputMode="numeric"
                enterKeyHint="done"
                placeholder={initialReps === null ? '—' : String(initialReps)}
                value={reps}
                onChange={(e) => setReps(e.target.value)}
              />
            </label>
          </div>
          {/* Always there for barbell lifts (just "Per side:" with no weight) so the editor doesn't jump. */}
          {plateSettings && <p className="plate-breakdown">{breakdown ?? 'Per side:'}</p>}
          {warn ? (
            <div className="plate-warn" role="alert">
              <b>The plates can’t make {fmtLb(warn.typed)} lb.</b>
              <div className="plate-warn-actions">
                {warn.below !== null && (
                  <button type="button" onClick={() => void save(true, warn.below!)}>
                    Use {fmtLb(warn.below)} lb
                  </button>
                )}
                {warn.above !== null && (
                  <button type="button" onClick={() => void save(true, warn.above!)}>
                    Use {fmtLb(warn.above)} lb
                  </button>
                )}
                <button type="button" onClick={() => void save(true, warn.typed)}>
                  Keep {fmtLb(warn.typed)} lb
                </button>
              </div>
            </div>
          ) : (
            <p className="hint muted">Type to replace the gray value, or leave it to keep it.</p>
          )}
          <div className="sheet-actions">
            <button type="button" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="button" onClick={() => void save(false)} disabled={busy}>
              Not done
            </button>
            <button type="submit" className="primary" disabled={busy}>
              Done
            </button>
          </div>
          {plateSettings && (
            <PlatePicker
              counts={counts}
              settings={plateSettings}
              canClear={Object.keys(counts).length > 0 || weight !== ''}
              onChange={(next) => {
                const empty = Object.keys(next).length === 0
                setCounts(next)
                // Last plate off: back to a blank box (gray value), like Clear, not "45".
                setWeight(empty ? '' : fmtLb(weightFromCounts(next, plateSettings)))
                setCleared(empty)
                setWarn(null)
                weightRef.current?.blur() // close the keyboard so the whole picker shows
              }}
              onClear={() => {
                setCounts({})
                setWeight('') // back to the gray value
                setCleared(true)
                setWarn(null)
                weightRef.current?.blur()
              }}
            />
          )}
        </form>
      </div>
    </div>
  )
}

/** Plates on ONE side, with − and + for each; the weight box follows. */
function PlatePicker({
  counts,
  settings,
  canClear,
  onChange,
  onClear,
}: {
  counts: Record<string, number>
  settings: Pick<Settings, 'bar_weight_lb' | 'fractional_plates'>
  canClear: boolean
  onChange: (next: Record<string, number>) => void
  onClear: () => void
}) {
  const step = (w: number, delta: number) => {
    const key = String(w)
    const n = Math.max(0, (counts[key] ?? 0) + delta)
    const next = { ...counts }
    if (n) next[key] = n
    else delete next[key]
    onChange(next)
  }
  const plates = pickerPlates(settings)
  return (
    <div className="plate-picker">
      <div className="plate-picker-title">
        <span>
          Plates per side <span className="muted">· {fmtLb(settings.bar_weight_lb)} lb bar</span>
        </span>
        <button
          type="button"
          className="pp-clear"
          aria-label="Clear all plates and the weight"
          disabled={!canClear}
          onClick={onClear}
        >
          Clear
        </button>
      </div>
      {/* Two columns, big plates | 2.5 lb and fractional, so the editor fits on one screen. */}
      <div className="pp-grid">
        {[plates.filter((p) => p.weight >= 5), plates.filter((p) => p.weight < 5)].map((col, i) => (
          <div key={i} className="pp-col">
            {col.map(({ weight: w, max }) => {
              const n = counts[String(w)] ?? 0
              return (
                <div key={w} className="pp-row">
                  <span className="pp-weight">{fmtLb(w)}</span>
                  <button type="button" aria-label={`Remove a ${fmtLb(w)} lb plate`} disabled={n === 0} onClick={() => step(w, -1)}>
                    −
                  </button>
                  <span className={n ? 'pp-count on' : 'pp-count'}>{n}</span>
                  <button
                    type="button"
                    aria-label={`Add a ${fmtLb(w)} lb plate`}
                    disabled={max !== null && n >= max}
                    onClick={() => step(w, 1)}
                  >
                    +
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
