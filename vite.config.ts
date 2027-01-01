import { build, defineConfig, type Plugin } from 'vite';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/** Works the land out while the site is built, and puts it beside the code as a file (src/landfile.ts). */
function land(): Plugin {
  const ID = 'virtual:land';
  let building = false, ref = '';
  return {
    name: 'land',
    configResolved(c) { building = c.command === 'build' && !c.build.ssr; },
    async buildStart() {
      if (!building) return;
      const outDir = resolve('node_modules/.land');
      await build({ configFile: false, logLevel: 'warn', build: { ssr: resolve('src/bake.ts'), outDir, emptyOutDir: true, target: 'es2022', rollupOptions: { output: { entryFileNames: 'bake.mjs' } } } });
      const { bake } = (await import(`${pathToFileURL(resolve(outDir, 'bake.mjs'))}?${Date.now()}`)) as { bake: () => Uint8Array };
      ref = this.emitFile({ type: 'asset', name: 'land.bin', source: gzipSync(bake(), { level: 9 }) });
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load: (id) => (id !== `\0${ID}` ? null : building ? `export default import.meta.ROLLUP_FILE_URL_${ref}` : `export default ''`),
    // (fetched beside the code, not after it; but the page's own looks come first)
    transformIndexHtml: { order: 'post', handler: (_, { bundle }) => {
      const file = Object.keys(bundle ?? {}).find((f) => f.endsWith('.bin'));
      return file ? [{ tag: 'link', attrs: { rel: 'preload', as: 'fetch', href: `/${file}`, crossorigin: '', fetchpriority: 'low' }, injectTo: 'head' }] : [];
    } },
  };
}

/** the room in which people drive together (server/), if it runs on this machine too: npm run room */
const proxy = { '/room': { target: 'ws://localhost:5190', ws: true }, '/health': 'http://localhost:5190' };

export default defineConfig({ plugins: [land()], server: { proxy }, preview: { proxy } });
