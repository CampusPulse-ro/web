import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** What `public/` serves that the app shell needs offline (the icons the manifest and page name). */
const PUBLIC_SHELL = [
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/apple-touch-icon.png',
]

/**
 * The service worker (`src/pwa/serviceWorker.js`) as `/sw.js`, with this build's files to keep and
 * a version made from their names (content-hashed: a new build is a new version, the same build
 * the same). Only in a build; `bun dev` has no service worker.
 */
function serviceWorker(): Plugin {
  return {
    name: 'campuspulse:service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle)
        // Not the font cuts for scripts the app doesn't write in (the browser fetches them only for
        // such text, by unicode-range): Latin and Latin Extended are enough to keep.
        .filter(
          (name) =>
            name !== 'index.html' &&
            !name.endsWith('.map') &&
            !/(cyrillic|greek|vietnamese)/.test(name),
        )
        .sort()
        .map((name) => `/${name}`)
      const assets = [...files, ...PUBLIC_SHELL]
      const template = readFileSync('src/pwa/serviceWorker.js', 'utf8')
      // A new worker (its own code changed) is a new version too.
      const version = createHash('sha256')
        .update(assets.join('\n'))
        .update(template)
        .digest('hex')
        .slice(0, 12)
      const source = template
        .replace("/* VERSION */ 'dev'", JSON.stringify(version))
        .replace('/* ASSETS */ []', JSON.stringify(assets))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // A build always says which API it talks to: no silent fallback to stage in something we ship.
  // CI and the deploy workflows set VITE_API_BASE; locally, put it in .env.local. `bun dev`
  // without it talks to the stage API (src/config.ts).
  const apiBase = process.env.VITE_API_BASE || loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE
  if (command === 'build' && !apiBase) {
    throw new Error(
      'VITE_API_BASE is not set. A build must name its API, e.g. ' +
        'VITE_API_BASE=https://campuspulse-api-stage.thorsp.net (CI and the deploy workflows set it; ' +
        'locally, put it in .env.local).',
    )
  }
  return { plugins: [react(), tailwindcss(), serviceWorker()] }
})
