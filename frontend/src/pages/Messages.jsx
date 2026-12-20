import { useEffect, useState, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import { getAccessToken } from '../lib/api'
import { useApp, useList, useAction, request } from '../lib/state'
import { Status, Title, Avatar } from '../components/UI'

export function Stream() {
  const client = useQueryClient()
  useEffect(() => {
    let seq = 0,
      timer,
      closed = false
    const socket = io(import.meta.env.VITE_API_URL || window.location.origin, {
      auth: (done) => done({ token: getAccessToken() }),
      transports: ['websocket'],
    })
    function update() {
      client.removeQueries({ type: 'inactive', predicate: (q) => q.queryKey[0] !== 'draft' })
      client.invalidateQueries()
    }
    socket.on('connect', () => {
      socket.emit('subscribe', seq)
      if (seq) update()
    })
    socket.on('sync', (state) => {
      if (!state.reset && state.throughSeq <= seq) return
      if (seq || state.throughSeq) update()
      seq = state.throughSeq
    })
    function retry() {
      if (closed || socket.active) return
      clearTimeout(timer)
      timer = setTimeout(async () => {
        try {
          await request('me/settings')
          if (!closed) socket.connect()
        } catch {
          retry()
        }
      }, 15000)
    }
    socket.on('disconnect', retry)
    socket.on('connect_error', retry)
    return () => {
      closed = true
      clearTimeout(timer)
      socket.disconnect()
    }
  }, [client])
  return null
}
const label = (x) => x.name || x.displayName || x.username
export default function Messages() {
  const { user, t } = useApp(),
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
    <div className={'mailbox ' + (id ? 'open' : '')}>
      <section className="card pad">
        <Title>Tin nhắn|Messages</Title>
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
        {q.items
          .filter((x) => match(x.peer))
          .map((x) => (
            <Link
              className="row"
              key={x.id}
              aria-current={id === x.id ? 'page' : undefined}
              to={'/messages/' + x.id}
            >
              <Avatar user={x.peer} />
              <span>
                {label(x.peer)}
                {presence.items.some((p) => p.id === x.peer.id && p.online) && (
                  <small> · {t('Đang hoạt động|Online')}</small>
                )}
              </span>
              {x.unread > 0 && <strong>{x.unread}</strong>}
            </Link>
          ))}
        <Status q={q} />
      </section>
      {id && <Chat key={id} id={id} active={active} />}
    </div>
  )
}
function Chat({ id, active }) {
  const { t, user } = useApp(),
    [text, set] = useState(''),
    key = useRef(crypto.randomUUID()),
    path = 'conversations/' + id,
    q = useList(path + '/messages')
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
    () => request(path + '/messages', 'POST', { text }, { headers: { 'Idempotency-Key': key.current } }),
    () => {
      set('')
      key.current = crypto.randomUUID()
    },
  )
  return (
    <section className="card pad thread">
      <div className="row">
        <Link to="/messages">{t('Quay lại|Back')}</Link>
        <strong>{active && label(active.peer)}</strong>
      </div>
      <div className="timeline" aria-live="polite">
        {!q.error &&
          q.items.map((x) => (
            <div key={x.id} className={x.senderId === user.id ? 'soft pad' : 'pad'}>
              <p>{x.text}</p>
              <small>
                {new Date(x.createdAt).toLocaleTimeString()}{' '}
                {x.senderId === user.id && t(active?.readThrough >= x.seq ? 'Đã đọc|Read' : 'Đã gửi|Sent')}
              </small>
            </div>
          ))}
        <Status q={q} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) send.mutate()
        }}
      >
        <textarea
          aria-label={t('Tin nhắn|Message')}
          value={text}
          onChange={(e) => {
            set(e.target.value)
            key.current = crypto.randomUUID()
          }}
          required
          maxLength={4000}
          disabled={send.isPending}
        />
        <button className="primary" disabled={!!q.error || send.isPending || !text.trim()}>
          {t(send.isPending ? 'Đang gửi|Sending' : send.error ? 'Gửi lại|Retry' : 'Gửi|Send')}
        </button>
      </form>
    </section>
  )
}
