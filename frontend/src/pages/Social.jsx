import Identities from './Identities'
import { useState, useEffect } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Bell, Search, ArrowRight, Check, Copy, Shield, Ban, Flag } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Avatar, Person, Status, Title, Failure, Menu, Confirm } from '../components/UI'
import { useApp, useAction, useList, request } from '../lib/state'
import { copy } from '../lib/copy'

const titles = {
  incoming: 'Lời mời|Requests',
  outgoing: 'Đã gửi|Sent',
  followers: copy.followers,
  following: copy.following,
  friends: copy.friendsAlt,
  people: 'Mọi người|People',
  posts: copy.posts,
  blocks: 'Đã chặn|Blocked people',
  reports: 'Báo cáo của tôi|My reports',
  notifications: 'Thông báo|Notifications',
  shares: 'Bài chia sẻ|Shares',
  review: 'Kiểm duyệt|Review',
}
const states = {
  OPEN: 'Mới|Open',
  CLAIMED: 'Đang xử lý|Claimed',
  ESCALATED: 'Chuyển cấp|Escalated',
  CLOSED: 'Đã đóng|Closed',
}
const reasons = { ABUSE: 'Quấy rối|Harassment', FRAUD: 'Lừa đảo|Fraud', SPAM: 'Spam', OTHER: copy.other }
const decisions = {
  DISMISS: 'Bác báo cáo|Dismiss',
  DUPLICATE: 'Gộp trùng|Duplicate',
  ESCALATE: 'Chuyển cấp|Escalate',
  RESTRICT: 'Hạn chế nội dung|Restrict content',
}
function useResource(path) {
  return useQuery({
    queryKey: ['resource', path],
    queryFn: ({ signal }) => request(path, 'GET', undefined, { signal }),
  })
}
function Tabs({ keys, value, change, labels = titles }) {
  const { t } = useApp()
  return (
    <div className="row wrap tabs">
      {keys.map((x) => (
        <button key={x} aria-pressed={value === x} onClick={() => change(x)}>
          {t(labels[x])}
        </button>
      ))}
    </div>
  )
}
export function Lookup({ done }) {
  const [value, set] = useState(''),
    [term, commit] = useState(''),
    { t } = useApp(),
    navigate = useNavigate()
  const name = value.trim().replace(/^@/, '')
  useEffect(() => {
    const id = setTimeout(() => commit(name), 250)
    return () => clearTimeout(id)
  }, [name])
  const suggestions = useQuery({
    queryKey: ['suggest', term],
    enabled: !!term,
    queryFn: ({ signal }) =>
      request('search?type=people&limit=4&q=' + encodeURIComponent(term), 'GET', undefined, { signal }),
  })
  function go(close, user) {
    close()
    done?.()
    const exact = suggestions.data?.find((x) => x.username && x.username === name.toLowerCase())
    const person = user || (name === term && exact) || null
    navigate(person ? '/profile/' + (person.username || person.id) : '/search?q=' + encodeURIComponent(name))
  }
  return (
    <Menu
      combo
      styleName="lookup"
      label={copy.search}
      trigger={(attrs, close) => (
        <>
          <Search />
          <input
            {...attrs}
            value={value}
            maxLength={100}
            placeholder={t('Tìm người, bài viết|Find people or posts')}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name) go(close)
            }}
          />
        </>
      )}
    >
      {(close) => (
        <>
          {name && (term !== name || suggestions.isFetching) && (
            <small role="status">{t(copy.loading)}</small>
          )}
          {name === term && suggestions.error && <Failure error={suggestions.error} />}
          {name &&
            name === term &&
            !suggestions.isFetching &&
            !suggestions.error &&
            !suggestions.data?.length && (
              <small>{t('Không tìm thấy người phù hợp|No matching people')}</small>
            )}
          {name === term &&
            !suggestions.error &&
            suggestions.data?.map((x) => (
              <button key={x.id} role="option" aria-selected="false" onClick={() => go(close, x)}>
                <Avatar user={x} />
                {x.name} {x.username && '@' + x.username}
              </button>
            ))}
          <button
            role="option"
            aria-selected="false"
            disabled={!name}
            onClick={() => {
              close()
              done?.()
              navigate('/search?q=' + encodeURIComponent(name))
            }}
          >
            <Search />
            {t(copy.search)} {name}
          </button>
        </>
      )}
    </Menu>
  )
}
export function Results() {
  const [params, set] = useSearchParams(),
    q = params.get('q') || '',
    type = params.get('type') === 'posts' ? 'posts' : 'people'
  const list = useList('search?type=' + type + '&q=' + encodeURIComponent(q))
  return (
    <section className="card pad">
      <Title>{copy.search}</Title>
      <h2>{q}</h2>
      <Tabs keys={['people', 'posts']} value={type} change={(type) => set({ q, type })} />
      {list.items.map((x) => (
        <div key={x.id} className="social-line">
          {type === 'people' ? (
            <Person user={x} />
          ) : (
            <>
              <Person user={x.actor} />
              <Link to={'/posts/' + x.id}>
                {x.snippet}
                <ArrowRight />
              </Link>
            </>
          )}
        </div>
      ))}
      <Status q={list} empty="Không có kết quả phù hợp|No matching results" />
    </section>
  )
}
export function Connections() {
  const [params, set] = useSearchParams(),
    keys = ['incoming', 'outgoing', 'friends', 'followers', 'following'],
    tab = keys.includes(params.get('tab')) ? params.get('tab') : 'incoming'
  const { user, t } = useApp(),
    q = useList(
      tab === 'friends'
        ? 'users/' + user.id + '/friends'
        : 'me/' + (keys.indexOf(tab) < 2 ? 'friend-requests' : 'follows') + '?direction=' + tab,
    )
  return (
    <section className="card pad">
      <div className="row between wrap">
        <Title>{'Kết nối|Connections'}</Title>
        <Link className="soft" to="/discover/suggestions">
          {t('Gợi ý kết bạn|Suggestions')}
        </Link>
      </div>
      <Tabs keys={keys} value={tab} change={(tab) => set({ tab })} />
      <ConnectionRows tab={tab} items={q.items} />
      <Status q={q} />
    </section>
  )
}
export function ConnectionRows({ tab, items }) {
  const { t } = useApp()
  const act = useAction(([id, action]) =>
    request('friend-requests/' + id + action, action ? 'PUT' : 'DELETE'),
  )

  return (
    <>
      {' '}
      {items.map((x) => (
        <div className="social-line row wrap between" key={x.id}>
          <Person user={x.actor || x}>
            {x.source && t(x.source === 'EXPLICIT' ? 'Chủ động theo dõi|Direct follow' : 'Bạn bè|Friends')}
          </Person>
          {x.actor && (
            <div className="row wrap">
              {(tab === 'incoming'
                ? [
                    [copy.accept, '/accept'],
                    [copy.decline, '/reject'],
                  ]
                : [[copy.cancelRequest, '']]
              ).map(([l, a]) => (
                <button
                  disabled={act.isPending}
                  key={l}
                  className={a === '/accept' ? 'primary' : 'soft'}
                  onClick={() => act.mutate([x.id, a])}
                >
                  {t(l)}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <Failure error={act.error} />
    </>
  )
}
export function MoreSettings() {
  const q = useResource('me/settings'),
    { t, setLang, notify } = useApp()
  const update = useAction(
    (data) => request('me/settings', 'PATCH', { ...data, version: q.data.version }),
    (x) => {
      if (x.locale !== q.data.locale) setLang(x.locale)
      notify(copy.saved)
    },
  )
  return (
    <>
      <Link to="/blocks">
        <Ban />
        {t(titles.blocks)}
      </Link>
      <Link to="/reports">
        <Flag />
        {t(titles.reports)}
      </Link>
      {q.error || !q.data ? (
        <Status q={q} />
      ) : (
        <>
          <Identities linked={q.data.identities || []} />
          {!!q.data.roles?.length && (
            <Link to="/operations">
              <Shield />
              {t('Quản trị|Administration')}
            </Link>
          )}
          {q.data.canReview && (
            <Link to="/review">
              <Shield />
              {t(titles.review)}
            </Link>
          )}
          <label>
            <input
              type="checkbox"
              role="switch"
              checked={q.data.notifications}
              disabled={update.isPending}
              onChange={(e) => update.mutate({ notifications: e.target.checked })}
            />
            {t('Nhận thông báo mới|Receive new notifications')}
          </label>
          <label>
            {t('Ngôn ngữ mặc định của tài khoản|Default account language')}
            <select
              disabled={update.isPending}
              value={q.data.locale}
              onChange={(e) => update.mutate({ locale: e.target.value })}
            >
              <option value="vi">Tiếng Việt</option>
              <option value="en">English</option>
            </select>
          </label>
          <Failure error={update.error} />
        </>
      )}
    </>
  )
}
const events = {
  'friend.requested': 'đã gửi lời mời kết bạn|sent a friend request',
  'friend.accepted': 'đã chấp nhận lời mời|accepted your invitation',
  'follow.created': 'đã theo dõi bạn|followed you',
  'comment.created': 'đã bình luận|added a comment',
  'reaction.created': 'đã bày tỏ cảm xúc|reacted',
  'share.created': 'đã chia sẻ bài viết|shared your post',
}
export function Alerts({ panel = false, close }) {
  const { t, lang } = useApp(),
    q = useList('notifications'),
    navigate = useNavigate()
  const read = useAction((x) =>
    x
      ? request('notifications/' + x.id + '/read', 'PUT')
      : request('notifications/read', 'PUT', { throughSeq: q.items[0].seq }),
  )
  const unread = q.data?.pages[0]?.meta.unread
  return (
    <section className={panel ? '' : 'card pad'}>
      {panel ? <h2>{t(titles.notifications)}</h2> : <Title>{titles.notifications}</Title>}
      {!!unread && !!q.items.length && (
        <button disabled={read.isPending} onClick={() => read.mutate()}>
          <Check />
          {t('Đọc tất cả|Read all')} ({unread})
        </button>
      )}
      {q.items.map((x) => (
        <button
          key={x.id}
          className={'notice ' + (x.read ? '' : 'fresh')}
          onClick={async () => {
            try {
              await read.mutateAsync(x)
              close?.()
              navigate(
                x.shareId
                  ? '/shares/' + x.shareId
                  : x.postId
                    ? '/posts/' + x.postId
                    : '/profile/' + x.actor.id,
              )
            } catch {
              /* inline failure */
            }
          }}
        >
          <Avatar user={x.actor} />
          <span>
            {!x.read && <b>{t('Mới · |New · ')}</b>}
            {x.actor.displayName} {t(events[x.kind])}
            <small>{new Date(x.createdAt).toLocaleString(lang)}</small>
          </span>
        </button>
      ))}
      <Status q={q} />
      <Failure error={read.error} />
      {panel && (
        <Link to="/notifications" onClick={close}>
          {t('Xem tất cả|View all')}
        </Link>
      )}
    </section>
  )
}
export function BellMenu() {
  const { t } = useApp(),
    q = useList('notifications'),
    count = q.data?.pages[0]?.meta.unread
  const icon = (
    <>
      <Bell />
      {!!count && <b className="counter">{count}</b>}
    </>
  )
  return (
    <>
      <div className="desktop bell-container">
        <Menu label={titles.notifications} styleName="bells" trigger={icon}>
          {(close) => <Alerts panel close={close} />}
        </Menu>
      </div>
      <Link className="mobile icon bell-link" aria-label={t(titles.notifications)} to="/notifications">
        {icon}
      </Link>
    </>
  )
}
export function Lists({ type }) {
  const { t, lang } = useApp(),
    q = useList(type === 'shares' ? type : 'me/' + type),
    unblock = useAction((id) => request('me/blocks/' + id, 'DELETE'))
  return (
    <section className="card pad">
      <Title>{titles[type]}</Title>
      {q.items.map((x) => (
        <div className="social-line" key={x.id}>
          {type === 'shares' ? (
            <ShareItem item={x} />
          ) : type === 'blocks' ? (
            <div className="row between">
              <b>{x.name}</b>
              <button className="soft" disabled={unblock.isPending} onClick={() => unblock.mutate(x.id)}>
                {t('Bỏ chặn|Unblock')}
              </button>
            </div>
          ) : (
            <>
              <b>{t(states[x.state])}</b> · {new Date(x.createdAt).toLocaleDateString(lang)}
              <small>{x.id}</small>
            </>
          )}
        </div>
      ))}
      <Status q={q} />
      <Failure error={unblock.error} />
    </section>
  )
}
export function ShareDetail() {
  const { id } = useParams(),
    q = useResource('shares/' + id)
  return (
    <section className="card pad">
      <Title>{titles.shares}</Title>
      {q.error || !q.data ? <Status q={q} /> : <ShareItem item={q.data} detail />}
    </section>
  )
}
function ShareItem({ item: x, detail }) {
  const { t, user, notify } = useApp(),
    navigate = useNavigate(),
    [confirm, ask] = useState(false)
  const del = useAction(
    () => request('shares/' + x.id, 'DELETE'),
    () => {
      if (detail) navigate('/shares', { replace: true })
    },
  )
  const path = '/shares/' + x.id
  return (
    <>
      <Person user={x.actor}>
        {t({ PUBLIC: copy.public, FRIENDS: copy.friendsAlt, PRIVATE: copy.onlyMe }[x.audience])}
      </Person>
      <p>{x.note}</p>
      <div className="row wrap">
        <Link className="soft" to={detail ? '/posts/' + x.sourceId : path}>
          {t(detail ? 'Mở bài gốc|Open original' : 'Xem chia sẻ|View share')}
          <ArrowRight />
        </Link>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(location.origin + path)
              notify('Đã sao chép|Copied')
            } catch {
              notify('Không thể sao chép|Cannot copy')
            }
          }}
        >
          <Copy />
          {t('Sao chép|Copy')}
        </button>
        {x.actor.id === user.id ? (
          <button className="danger" onClick={() => ask(true)}>
            {t(copy.delete)}
          </button>
        ) : (
          <Link to={'/report/SHARE/' + x.id}>{t('Báo cáo|Report')}</Link>
        )}
      </div>
      {confirm && (
        <Confirm title="Xóa chia sẻ?|Delete share?" close={() => ask(false)} run={() => del.mutate()} />
      )}
    </>
  )
}
export function ReportForm() {
  const { targetType, id } = useParams(),
    { t, notify } = useApp(),
    navigate = useNavigate()
  const send = useAction(
    (data) => request('reports', 'POST', { targetType, targetId: id, ...data }),
    (x) => {
      notify('Đã tiếp nhận · ' + x.id + '|Received · ' + x.id)
      navigate('/reports', { replace: true })
    },
  )
  return (
    <section className="card pad">
      <Title>{'Gửi báo cáo|Submit report'}</Title>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send.mutate(Object.fromEntries(new FormData(e.currentTarget)))
        }}
      >
        <label>
          {t('Lý do|Reason')}
          <select name="reason">
            {Object.entries(reasons).map(([k, l]) => (
              <option key={k} value={k}>
                {t(l)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Ghi chú (không bắt buộc)|Note (optional)')}
          <textarea name="note" maxLength={500} />
        </label>
        <Failure error={send.error} />
        <button className="primary" disabled={send.isPending}>
          {t(copy.send)}
        </button>
      </form>
    </section>
  )
}
export function Review() {
  const { id } = useParams(),
    { t } = useApp(),
    q = useResource('me/settings')
  return (
    <main className="solo review">
      <Link to="/">{t('Về TramSpace|Back to TramSpace')}</Link>
      {q.error || !q.data ? (
        <Status q={q} />
      ) : !q.data.canReview ? (
        <Failure error={copy.accessDenied} />
      ) : id ? (
        <Case key={id} id={id} />
      ) : (
        <Queue />
      )}
    </main>
  )
}
function Queue() {
  const { t } = useApp(),
    [status, set] = useState('OPEN'),
    q = useList('review/reports?status=' + status)
  return (
    <section className="card pad">
      <h1>{t(titles.review)}</h1>
      <Tabs keys={Object.keys(states)} value={status} change={set} labels={states} />
      {q.items.map((x) => (
        <Link key={x.id} to={'/review/' + x.id} className="social-line row between">
          <span>
            {t(reasons[x.reason])} · {x.targetType}
            <small>{x.id}</small>
          </span>
          <ArrowRight />
        </Link>
      ))}
      <Status q={q} />
    </section>
  )
}
function Case({ id }) {
  const path = 'review/reports/' + id,
    q = useResource(path),
    x = q.data,
    { t } = useApp(),
    [choice, set] = useState('DISMISS'),
    [pending, ask] = useState()
  const change = useAction((data) =>
    data
      ? request(path + '/decisions', 'POST', { ...data, version: x.version })
      : request(path + '/claim', 'PUT', { version: x.version }),
  )
  if (q.error || !x) return <Status q={q} />
  const route = { USER: '/profile/', POST: '/posts/', SHARE: '/shares/' }[x.targetType]
  return (
    <section className="card pad">
      <Link to="/review">{t(titles.review)}</Link>
      <h1>{t(reasons[x.reason])}</h1>
      <small>{x.id}</small>
      <p>{x.note}</p>
      {route ? (
        <Link to={route + x.targetId}>
          {t('Xem đối tượng theo quyền hiện có|Open with current permissions')}
        </Link>
      ) : (
        <p>{x.targetId}</p>
      )}
      {x.actions.map((a) => (
        <p key={a.version}>
          {t(decisions[a.action] || states.CLAIMED)} · {a.reason}
        </p>
      ))}
      {['OPEN', 'ESCALATED'].includes(x.state) && (
        <button className="primary" disabled={change.isPending} onClick={() => change.mutate()}>
          {t('Nhận xử lý|Claim')}
        </button>
      )}
      {x.state === 'CLAIMED' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <label>
            {t('Quyết định|Decision')}
            <select name="action" value={choice} onChange={(e) => set(e.target.value)}>
              {Object.keys(decisions)
                .filter((k) => k !== 'RESTRICT' || ['POST', 'COMMENT'].includes(x.targetType))
                .map((k) => (
                  <option value={k} key={k}>
                    {t(decisions[k])}
                  </option>
                ))}
            </select>
          </label>
          {choice === 'ESCALATE' && (
            <label>
              {t('ID người nhận|Reviewer ID')}
              <input name="assigneeId" required />
            </label>
          )}
          {choice === 'DUPLICATE' && (
            <label>
              {t('Mã vụ gốc|Original case ID')}
              <input name="duplicateId" required />
            </label>
          )}
          <label>
            {t('Căn cứ xử lý|Decision rationale')}
            <textarea name="reason" required minLength={3} maxLength={500} />
          </label>
          <button className="primary" disabled={change.isPending}>
            {t('Ghi quyết định|Submit decision')}
          </button>
        </form>
      )}
      {pending && (
        <Confirm
          title="Xác nhận quyết định?|Confirm decision?"
          close={() => ask(null)}
          run={() => change.mutate(pending)}
        />
      )}
      <Failure error={change.error} />
    </section>
  )
}
