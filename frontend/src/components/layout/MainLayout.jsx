import { copy } from '../../lib/copy'
import { useSyncExternalStore, useState, useLayoutEffect, useRef } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import {
  House,
  Clapperboard,
  CalendarDays,
  Share2,
  UsersRound,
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
import { Brand, Menu, Person, Avatar, Confirm, Icon } from '../UI'
import { useApp, useGuard, useList } from '../../lib/state'
import CreatePost from '../home/CreatePost'
import { Lookup, BellMenu, ConnectionRows } from '../../pages/Social'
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
                <Link to="/saved" onClick={close}>
                  <Bookmark />
                  {t(copy.saved)}
                </Link>
                <Link to="/shares" onClick={close}>
                  <Share2 />
                  {t('Bài chia sẻ|Shares')}
                </Link>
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
const wide = matchMedia('(min-width:1111px)')
function observeWidth(update) {
  wide.addEventListener('change', update)
  return () => wide.removeEventListener('change', update)
}
function Contacts() {
  const { user, t } = useApp(),
    q = useList('users/' + user.id + '/friends'),
    requests = useList('me/friend-requests?direction=incoming')
  return (
    <aside>
      {requests.items.length && !requests.error ? (
        <>
          <div className="row between">
            <h2>{t('Lời mời kết bạn|Requests')}</h2>
            <Link to="/connections">{t('Xem tất cả|View all')}</Link>
          </div>
          <ConnectionRows tab="incoming" items={requests.items.slice(0, 1)} />
        </>
      ) : (
        <Link to="/discover/suggestions">
          <UsersRound />
          {t('Gợi ý kết bạn|Suggestions')}
        </Link>
      )}
      <hr />
      {q.items.length && !q.error ? (
        <>
          <h2>{t('Người liên hệ|Contacts')}</h2>
          {q.items.slice(0, 6).map((x) => (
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
    { pathname } = useLocation(),
    [writing, write] = useState(false),
    [search, show] = useState(false),
    [draft, keep] = useState({}),
    [hasDraft, mark] = useState(false)
  const showContacts = useSyncExternalStore(observeWidth, () => wide.matches)
  useGuard(hasDraft)
  const content = useRef(null)
  useLayoutEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const transition = content.current.animate([{ opacity: 0.8 }, { opacity: 1 }], { duration: 145 })
      return () => transition.cancel()
    }
  }, [pathname])

  const primary = [
    ['/', House, copy.home],
    ['/connections', UsersRound, copy.friendsAlt],
    ['/reels', Clapperboard, 'Reels'],
    ['/discover', Compass, 'Khám phá|Explore'],
  ]
  const chat = ['/messages', MessageCircle, 'Tin nhắn|Messages']
  const side = [
    ...primary.slice(0, 3),
    ['/discover/communities', Users, 'Cộng đồng|Communities'],
    ['/discover/events', CalendarDays, 'Sự kiện|Events'],
    ['/saved', Bookmark, copy.saved],
    ['/shares', Share2, 'Bài chia sẻ|Shares'],
    ['/settings', Settings, copy.settings],
    ...primary.slice(3),
    chat,
  ]
  function links(items) {
    return items.map(([path, Symbol, label]) => {
      const active =
        pathname === path ||
        (path !== '/' &&
          pathname.startsWith(path + '/') &&
          !items.some(([other]) => other.length > path.length && pathname.startsWith(other)))
      return (
        <Link
          key={path}
          title={t(label)}
          aria-label={t(label)}
          className={active ? 'active' : ''}
          aria-current={active ? 'page' : undefined}
          to={path}
        >
          <Symbol />
          <span>{t(label)}</span>
        </Link>
      )
    })
  }
  return (
    <>
      <header>
        <Brand />
        <div className="desktop">
          <Lookup />
        </div>
        <nav className="topnav" aria-label={t(copy.navigation)}>
          {links(primary)}
        </nav>
        <Link className="inbox-link" aria-label={t(chat[2])} to="/messages">
          <MessageCircle />
        </Link>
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
      <div
        className={
          'layout ' + (pathname === '/' ? 'home' : pathname.startsWith('/messages') ? 'chat-layout' : '')
        }
      >
        <nav aria-label={t(copy.navigation)}>
          <Link
            to={'/profile/' + (user.username || user.id)}
            aria-label={t(copy.profile)}
            title={t(copy.profile)}
            className="person"
          >
            <Avatar user={user} />
            <span>{user.name || user.displayName}</span>
          </Link>
          {links(side)}
        </nav>
        <main ref={content}>
          <Outlet context={{ compose: () => write(true), hasDraft }} />
        </main>
        {pathname === '/' && showContacts && <Contacts />}
      </div>
      <footer>
        <nav aria-label={t(copy.mobileNavigation)}>{links([...primary, chat])}</nav>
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
