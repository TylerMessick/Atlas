/**
 * How long a pause counts as "he has stopped talking". Shorter answers faster
 * but cuts in on thinking pauses. The ears wait this long before handing a
 * sentence over, so the response timings add it back in.
 */
export const SILENCE_SECS = 0.6;

/**
 * When the ears judge for themselves that a thought is finished, this is the
 * longest pause they sit through before handing it over anyway. It can be
 * generous because a finished sentence is handed over without waiting for it.
 */
export const PAUSE_SECS = 1.2;
