import OtpInput from '../components/OtpInput'
import { validOtp } from '../lib/otp'
import { milliseconds } from '../lib/presentation'
import Identities from './Identities'
import AuthVisual from './AuthVisual'
import BirthDate from './BirthDate'
import './auth.css'
import { copy } from '../lib/copy'
import { useEffect, useState, useLayoutEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Brand, Field, Failure } from '../components/UI'
import { useApp } from '../lib/state'
import { register, validPassword, passwordHint } from '../lib/forms'
import api from '../lib/api'
// Keep the outgoing route inert until it fades, then remount the keyed form.
export default function AuthRoute({ mode }) {
  if (mode !== 'login' && mode !== 'register') return <LoginPage key={mode} mode={mode} />
  return <AuthTransition mode={mode} />
}

function AuthTransition({ mode }) {
  const [shown, setShown] = useState(mode)
  const stage = useRef(null)
  const opacity = useRef(1)

  useEffect(() => {
    if (!matchMedia('(min-width: 1024px)').matches) return
    // Warm the other illustration without mounting a second form.
    for (const name of ['lan', 'forest', 'minh', 'member', 'member2']) {
      const image = new Image()
      image.src = '/auth/' + name + '.webp'
      image.decode().catch(() => {})
    }
  }, [])

  useLayoutEffect(() => {
    const page = stage.current.firstElementChild
    const leaving = shown !== mode
    if (!leaving && opacity.current === 1) return

    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const finish = () => {
      opacity.current = leaving ? 0 : 1
      if (leaving) setShown(mode)
    }
    if (!leaving && document.activeElement === document.body)
      page.querySelector('input:not([disabled])')?.focus({ preventScroll: true })

    if (reduce.matches || !page.animate) {
      finish()
      return
    }
    const token = leaving ? '--auth-exit' : '--auth-enter'
    const duration = milliseconds(getComputedStyle(page).getPropertyValue(token))
    const fade = page.animate([{ opacity: opacity.current }, { opacity: leaving ? 0 : 1 }], {
      duration,
      easing: leaving ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(0,0,.25,1)',
      fill: 'both',
    })
    // Give a freshly mounted logo one paint to resolve before revealing the form.
    if (leaving || ![...page.querySelectorAll('img')].some((img) => !img.complete && img.offsetWidth)) {
      fade.startTime = document.timeline.currentTime
    }
    fade.onfinish = () => {
      finish()
      if (!leaving) fade.cancel()
    }
    const skip = () => {
      if (fade.playState !== 'idle') fade.finish()
    }
    reduce.addEventListener('change', skip)
    return () => {
      reduce.removeEventListener('change', skip)
      // A history reversal can interrupt either half of the fade.
      opacity.current = Number(getComputedStyle(page).opacity)
      fade.onfinish = null
      fade.cancel()
    }
  }, [mode, shown])

  return (
    <div className="auth-transition" ref={stage} inert={mode !== shown}>
      <LoginPage key={shown} mode={shown} />
    </div>
  )
}

function LoginPage({ mode }) {
  const { t, lang, setLang, setUser, notify } = useApp(),
    navigate = useNavigate(),
    { state } = useLocation()
  const [challenge, setChallenge] = useState(state?.challenge),
    [error, setError] = useState(),
    [fields, mark] = useState({}),
    [pending, busy] = useState(false)
  const login = mode === 'login',
    signup = mode === 'register',
    verify = mode === 'verify',
    reset = mode === 'reset'
  const [otp, setOtp] = useState('')
  const [resetToken, setResetToken] = useState('')
  useEffect(() => {
    if (!reset) return
    // An email link can also land in the already open reset form.
    function consumeLink() {
      const token = window.location.hash.slice(1)
      if (!token) return
      window.history.replaceState(window.history.state, '', window.location.pathname)
      if (/^[\da-f-]{36}\.[\w-]{43}$/i.test(token)) setResetToken(token)
    }
    consumeLink()
    window.addEventListener('hashchange', consumeLink)
    return () => window.removeEventListener('hashchange', consumeLink)
  }, [reset])
  const [until, setUntil] = useState(() => Number(sessionStorage.getItem('tram-auth-retry')) || 0)
  const [resend, setResend] = useState(state?.resend || 0)
  const deadline = ({ resendAt, serverTime }) =>
    Date.now() + Math.max(0, Date.parse(resendAt) - Date.parse(serverTime))
  const [now, setNow] = useState(Date.now)
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))
  const wait = Math.max(0, Math.ceil((resend - now) / 1000))
  const endAt = Math.max(resend, until)
  useEffect(() => {
    if (!endAt) return
    const timer = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= endAt) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [endAt])
  const label = {
    login: copy.signIn,
    register: copy.createAccount,
    verify: copy.verifyEmail,
    forgot: copy.accountRecovery,
    reset: copy.resetPassword,
  }[mode]
  async function submit(e) {
    e.preventDefault()
    if (pending || remaining || (verify && challenge && !validOtp(otp))) return
    const data = Object.fromEntries(new FormData(e.currentTarget)),
      { email, password, remember, code, token } = data
    busy(true)
    mark({})
    setError(null)
    try {
      if (login) {
        const r = await api.login({ email, password, remember: !!remember })
        localStorage.setItem('tram-account', crypto.randomUUID())
        if (!localStorage.getItem('tram-lang') && r.data.self.locale) setLang(r.data.self.locale)
        notify('')
        setUser(r.data.self)
        navigate('/', { replace: true })
      } else if (signup) {
        const r = await register(data, api)
        if (r.errors) {
          mark(r.errors)
          return
        }
        navigate('/verify', {
          state: { challenge: r.data.challengeId, resend: deadline(r.data) },
        })
      } else if ((verify && challenge) || reset) {
        if (reset && !validPassword(password)) return setError(passwordHint)
        await api.confirmCode(
          reset ? { token: token.trim(), newPassword: password } : { challengeId: challenge, code },
          reset,
        )
        notify(copy.successPleaseSignIn)
        navigate('/login', { replace: true })
      } else {
        const r = await api.requestCode(email, !verify)
        if (verify) {
          setChallenge(r.challengeId)
          setResend(deadline(r))
        } else navigate('/reset', { state: { resend: deadline(r) } })
        notify(copy.checkYourInbox)
      }
    } catch (err) {
      if (verify && challenge) {
        setOtp('')
        document.querySelector('input[name=code]')?.focus()
      }
      if (err.response?.status === 429) {
        const seconds = Number(err.response.headers?.['retry-after'])
        if (Number.isFinite(seconds) && seconds > 0) {
          const end = Date.now() + seconds * 1000
          if (!err.response.headers?.['x-resend-at']) sessionStorage.setItem('tram-auth-retry', String(end))
          setNow(Date.now())
          setUntil(end)
        }
      }
      setError(err)
    } finally {
      busy(false)
    }
  }
  const input = (name, label, type = 'text', props = {}) => (
    <Field
      key={name === 'token' ? resetToken : name}
      {...{ name, label, type }}
      error={
        fields[name]
          ? name === 'dob'
            ? copy.validDateAges13AndUp
            : name === 'fullName'
              ? copy.hint250LettersAndSpaces
              : name === 'email'
                ? copy.checkYourEmail
                : fields[name]
          : null
      }
      required
      {...props}
    />
  )
  return (
    <main className={signup ? 'entry entry-signup' : 'entry'}>
      <AuthVisual signup={signup} />
      <form onSubmit={submit}>
        <Brand />
        <div className="row between">
          <h1>
            {t(
              login
                ? 'Chào mừng trở lại|Welcome back'
                : signup
                  ? 'Tạo tài khoản của bạn|Create your account'
                  : label,
            )}
          </h1>
          <button
            type="button"
            aria-label={lang === 'vi' ? 'English' : 'Tiếng Việt'}
            onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
          >
            {lang === 'vi' ? 'EN' : 'VI'}
          </button>
        </div>
        {(login || signup) && (
          <p className="entry-intro">
            {t(
              login
                ? 'Đăng nhập để tiếp tục hành trình của bạn trên TramSpace.|Sign in to continue your journey on TramSpace.'
                : 'Tham gia cùng mọi người và chia sẻ khoảnh khắc của bạn.|Join the community and share your moments.',
            )}
          </p>
        )}
        {signup && (
          <>
            {input('fullName', copy.fullName, 'text', {
              autoComplete: 'name',
              maxLength: 50,
              placeholder: 'Nguyễn Văn A',
            })}
            <div className="entry-pair">
              <BirthDate error={fields.dob} />
              <label>
                {t(copy.gender)}
                <select name="gender">
                  <option value="OTHER">{t(copy.other)}</option>
                  <option value="FEMALE">{t(copy.female)}</option>
                  <option value="MALE">{t(copy.male)}</option>
                </select>
              </label>
            </div>
          </>
        )}
        {!((verify && challenge) || reset) &&
          input('email', 'Email', 'email', {
            autoComplete: 'email',
            placeholder: 'email@example.com',
          })}
        {verify && challenge && (
          <>
            <OtpInput
              label={t(copy.hint6DigitEmailCode)}
              value={otp}
              invalid={!!error}
              pending={pending}
              onChange={(v) => {
                setOtp(v)
                setError(null)
              }}
            />
            <p>
              {t(
                'Mã có hiệu lực 10 phút. Nhập sai tối đa 5 lần. Mã mới thay thế mã trước.|Codes expire in 10 minutes. Up to 5 incorrect attempts. A new code replaces the previous one.',
              )}
            </p>
            <button
              type="button"
              disabled={pending || !!remaining || !!wait}
              onClick={() => {
                setOtp('')
                setError(null)
                setChallenge(null)
              }}
            >
              {t(copy.resendCode)}
              {wait > 0 ? ' · ' + wait + 's' : ''}
            </button>
          </>
        )}
        {reset &&
          input('token', copy.fullRecoveryTokenFromEmail, 'password', {
            defaultValue: resetToken,
            autoComplete: 'off',
          })}
        {(login || signup || reset) &&
          input('password', copy.password, 'password', {
            autoComplete: login ? 'current-password' : 'new-password',
            placeholder: '••••••••',
          })}
        {signup && (
          <>
            {input('confirmPassword', copy.confirmPassword, 'password', {
              autoComplete: 'new-password',
              placeholder: '••••••••',
            })}
            <label>
              <input type="checkbox" name="terms" required />
              {t(copy.iAgreeToCreateAnAccountAnd)}
            </label>
          </>
        )}
        {login && (
          <div className="entry-options">
            <label>
              <input type="checkbox" name="remember" />
              {t(copy.rememberMe)}
            </label>
            <Link to="/forgot">{t(copy.forgotPassword)}</Link>
          </div>
        )}
        {reset && (
          <>
            <p>
              {t(
                'Liên kết có hiệu lực 15 phút. Chỉ dùng thư mới nhất.|Links expire in 15 minutes. Use the latest email only.',
              )}
            </p>
            {wait > 0 ? (
              <span role="timer">
                {t('Yêu cầu liên kết mới sau|Request another link in')} {wait}s
              </span>
            ) : (
              <Link to="/forgot">{t('Yêu cầu liên kết mới|Request a new link')}</Link>
            )}
          </>
        )}
        {(mode === 'forgot' || (verify && !challenge)) && (
          <p>
            {t(
              'Đăng ký, đăng nhập, gửi và xác nhận dùng chung tối đa 10 lượt trong 15 phút. Hãy kiểm tra cả thư rác.|Registration, sign-in, requests and confirmation share up to 10 attempts per 15 minutes. Check spam too.',
            )}
          </p>
        )}
        {remaining > 0 ? (
          <p role="timer">
            {t('Thử lại sau|Try again in')} {Math.floor(remaining / 60)}:
            {String(remaining % 60).padStart(2, '0')}
          </p>
        ) : (
          <Failure error={error} />
        )}
        <button
          className="primary full"
          disabled={pending || !!remaining || !!(verify && challenge && !validOtp(otp))}
        >
          {pending ? t(copy.working) : t(verify && !challenge ? copy.sendCode : label)}
        </button>
        {login ? (
          <>
            <div className="entry-providers">
              <span>{t('hoặc|or')}</span>
              <Identities />
            </div>
            <div className="entry-switch">
              {t('Chưa có tài khoản?|New to TramSpace?')} <Link to="/register">{t(copy.createAccount)}</Link>
            </div>
            <div className="entry-links">
              <Link to="/verify">{t(copy.verifyEmail)}</Link>
              <Link to="/about">{t('Giới thiệu TramSpace|About TramSpace')}</Link>
            </div>
          </>
        ) : (
          <div className="entry-switch">
            {signup && t('Đã có tài khoản? |Already have an account? ')}
            <Link to="/login">{t(copy.signIn)}</Link>
          </div>
        )}
      </form>
    </main>
  )
}
