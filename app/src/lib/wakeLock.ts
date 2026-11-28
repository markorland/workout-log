/**
 * Keep the screen on while the app is open and being used (Screen Wake Lock
 * API). The lock is let go after IDLE_MS with no taps, scrolling or typing, so
 * a phone left on the bench can still sleep; the next touch takes it again.
 *
 * Needs HTTPS (the Tailscale address); on plain HTTP or an older browser it
 * quietly does nothing. iOS drops the lock whenever the app is hidden, so it's
 * taken again when the app comes back.
 */
export const IDLE_MS = 10 * 60 * 1000

export function keepScreenOn(): () => void {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => {}
  let sentinel: WakeLockSentinel | null = null
  let pending = false
  let stopped = false
  let idleTimer: ReturnType<typeof setTimeout> | undefined

  const acquire = async () => {
    if (stopped || sentinel || pending || document.visibilityState !== 'visible') return
    pending = true
    try {
      const s = await navigator.wakeLock.request('screen')
      if (stopped) {
        void s.release()
        return
      }
      sentinel = s
      s.addEventListener('release', () => {
        if (sentinel === s) sentinel = null
      })
    } catch {
      // Refused (e.g. Low Power Mode); try again on the next touch.
    } finally {
      pending = false
    }
  }

  const release = () => {
    const s = sentinel
    sentinel = null
    void s?.release()
  }

  const activity = () => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(release, IDLE_MS)
    void acquire()
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') activity()
  }

  const events = ['pointerdown', 'keydown', 'scroll'] as const
  for (const e of events) document.addEventListener(e, activity, { capture: true, passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  activity()

  return () => {
    stopped = true
    clearTimeout(idleTimer)
    for (const e of events) document.removeEventListener(e, activity, { capture: true })
    document.removeEventListener('visibilitychange', onVisibility)
    release()
  }
}
