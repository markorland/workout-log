import { describe, expect, it } from 'vitest'
import { breakdownText, countsFor, platesFromCounts, fmtPlates, isLoadable, loadableNeighbors, pickerPlates, platesFor, weightFromCounts } from './plates'

describe('plate math', () => {
  it('matches the plan example: 89.5 lb = bar + 22.25 per side (15, 5, 1, 0.75, 0.5)', () => {
    const p = platesFor(89.5)
    expect(p.perSide.reduce((a, b) => a + b, 0)).toBe(22.25)
    expect(p.total).toBe(89.5)
    expect(p.diff).toBe(0)
    expect(fmtPlates(p.perSide)).toBe('15 · 5 · 1 · 0.75 · 0.5')
  })

  it('uses the fewest plates', () => {
    expect(platesFor(135).perSide).toEqual([45]) // classic plate
    expect(platesFor(225).perSide).toEqual([45, 45])
    expect(platesFor(185).perSide).toEqual([45, 25])
    expect(platesFor(115).perSide).toEqual([35])
    expect(platesFor(75).perSide).toEqual([15]) // 15 lb plates
    expect(platesFor(165).perSide).toEqual([45, 15])
  })

  it('bar only, and below the bar', () => {
    expect(platesFor(45)).toEqual({ perSide: [], total: 45, diff: 0 })
    expect(platesFor(30).perSide).toEqual([])
  })

  it('uses each fractional pair at most once per side', () => {
    // 47.5 = bar + 1.25 per side: 1 + 0.25 (not 0.75 + 0.5, which is more plates? same count -> heavier first)
    expect(platesFor(47.5).perSide).toEqual([1, 0.25])
    const p = platesFor(50) // 2.5 per side: one 2.5 plate beats 1+0.75+0.5+0.25
    expect(p.perSide).toEqual([2.5])
  })

  it('a typed weight the plates cannot make loads the nearest one and reports the difference', () => {
    const p = platesFor(100.3)
    expect(p.total).toBe(100.5)
    expect(p.diff).toBeCloseTo(-0.2, 5)
  })

  it('spots weights the plates cannot make and offers the nearest ones', () => {
    expect(isLoadable(89.5)).toBe(true)
    expect(isLoadable(100.3)).toBe(false)
    expect(loadableNeighbors(100.3)).toEqual({ below: 100, above: 100.5 })
    const none = { bar_weight_lb: 45, fractional_plates: {} }
    expect(isLoadable(92, none)).toBe(false)
    expect(loadableNeighbors(92, none)).toEqual({ below: 90, above: 95 })
  })

  it('without fractional plates, falls back to 2.5 lb steps', () => {
    const p = platesFor(89.6, { bar_weight_lb: 45, fractional_plates: {} })
    expect(p.total).toBe(90)
    expect(p.perSide).toEqual([15, 5, 2.5])
  })
})

describe('set editor plates', () => {
  it('lists standard plates without a limit and fractional plates one per side', () => {
    expect(pickerPlates()).toEqual([
      { weight: 45, max: null }, { weight: 35, max: null }, { weight: 25, max: null }, { weight: 15, max: null }, { weight: 10, max: null },
      { weight: 5, max: null }, { weight: 2.5, max: null }, { weight: 1, max: 1 }, { weight: 0.75, max: 1 },
      { weight: 0.5, max: 1 }, { weight: 0.25, max: 1 },
    ])
  })

  it('turns a weight into counts per side and back', () => {
    expect(countsFor(137.5)).toEqual({ '45': 1, '1': 1, '0.25': 1 })
    expect(weightFromCounts({ '45': 1, '1': 1 })).toBe(137)
    const c = countsFor(225)
    expect(c).toEqual({ '45': 2 })
    expect(weightFromCounts(c)).toBe(225)
    expect(weightFromCounts({})).toBe(45)
    expect(countsFor(45)).toEqual({})
    expect(countsFor(null)).toEqual({})
  })

  it('round-trips every loadable weight from the bar to 315 lb', () => {
    for (let w = 45; w <= 315; w += 0.5) {
      if (!isLoadable(w)) continue
      expect(weightFromCounts(countsFor(w))).toBe(w)
    }
  })

  it('a weight the plates cannot make uses the nearest one', () => {
    expect(weightFromCounts(countsFor(137.4))).toBe(137.5)
  })

  it('breakdown line', () => {
    expect(breakdownText(null)).toBeNull()
    expect(breakdownText(20)).toBeNull()
    expect(breakdownText(45)).toBe('Empty bar (45 lb)')
    expect(breakdownText(225)).toBe('Per side: 45 · 45')
    expect(breakdownText(137.5)).toBe('Per side: 45 · 1 · 0.25')
    expect(breakdownText(137.4)).toBe("Can't make 137.4 lb exactly; nearest 137.5 lb. Per side: 45 · 1 · 0.25")
  })
})

it('lists picked plates heaviest first', () => {
  expect(platesFromCounts({ '10': 2, '25': 1, '0.5': 1 })).toEqual([25, 10, 10, 0.5])
  expect(platesFromCounts({})).toEqual([])
})
