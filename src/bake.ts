import { buildLayout } from './layout';
import { Terrain } from './terrain';
import { pack } from './landfile';

// Run while the site is built (vite.config.ts), not in the browser: the land, worked out and packed (landfile.ts).
export function bake(): Uint8Array {
  const L = buildLayout(), T = new Terrain(L, true), land = T.shape();
  return pack({ land, bends: L.bends }, T.nx, T.far.nx);
}
