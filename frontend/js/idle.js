// Work for the gaps between frames. Safari has no idle callback, so there it gets short turns.
const native = !!window.requestIdleCallback
const whenIdle = native
  ? (work, timeout) => requestIdleCallback(work, timeout ? { timeout } : undefined)
  : (work) =>
      setTimeout(() => {
        const end = performance.now() + 8
        work({ timeRemaining: () => Math.max(0, end - performance.now()) })
      }, 30)
const cancelIdle = native ? (id) => cancelIdleCallback(id) : clearTimeout

export { whenIdle, cancelIdle }
