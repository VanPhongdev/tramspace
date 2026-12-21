import { sameGroup } from '../lib/presentation'
import { useEffect, useLayoutEffect, useState, useRef } from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { Paperclip, X, ArrowLeft, MessageCircle, Send } from 'lucide-react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useApp, useList, useAction, request } from '../lib/state'
import { Status, Title, Avatar, Dialog } from '../components/UI'

const label = (x) => x.name || x.displayName || x.username
function Preview({ id }) {
  const { t } = useApp()
  // Only project existing pages. Never fetch every thread to render the inbox.
  const { data, error } = useQuery({
    queryKey: ['list', 'conversations/' + id + '/messages'],
    queryFn: skipToken,
    select: (cache) => cache.pages[0]?.data[0],
  })
  if (!data || error) return null
  return (
    <small>
      {data.text ||
        (data.resourceRef ? t('Bài viết|Post') : t('Bài viết không còn khả dụng|Post unavailable'))}
    </small>
  )
}
function Online({ presence, peer }) {
  const { t } = useApp()
  return !presence.error && presence.items.some((p) => p.id === peer.id && p.online) ? (
    <small className="online">{t('Đang hoạt động|Online')}</small>
  ) : null
}
export default function Messages() {
  const { user, t, lang } = useApp(),
    { id } = useParams(),
    navigate = useNavigate(),
    [query, set] = useState('')
  const q = useList('conversations'),
    friends = useList('users/' + user.id + '/friends'),
    presence = useList('presence')
  const privacy = useQuery({ queryKey: ['resource', 'me/privacy'], queryFn: () => request('me/privacy') })
  const toggle = useAction(() =>
    request('me/privacy', 'PATCH', { version: privacy.data.version, presence: !privacy.data.presence }),
  )
  const start = useAction(
    (userId) => request('conversations', 'POST', { userId }),
    (row) => navigate('/messages/' + row.id),
  )
  const match = (x) => label(x)?.toLowerCase().includes(query.toLowerCase())
  const active = q.items.find((x) => x.id === id)
  return (
    <div className={'card mailbox ' + (id ? 'open' : '')}>
      <section className="mail-list pad">
        {id ? <h2>{t('Tin nhắn|Messages')}</h2> : <Title>Tin nhắn|Messages</Title>}
        <input
          type="search"
          aria-label={t('Tìm hội thoại|Search conversations')}
          placeholder={t('Tìm hội thoại|Search conversations')}
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        {privacy.data && (
          <label>
            <input
              type="checkbox"
              checked={!!privacy.data.presence}
              disabled={toggle.isPending}
              onChange={() => toggle.mutate()}
            />
            {t('Cho bạn bè thấy khi online|Show online status to friends')}
          </label>
        )}
        <details>
          <summary>{t('Tin nhắn mới|New message')}</summary>
          {friends.items.filter(match).map((x) => (
            <button className="row" key={x.id} disabled={start.isPending} onClick={() => start.mutate(x.id)}>
              <Avatar user={x} />
              {label(x)}
            </button>
          ))}
          <Status q={friends} />
        </details>
        {q.items.length > 0 && !q.items.some((x) => match(x.peer)) && (
          <p>{t('Không có hội thoại phù hợp|No matching conversations')}</p>
        )}
        {q.items
          .filter((x) => match(x.peer))
          .map((x) => (
            <Link
              className="row conversation"
              key={x.id}
              aria-current={id === x.id ? 'page' : undefined}
              to={'/messages/' + x.id}
            >
              <Avatar user={x.peer} />
              <span>
                <b>{label(x.peer)}</b>
                <Online presence={presence} peer={x.peer} />
                <Preview id={x.id} />
              </span>
              {x.updatedAt && (
                <time dateTime={x.updatedAt}>
                  {new Date(x.updatedAt).toLocaleDateString(lang, { day: 'numeric', month: 'short' })}
                </time>
              )}
              {x.unread > 0 && <strong>{x.unread}</strong>}
            </Link>
          ))}
        <Status q={q} />
      </section>
      {id ? (
        <Chat key={id} id={id} active={active} presence={presence} />
      ) : (
        <div className="mail-start">
          <MessageCircle />
          {t('Chọn một cuộc trò chuyện|Select a conversation')}
        </div>
      )}
    </div>
  )
}
function Picker({ pick }) {
  const { t } = useApp(),
    q = useList('feed')
  return (
    <Dialog title="Đính kèm bài viết|Attach post" close={() => pick(null)}>
      <p>{t('Cả hai cần có quyền xem bài.|Both people need access to the post.')}</p>
      {!q.error &&
        q.items.map((p) => (
          <button className="row pad" key={p.id} onClick={() => pick(p)}>
            <Avatar user={p.author} />
            {label(p.author)} · {p.content.slice(0, 70) || t('Đa phương tiện|Media')}
          </button>
        ))}
      <Status q={q} />
    </Dialog>
  )
}
function Chat({ id, active, presence }) {
  const [post, attach] = useState(null),
    [open, show] = useState(false)
  const { t, user, lang } = useApp(),
    [text, set] = useState(''),
    key = useRef(crypto.randomUUID()),
    path = 'conversations/' + id,
    q = useList(path + '/messages')
  const [offline, setOffline] = useState(!navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const timeline = useRef(null),
    follow = useRef(true),
    anchor = useRef(null)
  useLayoutEffect(() => {
    const box = timeline.current
    const container = box.closest('.mailbox')
    const viewport = window.visualViewport
    function resize() {
      if (viewport && matchMedia('(max-width:700px)').matches) {
        container.style.setProperty('--chat-height', viewport.height + 'px')
      } else container.style.removeProperty('--chat-height')
      if (follow.current) box.scrollTop = box.scrollHeight
    }
    resize()
    viewport?.addEventListener('resize', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      container.style.removeProperty('--chat-height')
    }
  }, [])
  const rows = q.error ? [] : [...q.items].reverse()
  useLayoutEffect(() => {
    const box = timeline.current
    if (!box) return
    if (follow.current) box.scrollTop = box.scrollHeight
    else if (anchor.current) {
      const { seq, top } = anchor.current
      const row = box.querySelector('[data-seq="' + seq + '"]')
      if (row) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - top
    }
  }, [q.data, q.isFetching, q.error])
  function remember() {
    const box = timeline.current
    follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 56
    if (follow.current) return
    const top = box.getBoundingClientRect().top
    const row = Array.from(box.querySelectorAll('[data-seq]')).find(
      (r) => r.getBoundingClientRect().bottom > top,
    )
    if (row) anchor.current = { seq: row.dataset.seq, top: row.getBoundingClientRect().top - top }
  }
  const seq = q.items[0]?.seq,
    client = useQueryClient()
  useEffect(() => {
    if (!seq) return
    const mark = () => {
      if (!document.hidden)
        request(path + '/read', 'PUT', { throughSeq: seq })
          .then(() => client.invalidateQueries({ queryKey: ['list', 'conversations'] }))
          .catch(() => {})
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [seq, path, client])
  const send = useAction(
    () =>
      request(
        path + '/messages',
        'POST',
        { text: text.trim() || undefined, resourceRef: post?.id },
        { headers: { 'Idempotency-Key': key.current } },
      ),
    () => {
      set('')
      attach(null)
      key.current = crypto.randomUUID()
    },
  )
  return (
    <section className="chat-thread">
      <div className="row chat-heading">
        <Link to="/messages" aria-label={t('Quay lại|Back')}>
          <ArrowLeft />
        </Link>
        {active && <Avatar user={active.peer} />}
        <div>
          <h1>{active ? label(active.peer) : t('Hội thoại|Conversation')}</h1>
          {active && <Online peer={active.peer} presence={presence} />}
        </div>
      </div>
      <div className="timeline" role="log" ref={timeline} onScroll={remember} aria-live="polite">
        <Status q={q} />
        {rows.map((x, i) => {
          const before = rows[i - 1],
            after = rows[i + 1],
            date = new Date(x.createdAt),
            day = date.toLocaleDateString(lang)
          const grouped = (y) => sameGroup(x, y)
          const mine = x.senderId === user.id
          return (
            <div key={x.id} data-seq={x.seq}>
              {(!before || new Date(before.createdAt).toLocaleDateString(lang) !== day) && (
                <div className="day">{day}</div>
              )}
              <div className={'message ' + (mine ? 'mine ' : '') + (grouped(before) ? 'joined' : '')}>
                {x.text && <p>{x.text}</p>}
                {x.resourceRef && (
                  <Link to={'/posts/' + x.resourceRef}>
                    <Paperclip />
                    {t('Mở bài viết|Open post')}
                  </Link>
                )}
                {x.unavailable && <small>{t('Bài viết không còn khả dụng|Post unavailable')}</small>}
              </div>
              {!grouped(after) && (
                <small className={mine ? 'receipt' : ''}>
                  <time dateTime={x.createdAt}>
                    {date.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })}
                  </time>
                  {mine && ' · ' + t(active?.readThrough >= x.seq ? 'Đã đọc|Read' : 'Đã gửi|Sent')}
                </small>
              )}
            </div>
          )
        })}
      </div>
      {open && (
        <Picker
          pick={(p) => {
            attach(p)
            show(false)
            key.current = crypto.randomUUID()
          }}
        />
      )}
      <div className="chat-compose">
        {offline && (
          <small className="full" role="status">
            {t('Thiết bị đang ngoại tuyến|Your device is offline')}
          </small>
        )}
        <button
          title={t('Đính kèm bài viết|Attach post')}
          aria-label={
            post ? t('Gỡ bài của |Remove post by ') + label(post.author) : t('Đính kèm bài viết|Attach post')
          }
          className="attach-post"
          disabled={send.isPending}
          onClick={() => {
            if (post) {
              attach(null)
              key.current = crypto.randomUUID()
            } else show(true)
          }}
        >
          {post ? <X size={18} aria-hidden="true" /> : <Paperclip size={18} aria-hidden="true" />}
          {post ? t('Gỡ bài của |Remove post by ') + label(post.author) : null}
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if ((post || text.trim()) && !send.isPending && !q.error) send.mutate()
          }}
        >
          <textarea
            aria-label={t('Tin nhắn|Message')}
            placeholder={t('Viết tin nhắn…|Write a message…')}
            value={text}
            onChange={(e) => {
              set(e.target.value)
              key.current = crypto.randomUUID()
            }}
            required={!post}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if ((post || text.trim()) && !send.isPending && !q.error) send.mutate()
              }
            }}
            maxLength={4000}
            readOnly={send.isPending}
          />
          <button className="primary" disabled={!!q.error || send.isPending || (!post && !text.trim())}>
            <Send />
            {t(send.isPending ? 'Đang gửi|Sending' : send.error ? 'Gửi lại|Retry' : 'Gửi|Send')}
          </button>
        </form>
      </div>
    </section>
  )
}
