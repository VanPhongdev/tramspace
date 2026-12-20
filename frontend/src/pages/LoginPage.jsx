import Identities from './Identities'
import { copy } from '../lib/copy'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Brand, Field, Failure } from '../components/UI'
import { useApp } from '../lib/state'
import { register, validPassword, passwordHint } from '../lib/forms'
import api from '../lib/api'
export default function LoginPage({ mode }) {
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
    if (pending || remaining) return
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
        navigate('/verify', { state: { challenge: r.data.challengeId, resend: deadline(r.data) } })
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
    <main className="auth">
      <section>
        <Brand />
        <h1>{t(copy.everyDayHasAStory)}</h1>
        <div className="station" />
        <p>{t(copy.shareMomentsWithThePeopleYouLove)}</p>
      </section>
      <form className="card pad" onSubmit={submit}>
        <div className="row between">
          <h2>{t(label)}</h2>
          <button type="button" onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}>
            {lang === 'vi' ? 'EN' : 'VI'}
          </button>
        </div>
        {signup && (
          <>
            {input('fullName', copy.fullName, 'text', { autoComplete: 'name', maxLength: 50 })}
            {input('dob', copy.dateOfBirth, 'date')}
            <label>
              {t(copy.gender)}
              <select name="gender">
                <option value="OTHER">{t(copy.other)}</option>
                <option value="FEMALE">{t(copy.female)}</option>
                <option value="MALE">{t(copy.male)}</option>
              </select>
            </label>
          </>
        )}
        {!((verify && challenge) || reset) && input('email', 'Email', 'email', { autoComplete: 'email' })}
        {verify && challenge && (
          <>
            {input('code', copy.hint6DigitEmailCode, 'text', {
              pattern: '[0-9]{6}',
              inputMode: 'numeric',
              autoComplete: 'one-time-code',
            })}
            <p>
              {t(
                'Mã có hiệu lực 10 phút. Nhập sai tối đa 5 lần. Mã mới thay thế mã trước.|Codes expire in 10 minutes. Up to 5 incorrect attempts. A new code replaces the previous one.',
              )}
            </p>
            <button
              type="button"
              disabled={pending || !!remaining || !!wait}
              onClick={() => setChallenge(null)}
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
          })}
        {signup && (
          <>
            {input('confirmPassword', copy.confirmPassword, 'password', {
              autoComplete: 'new-password',
            })}
            <label>
              <input type="checkbox" name="terms" required />
              {t(copy.iAgreeToCreateAnAccountAnd)}
            </label>
          </>
        )}
        {login && (
          <label>
            <input type="checkbox" name="remember" />
            {t(copy.rememberMe)}
          </label>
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
        <button className="primary full" disabled={pending || !!remaining}>
          {pending ? t(copy.working) : t(verify && !challenge ? copy.sendCode : label)}
        </button>
        {login ? (
          <>
            <Link to="/about">{t('Giới thiệu TramSpace|About TramSpace')}</Link>
            <Identities />
            <Link to="/forgot">{t(copy.forgotPassword)}</Link>
            <Link to="/verify">{t(copy.verifyEmail)}</Link>
            <hr />
            <Link className="soft" to="/register">
              {t(copy.createAccount)}
            </Link>
          </>
        ) : (
          <Link to="/login">{t(copy.signIn)}</Link>
        )}
      </form>
    </main>
  )
}
