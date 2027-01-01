// Where the room is that everybody drives in (server/). The real site is told by VITE_ROOM when it is built, for instance
// wss://room.example.com/room. The game on this computer or the home network asks the machine it comes from (vite.config.ts
// passes it on). Anywhere else there is no driving together, and nothing of it is shown.

const HOME = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])$/;
const told = (import.meta.env.VITE_ROOM as string | undefined)?.trim();

/** the room's address, or '' */
export const ROOM = told || (HOME.test(location.hostname) ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/room` : '');
/** how many are in it, for whoever is not yet */
export const HEALTH = ROOM.replace(/^ws/, 'http').replace(/\/room\/?$/, '/health');
/** it is out on the internet, where strangers meet: no player's device may find out the internet address of another's, so all
 *  voices go by the room's own relay (voice.ts). On the home network there is no relay, and nothing to hide */
export const HIDES = !HOME.test(host(ROOM));
function host(url: string) { try { return new URL(url).hostname; } catch { return ''; } }
