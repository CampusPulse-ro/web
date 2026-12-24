import type { BrowserContext } from '@playwright/test'
import { NOW } from './data.ts'

const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const USER = { uid: '00000000-0000-4000-8000-0000000000a1', utid: '' }

/** UPT's Microsoft sign-in, made up: its window answers at once, the first time with the access token
 * `microsoft-1`, then `microsoft-2`. */
export async function madeUpMicrosoft(context: BrowserContext) {
  let signIns = 0
  let asked = new URLSearchParams()
  await context.route('https://login.microsoftonline.com/**', (route) => {
    const url = new URL(route.request().url())
    const [, tenant] = url.pathname.split('/')
    const authority = `https://login.microsoftonline.com/${tenant}`
    const clientInfo = base64({ ...USER, utid: tenant })
    const headers = { 'access-control-allow-origin': '*' }
    if (url.pathname.endsWith('/authorize')) {
      asked = url.searchParams
      const answer = new URLSearchParams({
        code: 'made-up',
        client_info: clientInfo,
        state: asked.get('state')!,
      })
      const back = JSON.stringify(`${asked.get('redirect_uri')}#${answer}`)
      // Not a redirect: Playwright can't answer with one in WebKit.
      return route.fulfill({
        contentType: 'text/html',
        body: `<script>location.replace(${back})</script>`,
      })
    }
    if (url.pathname.endsWith('/token')) {
      const at = Math.floor(NOW.getTime() / 1000)
      const claims = {
        aud: asked.get('client_id'),
        iss: `${authority}/v2.0`,
        iat: at,
        nbf: at,
        exp: at + 3600,
        nonce: asked.get('nonce'),
        name: 'Ana Test',
        preferred_username: 'ana.test@student.upt.ro',
        oid: USER.uid,
        sub: 'made-up',
        tid: tenant,
        ver: '2.0',
      }
      return route.fulfill({
        headers,
        json: {
          token_type: 'Bearer',
          scope: asked.get('scope'),
          expires_in: 3600,
          access_token: `microsoft-${++signIns}`,
          id_token: `${base64({ alg: 'none', typ: 'JWT' })}.${base64(claims)}.made-up`,
          client_info: clientInfo,
        },
      })
    }
    return route.fulfill({
      headers,
      json: {
        issuer: `${authority}/v2.0`,
        authorization_endpoint: `${authority}/oauth2/v2.0/authorize`,
        token_endpoint: `${authority}/oauth2/v2.0/token`,
        jwks_uri: `${authority}/discovery/v2.0/keys`,
        tenant_discovery_endpoint: `${authority}/v2.0/.well-known/openid-configuration`,
        metadata: [],
      },
    })
  })
}
