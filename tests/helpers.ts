import type { Ctx } from '../src/core';

/** Tests run with TZ=UTC (see package.json), so local times equal UTC times. */
export const T0 = Date.UTC(2026, 11, 3, 12, 0); // Thu Dec 3 2026, 12:00

export function at(day: number, hours: number, minutes = 0): number {
  return Date.UTC(2026, 11, day, hours, minutes);
}

/** A deterministic context: ids t1, t2, ... and a fixed random value. */
export function fakeCtx(now: number, seq = { n: 0 }): Ctx {
  return { now, newId: () => `id${++seq.n}`, random: () => 0.5 };
}

/** Returns a function that makes contexts at different times while sharing one id sequence. */
export function clock() {
  const seq = { n: 0 };
  return (now: number) => fakeCtx(now, seq);
}
