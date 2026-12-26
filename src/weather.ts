import { clamp } from './noise';
import { eveningOf } from './daytime';

// What kind of day it is. Most are fair, though no two alike: more or fewer clouds, in other places, a crisper or a
// hazier air, more or less wind. Now and then one is grey: a lid of cloud with a hole here and there that lets a patch
// of sun wander over the slopes, the far ranges fading out, a hard wind, and snow over Chang La. A grey day clears from
// the golden hour on, so the sunset, the night and the first sight of the lake are never lost to it.
// Each drive draws its day at the start, and each new dawn draws the next.

type Day = {
  grey: number;
  /** more cloud (+) or less (-) than on a plain fair day */
  cloud: number;
  /** how thick the air is, and how hard it blows, against a plain fair day */
  air: number; wind: number;
};
const PLAIN: Day = { grey: 0, cloud: 0, air: 1, wind: 1 };
const GREY: Day = { grey: 1, cloud: 0, air: 1, wind: 1.55 };
/** the chance of a grey day, by how many fair ones there have been since the last: never two running, nor a first one */
const CHANCE = [0, 0.15, 0.35, 0.6, 1];
const KEPT = 'jullay.weather';

export class Weather {
  /** how grey it is now, 0..1 */
  grey = 0;
  /** as in Day, and sliding over to the new day's */
  cloud = 0; air = 1; wind = 1;
  /** where in their pattern the clouds began today (0..1 each way) */
  readonly from: readonly [number, number];
  private day: Day;
  private was = 0;

  /** want: 'clear' is always the same plain day, 'fair' a fair one, 'grey' a grey one; else it is drawn */
  constructor(private want: string | null) {
    this.from = want === 'clear' ? [0, 0] : [Math.random(), Math.random()];
    this.day = this.draw();
    ({ cloud: this.cloud, air: this.air, wind: this.wind } = this.day);
  }

  private draw(): Day {
    if (this.want === 'clear') return PLAIN;
    if (this.want === 'grey') return GREY;
    if (this.want !== 'fair') {
      const fair = clamp(Math.floor(Number(localStorage.getItem(KEPT) ?? 0)) || 0, 0, CHANCE.length - 1), grey = Math.random() < CHANCE[fair];
      localStorage.setItem(KEPT, String(grey ? 0 : fair + 1));
      if (grey) return GREY;
    }
    const r = Math.random;
    return { grey: 0, cloud: -0.055 + 0.09 * r(), air: 0.85 + 0.45 * r(), wind: 0.8 + 0.4 * r() };
  }

  /** the time of day has moved (or been set): how much of a grey day is left at this hour */
  at(time: number) {
    const e = clamp((eveningOf(time) - 1) / 0.55, 0, 1);
    this.grey = this.day.grey * (1 - e * e * (3 - 2 * e));
  }

  /** once a frame while you drive. A new day is drawn in the dark before dawn, when nothing of the old one shows. */
  update(dt: number, time: number) {
    if (this.was < 5 && time >= 5 && time - this.was < 1) this.day = this.draw();
    this.was = time;
    const k = Math.min(1, dt * 0.06);
    this.cloud += (this.day.cloud - this.cloud) * k;
    this.air += (this.day.air - this.air) * k;
    // (the wind of a grey day drops as it clears)
    this.wind += ((this.day.grey ? 1 + (this.day.wind - 1) * this.grey : this.day.wind) - this.wind) * k;
  }
}
