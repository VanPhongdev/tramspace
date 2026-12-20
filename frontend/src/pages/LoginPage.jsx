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
  const label = {
    login: copy.signIn,
    register: copy.createAccount,
    verify: copy.verifyEmail,
    forgot: copy.accountRecovery,
    reset: copy.resetPassword,
  }[mode]
  async function submit(e) {
    e.preventDefault()
    if (pending) return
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
        setUser(r.data.self)
        navigate('/', { replace: true })
      } else if (signup) {
        const r = await register(data, api)
        if (r.errors) {
          mark(r.errors)
          return
        }
        navigate('/verify', { state: { challenge: r.data.challengeId } })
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
        if (verify) setChallenge(r.challengeId)
        else navigate('/reset')
        notify(copy.checkYourInbox)
      }
    } catch (err) {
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
            <button type="button" onClick={() => setChallenge(null)}>
              {t(copy.resendCode)}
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
        <Failure error={error} />
        <button className="primary full" disabled={pending}>
          {pending ? t(copy.working) : t(verify && !challenge ? copy.sendCode : label)}
        </button>
        {login ? (
          <>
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
