/**
 * How long a pause counts as "he has stopped talking". Shorter answers faster
 * but cuts in on thinking pauses. The ears wait this long before handing a
 * sentence over, so the response timings add it back in.
 */
export const SILENCE_SECS = 0.6;
