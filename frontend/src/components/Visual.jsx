import { useEffect, useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Play, Plus, ChevronLeft, ChevronRight } from 'lucide-react'
import { useList, useAction, useApp, request } from '../lib/state'
import api from '../lib/api'
import { Dialog, Avatar, Status, Icon } from './UI'
import './visual.css'

const src = (type, id) => api.raw.defaults.baseURL + '/api/v1/' + type + '/' + id + '/content'
export function Player({ id, auto = false, next }) {
  const { t } = useApp(),
    [loading, set] = useState(true),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0)
  const ref = useRef(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    const pause = () => {
      if (document.hidden) video.pause()
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) video.pause()
    })
    observer.observe(video)
    document.addEventListener('visibilitychange', pause)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', pause)
      video.pause()
      if (!video.isConnected) {
        video.removeAttribute('src')
        video.load()
      }
    }
  }, [id, attempt, error])
  return (
    <div className="movie">
      {loading && !error && <span role="status">{t('Đang tải…|Loading…')}</span>}
      {error ? (
        <button
          onClick={() => {
            fail(false)
            retry(attempt + 1)
          }}
        >
          {t('Video không khả dụng · Thử lại|Video unavailable · Retry')}
        </button>
      ) : (
        <video
          ref={ref}
          onLoadStart={() => set(true)}
          crossOrigin="use-credentials"
          key={id + attempt}
          controls
          playsInline
          autoPlay={auto}
          muted={auto}
          preload="metadata"
          onPlay={(e) => {
            for (const video of document.querySelectorAll('video')) if (video !== e.target) video.pause()
          }}
          onWaiting={() => set(true)}
          onCanPlay={() => set(false)}
          onError={() => fail(true)}
          onEnded={next}
          src={src('clips', id)}
        />
      )}
    </div>
  )
}
function Publish({ reel, replace, close }) {
  const { t } = useApp(),
    [progress, set] = useState(0),
    last = useRef(null)
  const publish = useAction(async ({ file, ...body }) => {
    if (!reel && file.type.startsWith('image/')) body.assetId = (await api.upload([file], 'STORY'))[0]
    else {
      let row = last.current?.file === file ? last.current.row : null
      if (row?.state === 'FAILED') row = await request('assets/' + row.id + '/retry', 'POST')
      if (!row) row = await request('clips', 'POST', { size: file.size, mime: file.type })
      last.current = { file, row }
      if (row.state === 'RESERVED') {
        row = await request('clips/' + row.id + '/content', 'PUT', file, {
          headers: { 'Content-Type': file.type },
          onUploadProgress: (e) => set(Math.round((100 * e.loaded) / file.size)),
        })
      }
      for (let i = 0; i < 12 && row.state === 'PROCESSING'; i++) {
        await new Promise((ok) => setTimeout(ok, 2000))
        row = await request('assets/' + row.id)
      }
      last.current = { file, row }
      if (row.state !== 'READY') throw Error('Media unavailable')
      body.clipId = row.id
    }
    if (replace)
      return request('reels/' + replace.id + '/clip', 'PUT', {
        clipId: body.clipId,
        version: replace.version,
      })
    return request(reel ? 'reels' : 'stories', 'POST', body)
  }, close)
  return (
    <Dialog
      title={replace ? 'Thay video|Replace video' : reel ? 'Tạo Reel|Create reel' : 'Tạo tin|Create story'}
      close={() => {
        if (!publish.isPending) close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          publish.mutate(Object.fromEntries(new FormData(e.currentTarget)))
        }}
      >
        <label>
          {t(
            reel
              ? 'Video tối đa 90 giây|Video up to 90 seconds'
              : 'Ảnh hoặc video tối đa 30 giây · Hiển thị 24 giờ|Photo or video up to 30 seconds · Visible for 24 hours',
          )}
          <input
            name="file"
            type="file"
            required
            accept={(reel ? '' : 'image/png,image/jpeg,image/webp,') + 'video/mp4,video/webm'}
            onChange={() => set(0)}
          />
        </label>
        <small>MP4 H.264 · WebM VP9 · 1080p · 200 MiB</small>
        {!replace && (
          <>
            <label>
              {t('Chú thích|Caption')}
              <textarea name="caption" maxLength={250} />
            </label>
            <label>
              {t('Ai có thể xem?|Audience')}
              <select name="audience">
                <option value="FRIENDS">{t('Bạn bè|Friends')}</option>
                <option value="PUBLIC">{t('Công khai|Public')}</option>
                <option value="PRIVATE">{t('Chỉ mình tôi|Only me')}</option>
              </select>
            </label>
          </>
        )}
        {publish.isPending && <progress max="100" value={progress} />}
        <button className="primary" disabled={publish.isPending}>
          {t(publish.isPending ? 'Đang xử lý|Processing' : publish.error ? 'Thử lại|Retry' : 'Đăng|Publish')}
        </button>
      </form>
    </Dialog>
  )
}
export function Stories() {
  const { t } = useApp(),
    q = useList('stories'),
    [current, set] = useState(null),
    [writing, write] = useState(false)
  return (
    <div className="tray">
      <button onClick={() => write(true)}>
        <Plus />
        {t('Tạo tin|Add story')}
      </button>
      {!q.error &&
        q.items.map((x, i) => (
          <button key={x.id} onClick={() => set(i)}>
            <Avatar user={x.owner} />
            {x.owner.displayName}
          </button>
        ))}
      {(q.error || q.hasNextPage || q.isPending) && <Status q={q} />}
      <Link to="/reels">
        <Play />
        {t('Reels')}
      </Link>
      {writing && <Publish close={() => write(false)} />}
      {current !== null && q.items[current] && !q.error && (
        <Dialog variant="cinema" title="Tin|Story" close={() => set(null)}>
          <Viewer key={q.items[current].id} q={q} index={current} change={set} close={() => set(null)} />
        </Dialog>
      )}
    </div>
  )
}
function Viewer({ q, index, change, close, reel = false }) {
  const { t, user } = useApp(),
    x = q.items[index],
    actor = x.owner || x.author,
    [editing, edit] = useState(false),
    [elapsed, set] = useState(0),
    [paused, pause] = useState(false)
  const remove = useAction(() => request('stories/' + x.id, 'DELETE'), close)
  const react = useAction(() =>
    request(
      'posts/' + x.id + '/reaction',
      x.liked ? 'DELETE' : 'PUT',
      x.liked ? undefined : { type: 'LOVE' },
    ),
  )
  const next = () => {
    if (q.items[index + 1]) change(index + 1)
    else if (!reel) close()
  }
  useEffect(() => {
    if (reel) return
    const timer = setInterval(() => {
      if (Date.now() >= Date.parse(x.expiresAt)) close()
      else if (!x.clipId && !paused && !document.hidden) set((v) => v + 1)
    }, 200)
    return () => clearInterval(timer)
  }, [x, paused, close, reel])
  useEffect(() => {
    if (elapsed >= 35) {
      if (q.items[index + 1]) change(index + 1)
      else close()
    }
  }, [elapsed, q.items, index, change, close])
  return (
    <div className="stage">
      {!reel && !x.clipId && <progress max="35" value={elapsed} />}
      <div className="row">
        <Avatar user={actor} />
        <b>{actor.name || actor.displayName}</b>
        {reel && actor.id === user.id && (
          <button onClick={() => edit(true)}>{t('Thay video|Replace video')}</button>
        )}
        {editing && <Publish reel replace={x} close={() => edit(false)} />}
        {!reel && actor.id === user.id && (
          <button disabled={remove.isPending} onClick={() => remove.mutate()}>
            {t('Xóa tin|Delete story')}
          </button>
        )}
      </div>
      {x.clipId ? (
        <Player id={x.clipId} auto next={next} />
      ) : (
        <button onClick={() => pause(!paused)}>
          <img
            crossOrigin="use-credentials"
            alt={x.caption || t('Ảnh trong tin|Story photo')}
            src={src('assets', x.assetId)}
          />
          {t(paused ? 'Tiếp tục|Resume' : 'Tạm dừng|Pause')}
        </button>
      )}
      <p>{x.caption || x.content}</p>
      <div className="row wrap">
        <Icon label="Trước|Previous" disabled={!index} onClick={() => change(Math.max(index - 1, 0))}>
          <ChevronLeft />
        </Icon>
        {reel && (
          <>
            <button onClick={() => react.mutate()} disabled={react.isPending}>
              {t(x.liked ? 'Bỏ thích|Unlike' : 'Thích|Like')} · {x.likeCount}
            </button>
            <Link to={'/posts/' + x.id}>{t('Bình luận|Comments')}</Link>
          </>
        )}
        {q.items[index + 1] ? (
          <Icon label="Tiếp|Next" onClick={next}>
            <ChevronRight />
          </Icon>
        ) : q.hasNextPage ? (
          <Status q={q} />
        ) : null}
      </div>
    </div>
  )
}
export function Reels() {
  const { t } = useApp(),
    q = useList('reels'),
    [index, set] = useState(0),
    [writing, write] = useState(false)
  return (
    <section className="card pad">
      <div className="row between">
        <h1>Reels</h1>
        <button onClick={() => write(true)}>{t('Tạo Reel|Create reel')}</button>
      </div>
      {writing && <Publish reel close={() => write(false)} />}
      {q.items[index] && !q.error ? (
        <Viewer key={q.items[index].id} q={q} change={set} index={index} reel />
      ) : (
        <Status q={q} />
      )}
    </section>
  )
}
