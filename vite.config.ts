import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

/**
 * Stamps the service-worker cache version at build time. `public/sw.js` holds a
 * `VERSION` placeholder; once the bundle is written, this plugin replaces it with
 * a hash of the built files. Every build gets a fresh offline cache, and nobody
 * has to bump the number by hand.
 */
function serviceWorkerVersion(): Plugin {
  let outDir = '';
  return {
    name: 'terre-vive-sw-version',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files: Array<{ rel: string; full: string }> = [];
      const walk = (dir: string, rel: string): void => {
        for (const name of readdirSync(dir)) {
          const full = `${dir}/${name}`;
          const relName = rel ? `${rel}/${name}` : name;
          if (statSync(full).isDirectory()) walk(full, relName);
          else if (relName !== 'sw.js') files.push({ rel: relName, full });
        }
      };
      walk(outDir, '');

      const hash = createHash('sha256');
      for (const file of files.sort((a, b) => (a.rel < b.rel ? -1 : 1))) {
        hash.update(file.rel);
        hash.update(readFileSync(file.full));
      }
      const version = hash.digest('hex').slice(0, 12);

      const swPath = `${outDir}/sw.js`;
      const source = new TextDecoder().decode(readFileSync(swPath));
      const stamped = source.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
      if (stamped === source) throw new Error('sw.js: VERSION placeholder not found');
      writeFileSync(swPath, stamped);
    },
  };
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // Game version for the P2P handshake (src/net/protocol.ts).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Relative base: works on GitHub Pages under any repository name.
  base: './',
  plugins: [serviceWorkerVersion()],
  build: {
    rollupOptions: {
      output: {
        // Three.js in a separate chunk: downloaded once and kept in cache (PWA).
        manualChunks: { three: ['three'] },
      },
    },
  },
});
