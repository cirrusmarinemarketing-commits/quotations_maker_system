import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, setToken, setPermissions } from '../services/api'
import cirrusLogoHd from '../assets/cirrus-logo-hd.png'

type LoginScreenProps = {
  onLoggedIn: () => void
}

// Phase 4, ems mode only. Username + password, the same auth endpoint and
// identifier ems-frontend uses (POST /auth/login, { username, password }).
//
// claude_prompt.txt ("v189 -- Unified EMS & Quotation Authentication /
// Shared Login Session"), §2: previously sent `{ email, password }` here
// (see api.ts's own history) -- confirmed live against ems-backend that
// this was always rejected with a 400 ("property email should not
// exist") before the credential check even ran, since
// auth/dto/login.dto.ts only ever declared `username`. Not merely a label
// mismatch: this app's manual login had never actually worked. Field
// renamed end to end (state, input, label, autoComplete, api.ts's
// login() signature) to match EMS's own identifier, not just its text.
//
// v190 UI pass: split brand/form layout, real logo, password visibility
// toggle and caps-lock hint. Visual only -- the api.login() /
// setToken / setPermissions path below is byte-for-byte the same.
function LoginScreen({ onLoggedIn }: LoginScreenProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)

  const trackCapsLock = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState?.('CapsLock') ?? false)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const result = await api.login(username.trim(), password)
      setToken(result.accessToken)
      setPermissions(result.permissions)
      onLoggedIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log in')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-shell">
        <section className="login-brand" aria-label="About Cirrus Quotation">
          <div className="login-brand-top">
            <span className="login-logo-plate">
              <img src={cirrusLogoHd} alt="Cirrus" />
            </span>
          </div>

          <div className="login-brand-copy">
            <h2>Quotations, from first detail to final approval.</h2>
            <p>
              Bring your items, costs and revisions together in one place.
            </p>
          </div>

          <ul className="login-features">
            <li>
              <span className="login-feature-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 7 9.5 17.5 4 12" />
                </svg>
              </span>
              <span>
                <strong>Live stock pricing</strong>
                <small>Pull inventory prices straight into a quotation.</small>
              </span>
            </li>
            <li>
              <span className="login-feature-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19V5m0 14h16" />
                  <path d="m7 15 4-4 3 3 5-6" />
                </svg>
              </span>
              <span>
                <strong>Cost &amp; profit in view</strong>
                <small>Check lot cost, markup and margin before approval.</small>
              </span>
            </li>
            <li>
              <span className="login-feature-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
                  <path d="M9 8h6M9 12h6M9 16h4" />
                </svg>
              </span>
              <span>
                <strong>Draft to accepted</strong>
                <small>Track every quotation and revise without losing history.</small>
              </span>
            </li>
          </ul>

          <p className="login-brand-foot">Cirrus Marine Engineering · Internal tool</p>
        </section>

        <section className="login-panel">
          <div className="login-panel-inner">
            <header className="login-panel-head">
              <h1>Sign in</h1>
              <p>Use your Cirrus account to continue to quotations.</p>
            </header>

            <form
              className="login-form"
              onSubmit={(event) => void handleSubmit(event)}
            >
              <div className="login-field">
                <label htmlFor="login-username">Username</label>
                <div className="login-input-wrap">
                  <svg className="login-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="8" r="3.5" />
                    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
                  </svg>
                  <input
                    id="login-username"
                    className="login-input"
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value)
                      if (error) setError('')
                    }}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="login-password">Password</label>

                <div className="login-input-wrap">
                  <svg className="login-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="4" y="10" width="16" height="10" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                  </svg>
                  <input
                    id="login-password"
                    className="login-input login-input-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (error) setError('')
                    }}
                    onKeyDown={trackCapsLock}
                    onKeyUp={trackCapsLock}
                    onBlur={() => setCapsLock(false)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="login-show-toggle"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-controls="login-password"
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 3l18 18" />
                        <path d="M10.58 10.58a2 2 0 0 0 2.83 2.83" />
                        <path d="M9.88 5.09A10.94 10.94 0 0 1 12 4.88c5 0 9.27 3.11 11 7.12a11.77 11.77 0 0 1-2.16 3.19" />
                        <path d="M6.61 6.61A11.84 11.84 0 0 0 1 12c1.73 4.01 6 7.12 11 7.12 1.65 0 3.22-.33 4.65-.93" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M1 12s4-7.12 11-7.12S23 12 23 12s-4 7.12-11 7.12S1 12 1 12Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>

                {capsLock && (
                  <p className="login-caps" role="status">Caps Lock is on.</p>
                )}
              </div>

              {error && (
                <div className="login-error" role="alert">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7.5v5M12 16.5h.01" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="login-submit"
                disabled={submitting}
                aria-live="polite"
              >
                {submitting && <span className="login-spinner" aria-hidden="true" />}
                <span>{submitting ? 'Signing in…' : 'Sign in'}</span>
              </button>

              <p className="login-help">
                Opening Quotation from Cirrus signs you in automatically.
              </p>
            </form>
          </div>

          <p className="login-footer">Cirrus internal systems</p>
        </section>
      </div>
    </div>
  )
}

export default LoginScreen
