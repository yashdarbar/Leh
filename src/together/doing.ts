// What somebody does at a flat tyre, as the others see it: its parts, in the order they are done (flat.ts says which it is, wire.ts
// sends it, bench.ts draws it). It goes over the line as a number: a new one only ever at the end.
export const JOB = {
  /** the tyre is flat, and they drive on with it or stand there */
  flat: 0,
  /** the jack is there; the nuts are loosened (from here on it is under the frame); it is jacked up; the nuts come off */
  set: 1, loosen: 2, jack: 3, off: 4,
  /** the flat one is carried aside; the spare is fetched; it is brought round and put on */
  away: 5, fetch: 6, spare: 7,
  /** the nuts go on; it is let down; they are tightened; the jack is pulled out */
  on: 8, lower: 9, tighten: 10, clear: 11,
  /** the old tyre is plugged, and brought to where the spare was */
  plug: 12, back: 13,
} as const;
export const JOBS = 14;
