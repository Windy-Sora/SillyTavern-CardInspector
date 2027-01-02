// Bound main-thread occupancy by elapsed time, not by the number of strings.
function yieldTask() {
    if (typeof globalThis.scheduler?.yield === 'function') return globalThis.scheduler.yield();
    return new Promise((resolve) => setTimeout(resolve, 0));
}
export function timeSlice(signal, { now = () => performance.now(), pause = yieldTask, ms = 8 } = {}) {
    let deadline = now() + ms;
    async function resume() {
        await pause();
        signal.throwIfAborted();
        deadline = now() + ms;
    }
    return () => {
        signal.throwIfAborted();
        return now() >= deadline ? resume() : null;
    };
}
