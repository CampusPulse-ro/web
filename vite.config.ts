import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { build, defineConfig, loadEnv, type Plugin } from 'vite'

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
            !name.endsWith('.html') &&
            name !== '_redirects' &&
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

/**
 * `virtual:document-frame`: the script that draws a Word document inside its frame (`docxFrame.ts`), as
 * text to put into the frame's page, and its hash for the policies that let this one script run there. As
 * text because the frame has no origin: it can't be given a file of ours by the service worker, so
 * offline it would have nothing to draw with.
 */
function documentFrame(): Plugin {
  const id = 'virtual:document-frame'
  const entry = 'src/files/viewers/docxFrame.ts'
  let made: Promise<string> | null = null
  const make = async () => {
    const result = await build({
      configFile: false,
      logLevel: 'warn',
      publicDir: false,
      build: { write: false, lib: { entry, formats: ['iife'], name: 'documentFrame' } },
    })
    const output = [result].flat()[0]
    if (!('output' in output)) throw new Error('No script for the document frame')
    const script = output.output[0].code
    // What the page's parser would end the script at, or change before it is hashed.
    if (/<\/script|<!--|[\0\r]/i.test(script)) throw new Error('The frame’s script would be cut')
    const hash = `sha256-${createHash('sha256').update(script).digest('base64')}`
    return `export const script = ${JSON.stringify(script)}\nexport const hash = '${hash}'\n`
  }
  return {
    name: 'campuspulse:document-frame',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null
      this.addWatchFile(resolve(entry))
      made ??= make()
      return made
    },
    watchChange: () => void (made = null),
  }
}

/**
 * How Cloudflare Pages answers each address (#139). With a top-level `404.html`, Pages stops
 * answering every unknown address with the app's page, which is what made a missing
 * `/assets/*.js` (a file of another build while a deploy settles) come back as `200 text/html`,
 * kept a year by `_headers`, kept by the service worker, and fatal. Instead:
 *
 * - `_redirects`: each of the app's own addresses (the routes in `src/App.tsx`, read here so a new
 *   route can't be forgotten) is the app's page. A rewrite to `/`: one to `/index.html` is turned
 *   into a redirect by Pages, and a catch-all `/*` would cover the built files too.
 * - `404.html`: any other address gets the app too, with a real 404 (it shows its own not-found
 *   page); Pages sends 404s with `Cache-Control: no-store`.
 * - `assets/404.html`: a missing built file gets a plain 404 (the nearest `404.html`), never a page.
 */
function hosting(): Plugin {
  return {
    name: 'campuspulse:hosting',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const routes = [
        ...readFileSync('src/App.tsx', 'utf8').matchAll(/<Route\b[^>]*\spath="([^"]+)"/g),
      ]
        .map(([, path]) => path)
        .filter((path) => path !== '*')
      if (routes.length < 5) throw new Error(`Only ${routes.length} routes found in src/App.tsx`)
      const rules = routes.map((path) => `/${path.replace(/:[^/]+/g, '*')} / 200`)
      this.emitFile({
        type: 'asset',
        fileName: '_redirects',
        source: `# Generated by vite.config.ts (hosting): the app's own addresses are its page.\n${rules.join('\n')}\n`,
      })
      const page = bundle['index.html']
      if (!page || page.type !== 'asset') throw new Error('No index.html in the build')
      this.emitFile({ type: 'asset', fileName: '404.html', source: page.source })
      this.emitFile({ type: 'asset', fileName: 'assets/404.html', source: 'Not found\n' })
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
  return { plugins: [react(), tailwindcss(), documentFrame(), serviceWorker(), hosting()] }
})
