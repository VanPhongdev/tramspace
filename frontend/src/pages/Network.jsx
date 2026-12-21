import { useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Status, Person, Dialog, Title } from '../components/UI'
import { request, useList, useAction, useApp } from '../lib/state'
import FeedPost from '../components/home/FeedPost'
import { Compass, CalendarDays, UsersRound, Hash, TrendingUp, UserPlus } from 'lucide-react'
const tabs = {
  explore: ['Khám phá|Explore', Compass],
  topics: ['Chủ đề|Topics', Hash],
  trends: ['Xu hướng|Trending', TrendingUp],
  suggestions: ['Gợi ý|Suggestions', UserPlus],
  communities: ['Cộng đồng|Communities', UsersRound],
  events: ['Sự kiện|Events', CalendarDays],
}
const labels = {
  OPEN: 'Mở|Open',
  APPROVAL: 'Cần duyệt|Approval',
  PUBLIC: 'Công khai|Public',
  FRIENDS: 'Bạn bè|Friends',
  PRIVATE: 'Riêng tư|Private',
  OWNER: 'Chủ nhóm|Owner',
  MEMBER: 'Thành viên|Member',
  MODERATOR: 'Điều hành|Moderator',
  PENDING: 'Chờ duyệt|Pending',
  APPROVE: 'Duyệt|Approve',
  REMOVE: 'Loại|Remove',
  PROMOTE: 'Bổ nhiệm|Promote',
  DEMOTE: 'Hạ quyền|Demote',
  GOING: 'Tham gia|Going',
  INTERESTED: 'Quan tâm|Interested',
  DECLINED: 'Không tham gia|Declined',
}
export default function Network() {
  const { t } = useApp(),
    { section = 'explore', id } = useParams()
  if (!Object.hasOwn(tabs, section)) return <Title>Không tìm thấy|Not found</Title>
  return (
    <>
      <div className="card pad">
        <Title>{tabs[section][0]}</Title>
        <Link to="/messages">{t('Tin nhắn|Messages')}</Link> · <Link to="/saved">{t('Đã lưu|Saved')}</Link>
        <div className="row wrap tabs">
          {Object.entries(tabs).map(([key, [label, Icon]]) => (
            <Link key={key} aria-current={section === key ? 'page' : undefined} to={'/discover/' + key}>
              <Icon size={18} />
              {t(label)}
            </Link>
          ))}
        </div>
      </div>
      {id && ['communities', 'events'].includes(section) ? (
        <Detail key={id} path={section + '/' + id} group={section === 'communities'} />
      ) : (
        <Browse key={section + id} section={section} id={id} />
      )}
    </>
  )
}
function Browse({ section, id }) {
  const { t } = useApp(),
    [term, set] = useState(''),
    [joined, filter] = useState(false),
    [period, choose] = useState('24h')
  const path = id
    ? 'topics/' + id + '/posts'
    : section === 'topics'
      ? 'topics?q=' + encodeURIComponent(term)
      : section === 'trends'
        ? 'trends?period=' + period
        : section
  const q = useList(path),
    act = useAction(([id, add]) =>
      add
        ? request('friend-requests', 'POST', { userId: id })
        : request('suggestions/' + id + '/dismiss', 'PUT'),
    )
  return (
    <>
      {section === 'topics' && !id && (
        <form
          className="card pad"
          onSubmit={(e) => {
            e.preventDefault()
            set(e.currentTarget.elements.term.value.replace(/^#/, ''))
          }}
        >
          <input maxLength={64} name="term" aria-label={t('Chủ đề|Topic')} />
          <button>{t('Tìm|Search')}</button>
        </form>
      )}
      {section === 'trends' && (
        <div className="row">
          {['24h', '7d'].map((p) => (
            <button key={p} aria-pressed={period === p} onClick={() => choose(p)}>
              {t(p === '24h' ? '24 giờ|24 hours' : '7 ngày|7 days')}
            </button>
          ))}
        </div>
      )}
      {['events', 'communities'].includes(section) && <Editor group={section === 'communities'} />}
      {section === 'communities' && (
        <div className="row tabs">
          <button aria-pressed={!joined} onClick={() => filter(false)}>
            {t('Tất cả|All')}
          </button>
          <button aria-pressed={joined} onClick={() => filter(true)}>
            {t('Đã tham gia|Joined')}
          </button>
        </div>
      )}
      {joined && q.items.length > 0 && !q.items.some((x) => x.members?.[0]?.state === 'ACTIVE') && (
        <p>{t('Chưa có nhóm đã tham gia trong danh sách đã tải.|No joined groups among loaded results.')}</p>
      )}
      {!q.error &&
        q.items
          .filter((x) => !joined || x.members?.[0]?.state === 'ACTIVE')
          .map((x) =>
            id || section === 'explore' ? (
              <FeedPost key={x.id} post={x} />
            ) : (
              <article className="card pad" key={x.id}>
                {section === 'suggestions' ? (
                  <>
                    <Person user={x} />
                    <div className="row wrap">
                      <button
                        disabled={act.isPending}
                        className="primary"
                        onClick={() => act.mutate([x.id, true])}
                      >
                        {t('Kết bạn|Add friend')}
                      </button>
                      <button disabled={act.isPending} onClick={() => act.mutate([x.id, false])}>
                        {t('Bỏ qua|Dismiss')}
                      </button>
                    </div>
                  </>
                ) : ['topics', 'trends'].includes(section) ? (
                  <Link to={'/discover/topics/' + x.id}>
                    <b>#{x.name}</b>
                    {x.posts && (
                      <small>
                        {' '}
                        · {x.posts} {t('bài viết|posts')} · {x.authors} {t('tác giả|authors')}
                      </small>
                    )}
                  </Link>
                ) : (
                  <Link className="discovery-item" to={'/discover/' + section + '/' + x.id}>
                    {section === 'events' ? <CalendarDays /> : <UsersRound />}
                    <h2>{x.name}</h2>
                    <Description x={x} />
                    {x.members?.[0] && (
                      <small>
                        {t(labels[x.members[0].state === 'PENDING' ? 'PENDING' : x.members[0].role])}
                      </small>
                    )}
                    {x.cancelled && <strong>{t('Đã hủy|Cancelled')}</strong>}
                  </Link>
                )}
              </article>
            ),
          )}
      <Status q={q} />
    </>
  )
}
function Description({ x }) {
  const { t, lang } = useApp()
  const format = (s) =>
    new Date(s).toLocaleString(lang, { timeZone: x.zone, dateStyle: 'medium', timeStyle: 'short' })
  return x.mode ? (
    <>
      <p>{x.description}</p>
      <small>
        {t(labels[x.mode])} · {x._count.members} {t('thành viên|members')}
      </small>
    </>
  ) : (
    <>
      <p>
        {format(x.startsAt)} – {format(x.endsAt)} ({x.zone})
      </p>
      <p>
        {x.location} · {x._count.attendees} {t('người tham gia|going')}
      </p>
    </>
  )
}
function Editor({ group, x, communityId }) {
  const { t } = useApp(),
    navigate = useNavigate(),
    [open, set] = useState(false),
    section = group ? 'communities' : 'events'
  const save = useAction(
    (values) =>
      request(section + (x ? '/' + x.id : ''), x ? 'PATCH' : 'POST', {
        ...values,
        communityId,
        version: x?.version,
      }),
    (row) => {
      set(false)
      navigate(row.closed ? '/discover/communities' : '/discover/' + section + '/' + row.id)
    },
  )
  const title = x ? 'Chỉnh sửa|Edit' : group ? 'Tạo cộng đồng|Create community' : 'Tạo sự kiện|Create event'
  const field = (name, label, type = 'text') => (
    <label>
      {t(label)}
      <input
        required
        name={name}
        type={type}
        minLength={2}
        maxLength={100}
        defaultValue={type === 'text' ? x?.[name] : x ? local(x[name]) : ''}
      />
    </label>
  )
  function local(s) {
    const d = new Date(s)
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  }
  return (
    <>
      <button className="primary" onClick={() => set(true)}>
        {t(title)}
      </button>
      {open && (
        <Dialog title={title} close={() => set(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const values = Object.fromEntries(new FormData(e.currentTarget))
              if (!group) {
                for (const key of ['startsAt', 'endsAt']) values[key] = new Date(values[key]).toISOString()
                values.zone = Intl.DateTimeFormat().resolvedOptions().timeZone
              }
              if (values.end) {
                values[group ? 'closed' : 'cancelled'] = true
                delete values.end
              }
              save.mutate(values)
            }}
          >
            {field('name', 'Tên|Name')}
            {group ? (
              <label>
                {t('Mô tả|Description')}
                <textarea name="description" maxLength={1000} defaultValue={x?.description} />
              </label>
            ) : (
              <>
                {field('location', 'Địa điểm|Location')}
                <p>{Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
                {field('startsAt', 'Bắt đầu|Start', 'datetime-local')}
                {field('endsAt', 'Kết thúc|End', 'datetime-local')}
              </>
            )}
            <label>
              {t('Quyền truy cập|Access')}
              <select
                name={group ? 'mode' : 'audience'}
                defaultValue={x?.mode || x?.audience || (group ? 'APPROVAL' : 'FRIENDS')}
              >
                {(group ? ['OPEN', 'APPROVAL'] : ['PUBLIC', 'FRIENDS', 'PRIVATE']).map((k) => (
                  <option key={k} value={k}>
                    {t(labels[k])}
                  </option>
                ))}
              </select>
            </label>
            {x && (
              <label>
                <input type="checkbox" name="end" />
                {t(
                  group
                    ? 'Xác nhận đóng nhóm|Confirm group closure'
                    : 'Xác nhận hủy sự kiện|Confirm cancellation',
                )}
              </label>
            )}
            <button disabled={save.isPending} className="primary">
              {t('Lưu|Save')}
            </button>
          </form>
        </Dialog>
      )}
    </>
  )
}
function Detail({ path, group }) {
  const { t, user } = useApp(),
    q = useQuery({ queryKey: ['resource', path], queryFn: () => request(path) }),
    x = q.data,
    me = x?.members?.[0]
  const change = useAction((state) =>
    group
      ? request(path + '/members/me', me ? 'DELETE' : 'PUT')
      : request(path + '/attendance', 'PUT', { state }),
  )
  if (q.error || !x) return <Status q={q} />
  return (
    <>
      <section className="card pad community-detail">
        {group ? <UsersRound /> : <CalendarDays />}
        <h2>{x.name}</h2>
        <Description x={x} />
        <Person user={x.owner} />
        <div className="row wrap">
          {x.cancelled ? (
            <strong>{t('Đã hủy|Cancelled')}</strong>
          ) : (
            <>
              {x.ownerId === user.id && <Editor group={group} x={x} />}
              {group
                ? x.ownerId !== user.id && (
                    <button disabled={change.isPending} onClick={() => change.mutate()}>
                      {t(
                        !me
                          ? 'Tham gia|Join'
                          : me.state === 'PENDING'
                            ? 'Rút yêu cầu|Withdraw request'
                            : 'Rời nhóm|Leave',
                      )}
                    </button>
                  )
                : ['GOING', 'INTERESTED', 'DECLINED'].map((state) => (
                    <button
                      key={state}
                      aria-pressed={x.attendees[0]?.state === state}
                      disabled={change.isPending || new Date(x.endsAt) <= new Date()}
                      onClick={() => change.mutate(state)}
                    >
                      {t(labels[state])}
                    </button>
                  ))}
            </>
          )}
        </div>
      </section>
      {me?.state === 'ACTIVE' && <Group path={path} version={x.version} me={me} />}
    </>
  )
}
function Group({ path, me, version }) {
  const [recipient, select] = useState(null)
  const transfer = useAction(
    () => request(path, 'PATCH', { version, ownerId: recipient.userId }),
    () => select(null),
  )
  const [target, choose] = useState(null)
  const restrict = useAction(
    (reason) =>
      request(path + '/posts/' + target.id + '/restrict', 'POST', { reason, version: target.version }),
    () => choose(null),
  )
  const { t } = useApp(),
    q = useList(path + '/members'),
    posts = useList(path + '/posts'),
    [text, set] = useState('')
  const act = useAction(([id, action, version]) =>
    request(path + '/members/' + id, 'PATCH', { action, version }),
  )
  const send = useAction(
    () => request('posts', 'POST', { text, audience: 'PRIVATE', groupId: me.groupId }),
    () => set(''),
  )
  return (
    <>
      <Editor group={false} communityId={me.groupId} />
      {recipient && (
        <Dialog title="Chuyển quyền sở hữu|Transfer ownership" close={() => select(null)}>
          <p>
            {t('Bạn sẽ mất quyền chủ sở hữu. Chủ mới là|You will lose ownership. New owner')}{' '}
            {recipient.user.displayName}
          </p>
          <button disabled={transfer.isPending} onClick={() => transfer.mutate()}>
            {t('Xác nhận chuyển quyền|Confirm transfer')}
          </button>
        </Dialog>
      )}
      <details className="card pad">
        <summary>{t('Thành viên|Members')}</summary>
        {!q.error &&
          q.items.map((x) => (
            <div key={x.id} className="row wrap">
              <Person user={x.user}>{t(labels[x.state === 'PENDING' ? x.state : x.role])}</Person>
              {me.role === 'OWNER' && x.state === 'ACTIVE' && x.role !== 'OWNER' && (
                <button onClick={() => select(x)}>{t('Chuyển quyền sở hữu|Transfer ownership')}</button>
              )}
              {me.role !== 'MEMBER' &&
                x.id !== me.id &&
                x.role !== 'OWNER' &&
                (me.role === 'OWNER' || x.role === 'MEMBER') &&
                [
                  'REMOVE',
                  ...(x.state === 'PENDING'
                    ? ['APPROVE']
                    : me.role === 'OWNER'
                      ? [x.role === 'MEMBER' ? 'PROMOTE' : 'DEMOTE']
                      : []),
                ].map((k) => (
                  <button
                    key={k}
                    disabled={act.isPending}
                    onClick={() => act.mutate([x.userId, k, x.version])}
                  >
                    {t(labels[k])}
                  </button>
                ))}
            </div>
          ))}
        <Status q={q} />
      </details>
      <form
        className="card pad"
        onSubmit={(e) => {
          e.preventDefault()
          send.mutate()
        }}
      >
        <label>
          {t('Chỉ thành viên|Members only')}
          <textarea required value={text} onChange={(e) => set(e.target.value)} maxLength={5000} />
        </label>
        <button disabled={send.isPending}>{t('Đăng trong nhóm|Post in group')}</button>
      </form>
      {!posts.error &&
        posts.items.map((p) => (
          <div key={p.id}>
            <FeedPost post={p} />
            {me.role !== 'MEMBER' && p.author.id !== me.userId && (
              <button onClick={() => choose(p)}>{t('Hạn chế trong nhóm|Restrict in group')}</button>
            )}
          </div>
        ))}
      <Status q={posts} />
      {target && (
        <Dialog title="Hạn chế bài viết|Restrict post" close={() => choose(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              restrict.mutate(e.currentTarget.elements.reason.value)
            }}
          >
            <label>
              {t('Lý do|Reason')}
              <textarea name="reason" minLength={3} maxLength={500} required />
            </label>
            <button disabled={restrict.isPending}>{t('Xác nhận|Confirm')}</button>
          </form>
        </Dialog>
      )}
    </>
  )
}
