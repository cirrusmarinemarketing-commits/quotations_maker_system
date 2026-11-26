import { afterEach, describe, expect, it, vi } from 'vitest'

// claude_prompt.txt ("v185 -- Fix SSO Fragment Authentication & Permission
// Hydration"; rewritten "v202 -- Secure SSO Handoff & Session Lifecycle
// Implementation", reference investigation v201): the module under test
// captures a `#sso=` URL fragment and decides token/permission state
// entirely at import time, so each test here builds a minimal fake
// `window`/`sessionStorage`/`fetch` BEFORE a fresh `import()` of api.ts
// (via vi.resetModules()) -- the real consumeSsoFragmentToken()/module-load
// logic runs unchanged, just against fakes instead of a real browser. No
// new test dependency (jsdom/RTL) is introduced: the module only ever
// touches window.location.hash, window.history.replaceState,
// sessionStorage, and fetch, all of which are trivial to fake by hand.
//
// v202 changed what the fragment actually carries: v201 found the OLD
// fragment value was EMS's own long-lived access token, forwarded
// unchanged and trusted directly as this tab's session token (just
// re-verified via GET /auth/me) -- meaning a QT session's remaining life
// was whatever was left on EMS's original login, not a fresh 24h. Now the
// fragment carries a short-lived, purpose-specific SSO HANDOFF credential
// that is never itself a usable access token: it is exchanged exactly
// once, via POST /auth/qt-handoff/exchange with the credential in the
// request BODY (never as a Bearer header -- the credential cannot pass
// JwtAuthGuard at all), for a brand-new access token with its own fresh
// 24h lifetime. These tests assert that exchange contract, not the old
// Bearer-/auth/me one.

type FakeStore = Map<string, string>

function installFakeBrowser(hash: string): FakeStore {
  const store: FakeStore = new Map()

  ;(globalThis as any).sessionStorage = {
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  }

  const location = {
    hash,
    pathname: '/',
    search: '',
    protocol: 'http:',
    hostname: 'localhost',
  }

  ;(globalThis as any).window = {
    location,
    history: {
      replaceState: (_state: unknown, _title: string, _url: string) => {
        location.hash = ''
      },
    },
  }

  return store
}

function uninstallFakeBrowser(): void {
  delete (globalThis as any).window
  delete (globalThis as any).sessionStorage
  delete (globalThis as any).fetch
}

async function freshApi() {
  vi.resetModules()
  return import('./api')
}

describe('SSO Fragment authentication & permission hydration (v185, rewritten v202)', () => {
  afterEach(() => {
    uninstallFakeBrowser()
    vi.restoreAllMocks()
  })

  it('1. a fragment (handoff) token is never trusted directly -- getToken() stays null until it is exchanged', async () => {
    installFakeBrowser('#sso=handoff-jwt')
    ;(globalThis as any).fetch = vi.fn()

    const api = await freshApi()

    expect(api.getToken()).toBeNull()
    expect(api.hasPendingFragmentAuth()).toBe(true)
  })

  it('2. hydrateFromSsoFragmentToken() exchanges the handoff token via POST /auth/qt-handoff/exchange, with it in the request body (not a Bearer header), and establishes the session from the result', async () => {
    installFakeBrowser('#sso=handoff-jwt')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        accessToken: 'exchanged-access-token',
        user: { id: 'u1', name: 'Admin' },
        roles: ['admin'],
        permissions: ['sales.update', 'sales.revise', 'sales.read', 'sales.approve'],
      }),
    })
    ;(globalThis as any).fetch = fetchMock

    const api = await freshApi()
    const ok = await api.hydrateFromSsoFragmentToken()

    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/auth/qt-handoff/exchange')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify({ token: 'handoff-jwt' }))
    expect(init?.headers?.Authorization).toBeUndefined()
    expect(init?.credentials).toBe('include')

    // The resulting SESSION token is whatever the exchange minted --
    // never the raw fragment/handoff value.
    expect(api.getToken()).toBe('exchanged-access-token')
    expect(api.hasPendingFragmentAuth()).toBe(false)
  })

  it('3. a returned sales.update permission enables Edit access (hasPermission)', async () => {
    installFakeBrowser('#sso=admin-handoff-jwt')
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: 'admin-access-token', permissions: ['sales.update', 'sales.read'] }),
    })

    const api = await freshApi()
    await api.hydrateFromSsoFragmentToken()

    expect(api.hasPermission('sales.update')).toBe(true)
  })

  it('4. a user without sales.update does not receive Edit access', async () => {
    installFakeBrowser('#sso=viewer-handoff-jwt')
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: 'viewer-access-token', permissions: ['sales.read'] }),
    })

    const api = await freshApi()
    await api.hydrateFromSsoFragmentToken()

    expect(api.hasPermission('sales.update')).toBe(false)
  })

  it('5. an invalid handoff credential (backend rejects the exchange) does not leave the app authenticated with stale permissions', async () => {
    installFakeBrowser('#sso=invalid-handoff-jwt')
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Invalid or expired handoff token' }),
    })

    const api = await freshApi()
    const ok = await api.hydrateFromSsoFragmentToken()

    expect(ok).toBe(false)
    expect(api.getToken()).toBeNull()
    expect(api.getPermissions()).toEqual([])
    expect(api.hasPermission('sales.update')).toBe(false)
  })

  it('6. an expired handoff credential is rejected the same way as any other invalid exchange response', async () => {
    installFakeBrowser('#sso=expired-handoff-jwt')
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Invalid or expired handoff token' }),
    })

    const api = await freshApi()
    const ok = await api.hydrateFromSsoFragmentToken()

    expect(ok).toBe(false)
    expect(api.getToken()).toBeNull()
  })

  it('6b. a network error calling the exchange endpoint also clears state rather than throwing', async () => {
    installFakeBrowser('#sso=handoff-jwt')
    ;(globalThis as any).fetch = vi.fn().mockRejectedValue(new Error('network down'))

    const api = await freshApi()
    const ok = await api.hydrateFromSsoFragmentToken()

    expect(ok).toBe(false)
    expect(api.getToken()).toBeNull()
    expect(api.getPermissions()).toEqual([])
  })

  it('7. a new fragment arrival (account switch) clears whatever permissions a previous session left behind', async () => {
    // Simulates: Admin was signed in on this tab, their permissions are
    // already sitting in sessionStorage, then a restricted account arrives
    // via a brand-new #sso= fragment (e.g. a different EMS login handing
    // off again). The stale Admin permissions must never be visible before
    // (or if) the new account's own exchange resolves.
    const store = installFakeBrowser('#sso=restricted-user-handoff-jwt')
    store.set('qt_ems_permissions', JSON.stringify(['sales.update', 'sales.approve']))
    ;(globalThis as any).fetch = vi.fn()

    const api = await freshApi()

    expect(api.getPermissions()).toEqual([])
    expect(api.hasPermission('sales.update')).toBe(false)
    expect(store.has('qt_ems_permissions')).toBe(false)
  })

  it('7b. switching accounts end-to-end: hydrating the restricted account never exposes the previous admin permissions', async () => {
    const store = installFakeBrowser('#sso=restricted-user-handoff-jwt')
    store.set('qt_ems_permissions', JSON.stringify(['sales.update', 'sales.approve']))
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: 'restricted-access-token', permissions: ['sales.read'] }),
    })

    const api = await freshApi()
    await api.hydrateFromSsoFragmentToken()

    expect(api.getPermissions()).toEqual(['sales.read'])
    expect(api.hasPermission('sales.update')).toBe(false)
  })

  it('8. URL cleanup: the fragment is stripped from the URL synchronously at module load, before the exchange request is even sent', async () => {
    installFakeBrowser('#sso=handoff-jwt')
    const win = (globalThis as any).window
    let fetchCalledBeforeStrip: boolean | null = null
    ;(globalThis as any).fetch = vi.fn(async () => {
      fetchCalledBeforeStrip = win.location.hash !== ''
      return { ok: true, json: async () => ({ accessToken: 'exchanged-access-token', permissions: [] }) }
    })

    const api = await freshApi()
    // consumeSsoFragmentToken() runs at module load (freshApi()'s import),
    // strictly before any test code calls hydrateFromSsoFragmentToken().
    expect(win.location.hash).toBe('')

    await api.hydrateFromSsoFragmentToken()
    expect(fetchCalledBeforeStrip).toBe(false)
  })

  it('9. refreshing after a successful SSO handoff exchange keeps the validated permissions without re-bypassing validation', async () => {
    // First load: the fragment arrives, the exchange succeeds, the
    // EXCHANGED access token + permissions land in sessionStorage.
    installFakeBrowser('#sso=handoff-jwt')
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: 'exchanged-access-token', permissions: ['sales.update'] }),
    })
    const firstLoad = await freshApi()
    await firstLoad.hydrateFromSsoFragmentToken()
    const persistedToken = firstLoad.getToken()
    const persistedPermissions = firstLoad.getPermissions()

    expect(persistedToken).toBe('exchanged-access-token')

    // Simulate a page refresh: new module instance, same sessionStorage
    // contents, but the URL no longer carries the `#sso=` fragment (it was
    // already stripped via history.replaceState on first load).
    const store = installFakeBrowser('')
    store.set('qt_ems_token', persistedToken as string)
    store.set('qt_ems_permissions', JSON.stringify(persistedPermissions))
    const fetchAfterRefresh = vi.fn()
    ;(globalThis as any).fetch = fetchAfterRefresh

    const afterRefresh = await freshApi()

    expect(afterRefresh.getToken()).toBe('exchanged-access-token')
    expect(afterRefresh.getPermissions()).toEqual(['sales.update'])
    expect(afterRefresh.hasPendingFragmentAuth()).toBe(false)
    expect(afterRefresh.hasPermission('sales.update')).toBe(true)
    // No fragment on reload means no re-hydration/exchange call is even
    // attempted -- the stored permissions are trusted as-is for this tab,
    // exactly as the cookie/manual-login paths already behave. Refreshing
    // must not extend anything either -- there is no code path here that
    // re-signs or re-exchanges anything on a plain reload.
    expect(fetchAfterRefresh).not.toHaveBeenCalled()
  })

  it('10. bootstrapSsoAuth() is race-safe under React StrictMode-style double effect invocation (mount -> cleanup -> mount)', async () => {
    // StrictMode runs the bootstrap effect twice in dev. If the second
    // invocation re-derived "fragment vs cookie" from the mutable
    // fragmentHydrationPending flag, it would see that flag already false
    // (flipped synchronously by the first invocation) and wrongly fall
    // through to the cookie path instead of awaiting the same fragment
    // hydration/exchange already in flight. bootstrapSsoAuth() must return
    // the identical promise both times instead -- and only one exchange
    // request must ever be sent.
    installFakeBrowser('#sso=handoff-jwt')
    let resolveExchange: (value: { ok: true; json: () => Promise<unknown> }) => void
    const exchangeResponse = new Promise((resolve) => {
      resolveExchange = resolve as typeof resolveExchange
    })
    const fetchMock = vi.fn().mockReturnValue(exchangeResponse)
    ;(globalThis as any).fetch = fetchMock

    const api = await freshApi()

    const firstInvocation = api.bootstrapSsoAuth()
    const secondInvocation = api.bootstrapSsoAuth()

    expect(secondInvocation).toBe(firstInvocation)

    resolveExchange!({ ok: true, json: async () => ({ accessToken: 'exchanged-access-token', permissions: ['sales.update'] }) })
    const [firstResult, secondResult] = await Promise.all([firstInvocation, secondInvocation])

    expect(firstResult).toBe(true)
    expect(secondResult).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(api.hasPermission('sales.update')).toBe(true)
    expect(api.getToken()).toBe('exchanged-access-token')
  })

  it('11. a second call to hydrateFromSsoFragmentToken() does not re-fire the exchange request (no infinite hydration loop, no double-spend of the handoff credential)', async () => {
    installFakeBrowser('#sso=handoff-jwt')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: 'exchanged-access-token', permissions: ['sales.update'] }),
    })
    ;(globalThis as any).fetch = fetchMock

    const api = await freshApi()
    await api.hydrateFromSsoFragmentToken()
    const second = await api.hydrateFromSsoFragmentToken()

    expect(second).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
