import { copy } from '../../lib/copy'
import { useState } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import {
  House,
  MessageCircle,
  Compass,
  Bookmark,
  Users,
  Settings,
  Search,
  LogOut,
  Lock,
  Palette,
  Languages,
  Check,
  ChevronRight,
  ArrowLeft,
  Plus,
  UserRound,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Brand, Menu, Person, Avatar, Confirm, Icon } from '../UI'
import { useApp, useGuard, request } from '../../lib/state'
import CreatePost from '../home/CreatePost'
import { Lookup, BellMenu } from '../../pages/Social'
function Account() {
  const { user, t, theme, setTheme, lang, setLang, logout } = useApp(),
    [sub, set] = useState(''),
    [confirm, ask] = useState(false)
  const back = () => {
    set('')
    requestAnimationFrame(() => document.querySelector('.account .panel a')?.focus({ preventScroll: true }))
  }
  return (
    <>
      <div
        onClickCapture={(e) => {
          if (e.target.closest('button[aria-expanded]')) set('')
        }}
      >
        <Menu label={copy.account} trigger={<Avatar user={user} />} styleName="account" back={sub && back}>
          {(close) =>
            sub ? (
              <>
                <button autoFocus onClick={back}>
                  <ArrowLeft />
                  {t(copy.back)}
                </button>
                {(sub === 'theme'
                  ? [
                      ['light', copy.light],
                      ['dark', copy.dark],
                      ['system', copy.system],
                    ]
                  : [
                      ['vi', 'Tiếng Việt'],
                      ['en', 'English'],
                    ]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={key === (sub === 'theme' ? theme : lang)}
                    onClick={() => {
                      if (sub === 'theme') setTheme(key)
                      else setLang(key)
                    }}
                  >
                    {t(label)}
                    {key === (sub === 'theme' ? theme : lang) && <Check />}
                  </button>
                ))}
              </>
            ) : (
              <>
                <Person user={user} onClick={close} />
                <hr />
                <Link to="/settings" onClick={close}>
                  <Settings />
                  {t(copy.settings)}
                </Link>
                <Link to="/settings/privacy" onClick={close}>
                  <Lock />
                  {t(copy.privacy)}
                </Link>
                <button onClick={() => set('theme')}>
                  <Palette />
                  {t(copy.appearance)}
                  <ChevronRight />
                </button>
                <button onClick={() => set('lang')}>
                  <Languages />
                  {t(copy.language)}
                  <ChevronRight />
                </button>
                <hr />
                <button
                  onClick={() => {
                    close()
                    ask(true)
                  }}
                >
                  <LogOut />
                  {t(copy.logOut)}
                </button>
              </>
            )
          }
        </Menu>
      </div>
      {confirm && <Confirm title={copy.logOutOnThisDevice} close={() => ask(false)} run={logout} />}
    </>
  )
}
function Contacts() {
  const { user, t } = useApp(),
    q = useQuery({
      queryKey: ['contacts'],
      queryFn: ({ signal }) => request('users/' + user.id + '/friends', 'GET', null, { signal }),
    })
  return (
    <aside>
      {q.data?.length && !q.error ? (
        <>
          <h2>{t(copy.friendsAlt)}</h2>
          {q.data.slice(0, 6).map((x) => (
            <Person key={x.id} user={x} />
          ))}
        </>
      ) : (
        <>
          <h2>{t(copy.yourSpace)}</h2>
          <Person user={user} />
          <Link to="/settings/privacy">
            <Lock />
            {t(copy.privacy)}
          </Link>
          <Link to="/settings/sessions">
            <UserRound />
            {t(copy.sessions)}
          </Link>
        </>
      )}
    </aside>
  )
}
export default function MainLayout() {
  const { t, user } = useApp(),
    { pathname, search: params } = useLocation(),
    [writing, write] = useState(false),
    [search, show] = useState(false),
    [draft, keep] = useState({}),
    [hasDraft, mark] = useState(false)
  useGuard(hasDraft)
  const profile = '/profile/' + (user.username || user.id)
  const links = [
    ['/', House, copy.home],
    [profile, UserRound, copy.profile],
    ['/connections', Users, copy.friendsAlt],
    ['/discover', Compass, 'Khám phá|Explore'],
    ['/settings', Settings, copy.settings],
  ]
  const nav = links.map(([path, Symbol, label]) => (
    <Link
      className={
        path === pathname + params ||
        (path === '/' && pathname === '/') ||
        (path === '/settings' && pathname.startsWith('/settings/'))
          ? 'active'
          : ''
      }
      aria-current={path === pathname + params ? 'page' : undefined}
      key={path}
      title={t(label)}
      aria-label={t(label)}
      to={path}
    >
      <Symbol />
      <span>{t(label)}</span>
    </Link>
  ))
  return (
    <>
      <header>
        <Brand />
        <div className="desktop">
          <Lookup />
        </div>
        <div className="mobile">
          <Icon label={copy.search} onClick={() => show(!search)}>
            <Search />
          </Icon>
        </div>
        <Icon label={copy.createPost} onClick={() => write(true)}>
          <Plus />
        </Icon>
        <BellMenu />
        <Account />
      </header>
      {search && (
        <div className="mobile pad">
          <Lookup done={() => show(false)} />
        </div>
      )}
      <div className={'layout ' + (pathname === '/' ? 'home' : '')}>
        <nav aria-label={t(copy.navigation)}>
          {nav}
          <Link to="/messages" aria-label={t('Tin nhắn|Messages')}>
            <MessageCircle />
            <span>{t('Tin nhắn|Messages')}</span>
          </Link>
          <Link to="/saved" aria-label={t(copy.saved)}>
            <Bookmark />
            <span>{t(copy.saved)}</span>
          </Link>
        </nav>
        <main>
          <Outlet context={{ compose: () => write(true), hasDraft }} />
        </main>
        {pathname === '/' && <Contacts />}
      </div>
      <footer>
        <nav aria-label={t(copy.mobileNavigation)}>{nav}</nav>
      </footer>
      {writing && (
        <CreatePost
          initial={draft}
          close={(d) => {
            keep(d || {})
            mark(!!d)
            write(false)
          }}
        />
      )}
    </>
  )
}
