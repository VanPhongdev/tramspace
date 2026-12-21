import { useEffect, useState, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Play, Plus, Heart, MessageCircle, Pause, ChevronLeft, ChevronRight } from 'lucide-react'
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
      if (!entry.isIntersecting && !video.paused) video.pause()
    })
    observer.observe(video)
    document.addEventListener('visibilitychange', pause)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', pause)
      // StrictMode replays effects while the element is still attached.
      if (!video.isConnected) {
        video.pause()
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
          autoPlay={auto && !matchMedia('(prefers-reduced-motion: reduce)').matches}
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
    [file, select] = useState(null),
    preview = useRef(null),
    [progress, set] = useState(0),
    last = useRef(null)
  useEffect(() => {
    document.querySelectorAll('video').forEach((v) => v.pause())
    if (!file) return
    const url = URL.createObjectURL(file)
    preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  const publish = useAction(async ({ file, ...body }) => {
    if (!reel && file.type.startsWith('image/')) body.assetId = (await api.upload([file], 'STORY'))[0]
    else {
      let row = last.current?.file === file ? last.current.row : null
      if (row?.state === 'FAILED') row = await request('assets/' + row.id + '/retry', 'POST')
      if (!row)
        row = await request('clips', 'POST', {
          size: file.size,
          mime: file.type,
          purpose: reel ? 'REEL' : 'STORY',
        })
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
            disabled={publish.isPending}
            onChange={(e) => {
              set(0)
              select(e.target.files[0])
            }}
          />
        </label>
        {file &&
          (file.type.startsWith('video/') ? (
            <video ref={preview} playsInline controls className="story-preview" />
          ) : (
            <img ref={preview} className="story-preview" alt={t('Xem trước|Preview')} />
          ))}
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
        {publish.isPending && (
          <progress aria-label={t('Đang đăng|Publishing')} max="100" value={progress || undefined} />
        )}
        <button className="primary" disabled={publish.isPending}>
          {t(publish.isPending ? 'Đang xử lý|Processing' : publish.error ? 'Thử lại|Retry' : 'Đăng|Publish')}
        </button>
      </form>
    </Dialog>
  )
}
function StoryPhoto({ id, ready, alt }) {
  const { t } = useApp()
  const [failed, fail] = useState(false)
  return failed ? (
    <button onClick={() => fail(false)}>{t('Không thể tải ảnh · Thử lại|Photo unavailable · Retry')}</button>
  ) : (
    <img
      className="story-photo"
      crossOrigin="use-credentials"
      alt={alt}
      src={src('assets', id)}
      onLoad={ready}
      onError={() => fail(true)}
    />
  )
}
function StoryCard({ item, seen, open }) {
  const { t } = useApp(),
    [broken, fail] = useState(false)
  return (
    <button
      className={seen ? 'seen' : ''}
      onClick={open}
      aria-label={item.owner.displayName + (seen ? t(' · Đã xem| · Viewed') : '')}
    >
      {item.assetId != null && !broken ? (
        <img
          loading="lazy"
          alt=""
          className="story-cover"
          crossOrigin="use-credentials"
          src={src('assets', item.assetId)}
          onError={() => fail(true)}
        />
      ) : item.clipId ? (
        <Play />
      ) : (
        <span>{t('Ảnh không khả dụng|Image unavailable')}</span>
      )}
      <Avatar user={item.owner} />
      <span>{item.owner.displayName}</span>
    </button>
  )
}
export function Stories() {
  const { t, user } = useApp(),
    client = useQueryClient(),
    tray = useRef(null),
    q = useList('stories'),
    [position, move] = useState(0),
    [current, set] = useState(null),
    [writing, write] = useState(false)
  const currentIndex = q.items.findIndex((x) => x.id === current)
  function change(i) {
    const id = q.items[i].id
    client.setQueryData(['viewed', id], true)
    set(id)
  }
  function scroll(direction) {
    tray.current.scrollBy({
      left: direction * tray.current.clientWidth * 0.8,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <div className="stories">
      <div
        className="tray"
        ref={tray}
        onScroll={(e) => {
          const el = e.currentTarget
          move(el.scrollLeft < 2 ? 0 : el.scrollWidth - el.scrollLeft - el.clientWidth < 2 ? 2 : 1)
        }}
      >
        <button className="story-create" onClick={() => write(true)}>
          <Avatar user={user} />
          <Plus />
          {t('Tạo tin|Add story')}
        </button>
        {!q.error &&
          q.items.map((x, i) => (
            <StoryCard
              key={x.id}
              item={x}
              seen={client.getQueryData(['viewed', x.id])}
              open={() => change(i)}
            />
          ))}
        {(q.error || q.hasNextPage || q.isPending) && <Status q={q} />}
        <Link to="/reels">
          <Play />
          {t('Reels')}
        </Link>
      </div>
      {q.items.length >= 4 && (
        <>
          <Icon disabled={position === 0} label="Tin trước|Previous stories" onClick={() => scroll(-1)}>
            <ChevronLeft />
          </Icon>
          <Icon disabled={position === 2} label="Tin tiếp|Next stories" onClick={() => scroll(1)}>
            <ChevronRight />
          </Icon>
        </>
      )}
      {writing && <Publish close={() => write(false)} />}
      {current !== null && q.items[currentIndex] && !q.error && (
        <Dialog variant="cinema" title="Tin|Story" close={() => set(null)}>
          <Viewer
            key={q.items[currentIndex].id}
            q={q}
            index={currentIndex}
            change={change}
            close={() => set(null)}
          />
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
    [paused, pause] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
    [ready, loaded] = useState(false),
    start = useRef(null)
  useEffect(() => {
    const node = document.querySelector('dialog.cinema .stage, .reels .stage')
    node?.focus({ preventScroll: true })
    if (!reel)
      document.querySelectorAll('video').forEach((v) => {
        if (!node?.contains(v)) v.pause()
      })
  }, [reel])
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
      else if (ready && !x.clipId && !paused && !document.hidden) set((v) => v + 1)
    }, 200)
    return () => clearInterval(timer)
  }, [x, paused, close, reel, ready])
  useEffect(() => {
    if (elapsed >= 35) {
      if (q.items[index + 1]) change(index + 1)
      else close()
    }
  }, [elapsed, q.items, index, change, close])
  return (
    <div
      className="stage"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target.tagName === 'VIDEO' || editing) return
        if (e.key === 'ArrowLeft' || (reel && e.key === 'ArrowUp')) {
          e.preventDefault()
          if (index) change(index - 1)
        }
        if (e.key === 'ArrowRight' || (reel && e.key === 'ArrowDown')) {
          e.preventDefault()
          next()
        }
      }}
      onTouchStart={(e) => (start.current = e.touches[0])}
      onTouchEnd={(e) => {
        const a = start.current,
          b = e.changedTouches[0]
        if (!a || editing) return
        const dx = a.clientX - b.clientX,
          dy = a.clientY - b.clientY,
          d = reel ? dy : dx
        if (Math.abs(d) > Math.max(60, Math.abs(reel ? dx : dy))) {
          if (d > 0) next()
          else if (index) change(index - 1)
        }
      }}
    >
      {!reel && !x.clipId && <progress aria-label={t('Thời gian|Time')} max="35" value={elapsed} />}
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
        <div className="story-media">
          <StoryPhoto
            id={x.assetId}
            ready={() => loaded(true)}
            alt={x.caption || t('Ảnh trong tin|Story photo')}
          />
          {ready && (
            <Icon onClick={() => pause(!paused)} label={paused ? 'Tiếp tục|Resume' : 'Tạm dừng|Pause'}>
              {paused ? <Play /> : <Pause />}
            </Icon>
          )}
        </div>
      )}
      <p>{x.caption || x.content}</p>
      <div className="row wrap">
        <Icon label="Trước|Previous" disabled={!index} onClick={() => change(Math.max(index - 1, 0))}>
          <ChevronLeft />
        </Icon>
        {reel && (
          <>
            <button aria-pressed={x.liked} onClick={() => react.mutate()} disabled={react.isPending}>
              <Heart />
              {t(x.liked ? 'Bỏ thích|Unlike' : 'Thích|Like')} · {x.likeCount}
            </button>
            <Link to={'/posts/' + x.id}>
              <MessageCircle />
              {t('Bình luận|Comments')}
            </Link>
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
    <section className="card pad reels">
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
