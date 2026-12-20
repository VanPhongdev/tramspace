import { MoreSettings } from './Social'
import { copy } from '../lib/copy'
import { Link, useLocation, useNavigate, useBlocker } from 'react-router-dom'
import { useState, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Pencil as PencilIcon,
  UserRound,
  Monitor,
  Shield,
  Lock,
  Languages,
  Palette,
  ChevronRight,
  LogOut,
} from 'lucide-react'
import { useApp, useAction, useList, useGuard, request } from '../lib/state'
import { validPassword, passwordHint, acceptFiles } from '../lib/forms'
import api from '../lib/api'
import { Preview } from '../components/home/CreatePost'
import { Title, Confirm, Failure, Field, Status } from '../components/UI'
const sections = {
  profile: [UserRound, copy.editProfile],
  privacy: [Lock, copy.privacy],
  sessions: [Monitor, copy.sessions],
  security: [Shield, copy.changePassword],
  theme: [Palette, copy.appearance],
  language: [Languages, copy.language],
}
function Photo({ name, change, label }) {
  const { t } = useApp(),
    [file, set] = useState(),
    [error, fail] = useState()
  return (
    <div>
      <label className="file soft">
        <PencilIcon />
        {t(label)}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const f = e.target.files[0]
            if (!f) return
            const invalid = acceptFiles([f])
            fail(invalid)
            if (invalid) {
              e.target.value = ''
              return
            }
            set(f)
            change(f)
          }}
        />
      </label>
      {file ? (
        <Preview file={file} alt={file.name} />
      ) : (
        name && (
          <img
            crossOrigin={name?.includes('/api/v1/assets/') ? 'use-credentials' : undefined}
            src={name}
            alt=""
          />
        )
      )}
      <Failure error={error} />
      {(file || name) && (
        <button
          type="button"
          onClick={(e) => {
            set(null)
            change(null)
            e.currentTarget.parentElement.querySelector('input').value = ''
          }}
        >
          {t(copy.removeImage)}
        </button>
      )}
    </div>
  )
}
function Editor({ profile: p, privacy, refresh }) {
  const { t, lang, setUser, notify } = useApp(),
    navigate = useNavigate(),
    [changes, set] = useState({}),
    [version, base] = useState(p.version),
    [error, fail] = useState()
  const change = (k, v) => {
    set({ ...changes, [k]: v })
    fail(null)
  }
  const dirty = Object.keys(changes).length > 0
  const committed = useRef(false)
  const guard = useBlocker(() => dirty && !committed.current)
  useGuard(dirty)
  const until = new Date(new Date(p.usernameUpdatedAt).getTime() + 30 * 86400000),
    locked = p.usernameUpdatedAt && until > new Date()
  const action = useAction(
    async () => {
      const body = { ...changes, version }
      for (const key of ['avatar', 'cover'])
        if (key in body) {
          body[key + 'AssetId'] = body[key] ? (await api.upload([body[key]], key.toUpperCase()))[0] : null
          delete body[key]
        }
      if (body.links !== undefined)
        body.links = body.links
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean)
      return request('me/profile', 'PATCH', body)
    },
    (u) => {
      committed.current = true
      setUser(u)
      notify(copy.saved)
      set({})
      navigate(privacy ? '/settings' : '/profile/' + (u.username || u.id), { replace: true })
    },
  )
  const blocked = useLocation().state?.blocked,
    undo = useAction(
      () => request('me/blocks/' + blocked, 'DELETE'),
      () => navigate('/settings/privacy', { replace: true }),
    )
  const invalid = action.error?.response?.data?.errors || {}
  const field = (k, label, max = 150, props = {}) => (
    <Field
      key={k}
      label={label}
      name={k}
      value={changes[k] ?? p[k] ?? ''}
      onChange={(e) => change(k, e.target.value)}
      maxLength={max}
      error={invalid[k] ? copy.invalidValue : null}
      {...props}
    />
  )
  return (
    <form
      className="edit"
      onSubmit={(e) => {
        e.preventDefault()
        if (
          changes.links &&
          changes.links
            .split('\n')
            .filter(Boolean)
            .some((x) => !/^https:\/\//.test(x))
        )
          return fail(copy.useHTTPSLinks)
        if (dirty && !action.isPending) action.mutate()
      }}
    >
      {guard.state === 'blocked' && (
        <Confirm title={copy.discardUnsavedEdits} dismiss={false} close={guard.reset} run={guard.proceed} />
      )}
      <fieldset disabled={action.isPending}>
        {privacy ? (
          <>
            {blocked && (
              <button type="button" onClick={() => undo.mutate()}>
                {t(copy.undoLastBlock)}
              </button>
            )}
            <label>
              {t(copy.whoCanSeeYourFriends)}
              <select
                value={changes.friendListVisibility ?? p.friendListVisibility}
                onChange={(e) => change('friendListVisibility', e.target.value)}
              >
                <option value="PUBLIC">{t(copy.everyone)}</option>
                <option value="FRIENDS">{t(copy.friendsAlt)}</option>
                <option value="PRIVATE">{t(copy.onlyMe)}</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={changes.linksPublic ?? p.linksPublic}
                onChange={(e) => change('linksPublic', e.target.checked)}
              />
              {t(copy.showPublicLinks)}
            </label>
            <label>
              {t('Đối tượng mặc định|Default audience')}
              <select
                value={changes.defaultAudience ?? p.defaultAudience}
                onChange={(e) => change('defaultAudience', e.target.value)}
              >
                <option value="PUBLIC">{t(copy.everyone)}</option>
                <option value="FRIENDS">{t(copy.friendsAlt)}</option>
                <option value="PRIVATE">{t(copy.onlyMe)}</option>
              </select>
            </label>
            <Link to="/terms">{t('Điều khoản và quyền riêng tư|Terms and privacy')}</Link>
            <Link to="/blocks">{t('Đã chặn|Blocked people')}</Link>
          </>
        ) : (
          <>
            <div className="photos">
              <Photo
                name={changes.avatar === null ? '' : p.avatarUrl}
                label={copy.avatar}
                change={(f) => change('avatar', f)}
              />
              <Photo
                name={changes.cover === null ? '' : p.coverUrl}
                label={copy.cover}
                change={(f) => change('cover', f)}
              />
            </div>
            {field('name', copy.fullName, 50, { required: true, minLength: 2 })}
            {field('username', copy.username, 30, {
              readOnly: !!locked,
              pattern: '[A-Za-z0-9_]{3,30}',
            })}
            <small>
              {locked
                ? t(copy.availableFrom) + until.toLocaleDateString(lang)
                : t(copy.hint330LettersDigitsOrChangeOnce)}
            </small>
            <label>
              {t(copy.bio)}
              <textarea
                name="bio"
                maxLength={500}
                value={changes.bio ?? p.bio ?? ''}
                onChange={(e) => change('bio', e.target.value)}
              />
            </label>
            <label>
              {t(copy.upToFiveHTTPSLinksOnePer)}
              <textarea
                value={changes.links ?? p.links?.join('\n') ?? ''}
                onChange={(e) => change('links', e.target.value)}
              />
            </label>
            {field('hometown', copy.hometown)}
            {field('currentLocation', copy.location)}
            {field('occupation', copy.occupation, 100)}
            {field('major', copy.major, 100)}
            {field('dateOfBirth', copy.birthday, 10, {
              type: 'date',
              value: changes.dateOfBirth ?? p.dateOfBirth?.slice(0, 10) ?? '',
            })}
            <label>
              {t(copy.gender)}
              <select
                value={changes.gender === null ? '' : (changes.gender ?? p.gender ?? '')}
                onChange={(e) => change('gender', e.target.value === '' ? null : +e.target.value)}
              >
                <option value="">—</option>
                {[copy.male, copy.female, copy.other].map((x, i) => (
                  <option key={x} value={i}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <Failure error={error || action.error} />
        {action.error?.response?.status === 409 && (
          <button
            type="button"
            onClick={async () => {
              const result = await refresh()
              if (result.data) {
                base(result.data.version)
                action.reset()
              }
            }}
          >
            {t(copy.refreshAndKeepEdits)}
          </button>
        )}
        <button className="primary" disabled={!dirty}>
          {t(copy.saveChanges)}
        </button>
      </fieldset>
    </form>
  )
}
function Sessions() {
  const q = useList('sessions'),
    { t, lang, forget } = useApp(),
    [target, ask] = useState()
  const revoke = useAction(async (x) => {
    await request('sessions' + (x.id ? '/' + x.id : ''), 'DELETE')
    if (!x.id) forget()
  })
  return (
    <>
      {q.items.map((x) => (
        <div className="session" key={x.id}>
          <b>
            {[
              x.deviceLabel?.match(/Edg|Firefox|Chrome|Safari/)?.[0]?.replace('Edg', 'Edge'),
              x.deviceLabel?.match(/Windows|Android|iPhone|iPad|Mac OS|Linux/)?.[0],
            ]
              .filter(Boolean)
              .join(' · ') || t(copy.device)}
          </b>
          <small>{new Date(x.lastActiveAt || x.createdAt).toLocaleString(lang)}</small>
          {x.current ? t(copy.currentSession) : <button onClick={() => ask(x)}>{t(copy.revoke)}</button>}
        </div>
      ))}
      <Status q={q} />
      <button className="danger" onClick={() => ask({})}>
        {t(copy.logOutEverywhere)}
      </button>
      {target && (
        <Confirm
          title={target.id ? copy.revokeThisSession : copy.logOutEverywhereAlt}
          close={() => ask(null)}
          run={() => revoke.mutate(target)}
        />
      )}
      <Failure error={revoke.error} />
    </>
  )
}
function Password() {
  const { t, forget } = useApp(),
    [error, fail] = useState(),
    action = useAction((data) => request('me/password', 'PUT', data), forget)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const body = Object.fromEntries(new FormData(e.currentTarget))
        if (!validPassword(body.newPassword)) return fail(passwordHint)
        fail(null)
        action.mutate(body)
      }}
    >
      <Field required name="currentPassword" type="password" label={copy.currentPassword} />
      <Field required name="newPassword" type="password" label={copy.newPassword} />
      <Failure error={error || action.error} />
      <button className="primary" disabled={action.isPending}>
        {t(copy.changeAndSignInAgain)}
      </button>
    </form>
  )
}
export default function Settings() {
  const { t, logout, theme, setTheme, lang, setLang } = useApp(),
    key = useLocation().pathname.split('/')[2],
    [confirm, ask] = useState(false)
  const edit = ['profile', 'privacy'].includes(key),
    q = useQuery({
      queryKey: ['me'],
      enabled: edit,
      queryFn: ({ signal }) => request('me', 'GET', undefined, { signal }),
    })
  const choices =
    key === 'theme'
      ? [
          ['light', copy.light],
          ['dark', copy.dark],
          ['system', copy.system],
        ]
      : [
          ['vi', 'Tiếng Việt'],
          ['en', 'English'],
        ]
  return (
    <section className="card pad settings">
      <Title>{sections[key]?.[1] || copy.settings}</Title>
      {!key && (
        <>
          {Object.entries(sections).map(([k, [I, l]]) => (
            <Link key={k} to={'/settings/' + k}>
              <I />
              {t(l)}
              <ChevronRight />
            </Link>
          ))}
          <MoreSettings />
          <hr />
          <button onClick={() => ask(true)}>
            <LogOut />
            {t(copy.logOut)}
          </button>
        </>
      )}
      {edit &&
        (q.data && !q.error ? (
          <Editor key={key} profile={q.data} privacy={key === 'privacy'} refresh={q.refetch} />
        ) : (
          <Status q={q} />
        ))}
      {key === 'sessions' && <Sessions />}
      {key === 'security' && <Password />}
      {['theme', 'language'].includes(key) &&
        choices.map(([k, l]) => (
          <label key={k}>
            <input
              name="choice"
              type="radio"
              checked={k === (key === 'theme' ? theme : lang)}
              onChange={() => (key === 'theme' ? setTheme(k) : setLang(k))}
            />
            {t(l)}
          </label>
        ))}
      {confirm && <Confirm title={copy.logOutAlt} run={logout} close={() => ask(false)} />}
    </section>
  )
}
