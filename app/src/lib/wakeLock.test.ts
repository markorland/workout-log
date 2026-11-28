import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_MS, keepScreenOn } from './wakeLock'

// Minimal stand-ins for document and navigator.wakeLock (tests run in node).
class FakeSentinel extends EventTarget {
  released = false
  async release() {
    if (this.released) return
    this.released = true
    this.dispatchEvent(new Event('release'))
  }
}

let doc: EventTarget & { visibilityState: string }
let requests: FakeSentinel[]

const held = () => requests.filter((s) => !s.released).length
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  requests = []
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', {
    wakeLock: {
      request: async () => {
        const s = new FakeSentinel()
        requests.push(s)
        return s
      },
    },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('keep the screen on', () => {
  it('holds the lock while in use and lets go after 10 idle minutes', async () => {
    const stop = keepScreenOn()
    await flush()
    expect(held()).toBe(1)

    await vi.advanceTimersByTimeAsync(IDLE_MS - 60_000)
    doc.dispatchEvent(new Event('pointerdown')) // a tap resets the idle clock
    await vi.advanceTimersByTimeAsync(IDLE_MS - 60_000)
    expect(held()).toBe(1)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(held()).toBe(0) // idle: the screen may sleep

    doc.dispatchEvent(new Event('pointerdown')) // next touch takes it again
    await flush()
    expect(held()).toBe(1)
    stop()
    await flush()
    expect(held()).toBe(0)
  })

  it('takes the lock again when the app comes back (iOS drops it when hidden)', async () => {
    keepScreenOn()
    await flush()
    doc.visibilityState = 'hidden'
    await requests[0].release() // what the browser does on hide
    expect(held()).toBe(0)
    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(held()).toBe(1)
  })

  it('never holds two locks at once', async () => {
    keepScreenOn()
    doc.dispatchEvent(new Event('pointerdown'))
    doc.dispatchEvent(new Event('scroll'))
    await flush()
    expect(requests.length).toBe(1)
  })

  it('does nothing where the browser has no wake lock', () => {
    vi.stubGlobal('navigator', {})
    expect(() => keepScreenOn()()).not.toThrow()
  })
})
