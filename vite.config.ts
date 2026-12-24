import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { build, defineConfig, loadEnv, type Plugin } from 'vite'
import { VIDEO_HOSTS } from './src/videoHosts.ts'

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
  return {
    name: 'campuspulse:document-frame',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    async load(source) {
      if (source !== `\0${id}`) return null
      this.addWatchFile(resolve(FRAME_ENTRY))
      const script = await frameScript()
      return `export const script = ${JSON.stringify(script)}\nexport const hash = '${hashOf(script)}'\n`
    },
    watchChange: () => void (frame = null),
  }
}

const FRAME_ENTRY = 'src/files/viewers/docxFrame.ts'
let frame: Promise<string> | null = null
const frameScript = () => (frame ??= bundleFrame())

async function bundleFrame() {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    build: { write: false, lib: { entry: FRAME_ENTRY, formats: ['iife'], name: 'documentFrame' } },
  })
  const output = [result].flat()[0]
  if (!('output' in output)) throw new Error('No script for the document frame')
  const script = output.output[0].code
  // What the page's parser would end the script at, or change before it is hashed.
  if (/<\/script|<!--|[\0\r]/i.test(script)) throw new Error('The frame’s script would be cut')
  return script
}

/** A script in a page, as a policy names it. */
const hashOf = (script: string) => `sha256-${createHash('sha256').update(script).digest('base64')}`

/**
 * The content security policy of the app's `page`: what may run, load and be framed. Whatever else finds
 * a way onto the page does nothing.
 *
 * - Scripts: this build's files, and the two that stand in a page (the startup's in `index.html`, the
 *   document frame's), each by its hash. Never `unsafe-inline`.
 * - Styles may be inline: a teacher's text and a Word document carry theirs on their elements.
 * - Pictures and film from any site over https: posts and pages on Campus Virtual link to them.
 * - `blob:` is the app's own bytes: pdf.js's worker, a file from the device, a PDF being printed.
 */
async function policyOf(page: string, apiBase: string) {
  const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, script]) => script)
  if (inline.length !== 1) throw new Error(`${inline.length} scripts in index.html, not one`)
  const hashes = [...inline, await frameScript()].map((script) => `'${hashOf(script)}'`)
  const rules: Record<string, string[]> = {
    'default-src': ["'none'"],
    'script-src': ["'self'", ...hashes],
    'worker-src': ["'self'", 'blob:'],
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:', 'https:'],
    'connect-src': ["'self'", new URL(apiBase).origin, 'https://login.microsoftonline.com'],
    'frame-src': ['blob:', ...VIDEO_HOSTS.map((host) => `https://${host}`)],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    // Not `none`: in Safari the PDF being printed has this policy too, and stands in a frame of ours.
    'frame-ancestors': ["'self'"],
    // A picture with an `http:` address in an old page.
    'upgrade-insecure-requests': [],
  }
  const policy = Object.entries(rules)
    .map(([rule, sources]) => [rule, ...sources].join(' '))
    .join('; ')
  // Cloudflare Pages drops a longer line of `_headers`.
  if (policy.length > 1900) throw new Error('The policy is too long for _headers')
  return policy
}

/** What a browser may keep. */
const HEADERS = `# Built files are named by their content: kept for a year without asking again.
/assets/*
  Cache-Control: public, max-age=31536000, immutable
# The service worker and the manifest: always asked again, so a new build is found at once.
/sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Cache-Control: no-cache
`

/** `vite preview`, which the smoke tests run on, sends the build's policy too. */
function previewPolicy(): Plugin {
  return {
    name: 'campuspulse:preview-policy',
    configurePreviewServer(server) {
      const headers = readFileSync(resolve(server.config.build.outDir, '_headers'), 'utf8')
      const policy = headers
        .split('Content-Security-Policy: ')[1]
        .split('\n')[0]
        // Safari would ask for our own files on localhost over https.
        .replace('; upgrade-insecure-requests', '')
      server.middlewares.use((_request, response, next) => {
        response.setHeader('Content-Security-Policy', policy)
        next()
      })
    },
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
 * - `_headers`: the policy (`policyOf`), and what may be kept for how long.
 */
function hosting(apiBase: string): Plugin {
  return {
    name: 'campuspulse:hosting',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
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
      const policy = await policyOf(String(page.source), apiBase)
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: `# Generated by vite.config.ts (hosting): Cloudflare Pages' response headers.
/*
  Content-Security-Policy: ${policy}
${HEADERS}`,
      })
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
  return {
    plugins: [
      react(),
      tailwindcss(),
      documentFrame(),
      serviceWorker(),
      hosting(apiBase ?? ''),
      previewPolicy(),
    ],
  }
})
