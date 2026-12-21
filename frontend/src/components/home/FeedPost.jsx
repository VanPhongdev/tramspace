import { Player } from '../Visual'
import { copy } from '../../lib/copy'
import { useRef, useState, useEffect } from 'react'
import { useQueryClient, useMutation } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import {
  Heart,
  Share2,
  ThumbsUp,
  HandHeart,
  Bookmark,
  MessageCircle,
  Ellipsis,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Globe,
  Users,
  Lock,
  Send,
} from 'lucide-react'
import { Person, Icon, Dialog, Menu, Confirm, Status, Failure } from '../UI'
import { request, useAction, useApp, patchEntity, useList, denied, useGuard } from '../../lib/state'
import CreatePost, { Audience } from './CreatePost'
const reactions = {
  LIKE: [copy.like, ThumbsUp],
  LOVE: [copy.love, Heart],
  SUPPORT: [copy.support, HandHeart],
}
function Reaction({ item, comment = false }) {
  const { t, notify } = useApp(),
    client = useQueryClient(),
    path = (comment ? 'comments/' : 'posts/') + item.id + '/reaction'
  const mutationKey = ['reaction', path]
  const mutation = useMutation({
    mutationKey,
    mutationFn: (kind) => request(path, kind ? 'PUT' : 'DELETE', kind ? { type: kind } : undefined),
    onMutate: async (kind) => {
      await client.cancelQueries({ queryKey: ['list'] })
      await client.cancelQueries({ queryKey: ['post', item.id] })
      const before = { reaction: item.reaction, liked: item.liked, likeCount: item.likeCount }
      patchEntity(client, item.id, {
        reaction: kind,
        liked: !!kind,
        likeCount: item.likeCount + Number(!!kind) - Number(item.liked),
      })
      return before
    },
    onSuccess: (r) => patchEntity(client, item.id, { reaction: r.mine, liked: r.liked, likeCount: r.total }),
    onError: (e, _, before) => {
      patchEntity(client, item.id, before)
      notify(copy.reactionNotSavedPleaseRetry)
      if (denied(e)) client.resetQueries()
    },
    onSettled: () => client.invalidateQueries(),
  })
  function choose(kind) {
    // Two controls (or two mounted projections) can fire before React paints disabled.
    if (!client.isMutating({ mutationKey, exact: true })) mutation.mutate(kind)
  }
  const [label, Symbol] = reactions[item.reaction || 'LIKE']
  return (
    <Menu
      styleName="row compact reaction"
      leading={
        <button
          disabled={mutation.isPending}
          aria-pressed={item.liked}
          onClick={() => choose(item.liked ? null : 'LIKE')}
        >
          <Symbol />
          {t(label)}
          {comment && ' ' + item.likeCount}
        </button>
      }
      label={copy.chooseReaction}
      trigger={<ChevronDown />}
    >
      {(close) =>
        Object.entries(reactions).map(([key, [name, I]]) => (
          <button
            disabled={mutation.isPending}
            aria-pressed={key === item.reaction}
            key={key}
            onClick={() => {
              close()
              choose(key)
            }}
          >
            <I />
            {t(name)}
          </button>
        ))
      }
    </Menu>
  )
}
function People({ id, comment }) {
  const q = useList((comment ? 'comments/' : 'posts/') + id + '/reactions'),
    { t } = useApp()
  return (
    <>
      {q.items.map((x) => (
        <Person user={x} key={x.userId || x.id}>
          {t(reactions[x.kind][0])}
        </Person>
      ))}
      <Status q={q} />
    </>
  )
}
function Thumbnail({ src, alt }) {
  const [broken, mark] = useState(false)
  const { t } = useApp()
  return broken ? (
    <span>{t(copy.imageUnavailable)}</span>
  ) : (
    <img
      loading="lazy"
      crossOrigin={src?.includes('/api/v1/assets/') ? 'use-credentials' : undefined}
      src={src}
      alt={alt}
      onError={() => mark(true)}
    />
  )
}
function Media({ post }) {
  const { t } = useApp(),
    [index, show] = useState(null),
    [failed, fail] = useState(false),
    [loaded, ready] = useState(null),
    touch = useRef(null),
    photos = post.images
  useEffect(() => {
    if (index === null) return
    document.querySelectorAll('video').forEach((video) => video.pause())
    const move = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        fail(false)
        show((i) => (i + photos.length + (e.key === 'ArrowLeft' ? -1 : 1)) % photos.length)
      }
    }
    window.addEventListener('keydown', move)
    return () => window.removeEventListener('keydown', move)
  }, [index, photos.length])
  if (!photos.length) return null
  function step(by) {
    fail(false)
    show((index + photos.length + by) % photos.length)
  }
  return (
    <>
      <div className="media-grid">
        {photos.slice(0, 3).map((src, i) => (
          <button key={src} onClick={() => show(i)}>
            {i === 2 && photos.length > 3 && <strong>+{photos.length - 3}</strong>}
            <Thumbnail src={src} alt={t(copy.postImage) + ' ' + (i + 1)} />
          </button>
        ))}
      </div>
      {index !== null && (
        <Dialog
          variant="viewer"
          title={t(copy.photo) + ' ' + (index + 1) + ' / ' + photos.length}
          close={() => {
            ready(null)
            show(null)
            fail(false)
          }}
        >
          <div
            className="frame"
            onTouchStart={(e) => (touch.current = e.touches[0])}
            onTouchEnd={(e) => {
              const a = touch.current,
                b = e.changedTouches[0]
              if (a && Math.abs(a.clientX - b.clientX) > Math.max(55, Math.abs(a.clientY - b.clientY)))
                step(a.clientX > b.clientX ? 1 : -1)
            }}
          >
            {!failed && loaded !== photos[index] && (
              <span className="media-loading" role="status">
                {t(copy.loading)}
              </span>
            )}
            {failed ? (
              <button onClick={() => fail(false)}>{t(copy.imageUnavailableRetry)}</button>
            ) : (
              <img
                crossOrigin={photos[index]?.includes('/api/v1/assets/') ? 'use-credentials' : undefined}
                onLoad={() => ready(photos[index])}
                key={photos[index]}
                src={photos[index]}
                alt={t(copy.postImage) + ' ' + (index + 1)}
                onError={() => fail(true)}
              />
            )}
            {photos.length > 1 && (
              <>
                <Icon autoFocus label={copy.previous} onClick={() => step(-1)}>
                  <ChevronLeft />
                </Icon>
                <Icon label={copy.next} onClick={() => step(1)}>
                  <ChevronRight />
                </Icon>
              </>
            )}
          </div>
          <Person user={post.author} />
          <p>{post.content}</p>
        </Dialog>
      )}
    </>
  )
}
function Thread({ postId, parent }) {
  const { t } = useApp(),
    client = useQueryClient(),
    path = parent ? 'comments/' + parent + '/replies' : 'posts/' + postId + '/comments'
  const q = useList(path),
    key = ['draft', path],
    [text, set] = useState(() => client.getQueryData(key) || ''),
    attempt = useRef()
  useGuard(!!text)
  const add = useAction(
    () => {
      attempt.current ??= crypto.randomUUID()
      return request(path, 'POST', { text }, { headers: { 'Idempotency-Key': attempt.current } })
    },
    () => {
      set('')
      client.removeQueries({ queryKey: key })
      attempt.current = null
    },
  )
  if (denied(q.error)) return <Status q={q} />
  return (
    <div className="thread">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim() && !add.isPending) add.mutate()
        }}
      >
        <input
          placeholder={t(parent ? copy.reply : copy.writeAComment)}
          aria-label={t(parent ? copy.replyAlt : copy.comment)}
          value={text}
          maxLength={2000}
          readOnly={add.isPending}
          onChange={(e) => {
            attempt.current = null
            set(e.target.value)
            client.setQueryData(key, e.target.value)
          }}
        />
        <button
          type="submit"
          className="icon"
          aria-label={t(copy.send)}
          disabled={!text.trim() || add.isPending}
        >
          <Send />
        </button>
      </form>
      <Failure error={add.error} />
      {q.items.map((item) => (
        <Comment key={item.id} item={item} postId={postId} nested={!!parent} />
      ))}
      <Status q={q} empty={copy.noRepliesYet} />
    </div>
  )
}
function Comment({ item, postId, nested }) {
  const { t, user } = useApp(),
    [replies, expand] = useState(false),
    [confirm, ask] = useState(false)
  const [editing, edit] = useState(false),
    [actors, show] = useState(false)
  const update = useAction(
    (text) => request('comments/' + item.id, 'PATCH', { text, version: item.version }),
    () => edit(false),
  )
  const remove = useAction(() => request('comments/' + item.id, 'DELETE'))
  return (
    <section className="comment">
      {item.isDeleted ? (
        <small>{t(copy.commentDeleted)}</small>
      ) : (
        <>
          <div className="row between">
            <Person user={item.author} />
            {item.author.id !== user.id && (
              <Link to={'/report/COMMENT/' + item.id}>{t('Báo cáo|Report')}</Link>
            )}
            {item.author.id === user.id && (
              <Menu label={copy.commentOptions} trigger={<Ellipsis />}>
                {(close) => (
                  <>
                    <button
                      onClick={() => {
                        close()
                        edit(true)
                      }}
                    >
                      {t('Sửa bình luận|Edit comment')}
                    </button>
                    <button
                      onClick={() => {
                        close()
                        ask(true)
                      }}
                    >
                      {t(copy.delete)}
                    </button>
                  </>
                )}
              </Menu>
            )}
          </div>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                update.mutate(e.currentTarget.elements.content.value)
              }}
            >
              <textarea
                aria-label={t(copy.comment)}
                name="content"
                defaultValue={item.content}
                required
                maxLength={2000}
              />
              <Failure error={update.error} />
              <button disabled={update.isPending} className="primary">
                {t(copy.saveChanges)}
              </button>
              <button type="button" onClick={() => edit(false)}>
                {t(copy.cancel)}
              </button>
            </form>
          ) : (
            <p>{item.content}</p>
          )}
          <div className="row wrap">
            <Reaction item={item} comment />
            {!!item.likeCount && <button onClick={() => show(true)}>{t(copy.reactions)}</button>}
          </div>
          {actors && (
            <Dialog close={() => show(false)} title={copy.reactionsAlt}>
              <People id={item.id} comment />
            </Dialog>
          )}
        </>
      )}
      {!nested && (!item.isDeleted || item.replyCount > 0) && (
        <button aria-expanded={replies} onClick={() => expand(!replies)}>
          {t(replies ? copy.collapse : copy.replyAlt)} ({item.replyCount})
        </button>
      )}
      {replies && <Thread postId={postId} parent={item.id} />}
      {confirm && <Confirm title={copy.deleteComment} run={() => remove.mutate()} close={() => ask(false)} />}
    </section>
  )
}
export default function FeedPost({ post, detail = false }) {
  const { t, lang, notify } = useApp(),
    navigate = useNavigate(),
    client = useQueryClient()
  const [expanded, read] = useState(detail),
    [view, set] = useState(''),
    [open, expand] = useState(detail),
    close = () => set('')
  const save = useAction(
    () => request('me/saved/' + post.id, post.saved ? 'DELETE' : 'PUT'),
    () => {
      patchEntity(client, post.id, { saved: !post.saved })
      if (post.saved)
        client.setQueryData(
          ['list', 'me/saved'],
          (old) =>
            old && {
              ...old,
              pages: old.pages.map((p) => ({ ...p, data: p.data.filter((x) => x.id !== post.id) })),
            },
        )
      notify(post.saved ? copy.removedFromSaved : copy.saved)
    },
  )
  const remove = useAction(
    () => request('posts/' + post.id, 'DELETE'),
    () => {
      patchEntity(client, post.id, {}, true)
      client.removeQueries({ queryKey: ['post', post.id] })
      if (detail) navigate('/', { replace: true })
    },
  )
  const [Visibility, label] = {
    PUBLIC: [Globe, copy.public],
    FRIENDS: [Users, copy.friendsAlt],
    PRIVATE: [Lock, copy.onlyMe],
  }[post.visibility]
  return (
    <article className="card" data-post={post.id}>
      <div className="pad">
        <div className="row between">
          <Person user={post.author}>
            <time dateTime={post.createdAt}>
              {new Date(post.createdAt).toLocaleString(lang, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>{' '}
            · <Visibility /> {t(label)}
          </Person>
          <Icon
            disabled={save.isPending}
            aria-pressed={post.saved}
            label={post.saved ? copy.unsave : copy.save}
            onClick={() => save.mutate()}
          >
            <Bookmark />
          </Icon>
          <Menu label={copy.postOptions} trigger={<Ellipsis />}>
            {(hide) => (
              <>
                <Link onClick={hide} to={'/posts/' + post.id}>
                  {t(copy.viewPost)}
                </Link>
                {!post.viewerState.canEdit && (
                  <Link onClick={hide} to={'/report/POST/' + post.id}>
                    {t('Báo cáo|Report')}
                  </Link>
                )}
                {post.viewerState.canEdit && (
                  <button
                    onClick={() => {
                      hide()
                      set('edit')
                    }}
                  >
                    {t(copy.editPost)}
                  </button>
                )}
                {post.viewerState.canDelete && (
                  <button
                    onClick={() => {
                      hide()
                      set('delete')
                    }}
                  >
                    {t(copy.deletePost)}
                  </button>
                )}
              </>
            )}
          </Menu>
        </div>
        {post.content && (
          <p>
            {expanded ? post.content : post.content.slice(0, 350)}
            {!expanded && post.content.length > 350 && (
              <button className="read-more" onClick={() => read(true)}>
                {t('… Xem thêm|… See more')}
              </button>
            )}
          </p>
        )}
      </div>
      {post.clipId ? <Player id={post.clipId} /> : <Media post={post} />}
      <div className="pad foot">
        <div className="row between">
          <button onClick={() => set('people')}>
            <Heart />
            {post.likeCount.toLocaleString(lang)} {t(copy.reactions)}
          </button>
          <Link to={'/posts/' + post.id}>
            {post.commentCount.toLocaleString(lang)} {t(copy.comments)}
          </Link>
        </div>
        <div className="row actions">
          <Reaction item={post} />

          <button aria-expanded={open} onClick={() => expand(!open)}>
            <MessageCircle />
            {t(open ? copy.collapse : copy.comment)}
          </button>
          <button onClick={() => set('share')}>
            <Share2 />
            {t('Chia sẻ|Share')}
          </button>
        </div>
        {open && <Thread postId={post.id} />}
      </div>
      {view === 'people' && (
        <Dialog title={copy.reactionsAlt} close={close}>
          <People id={post.id} />
        </Dialog>
      )}
      {view === 'share' && <Share post={post} close={close} />}
      {view === 'edit' && <CreatePost post={post} close={close} />}
      {view === 'delete' && <Confirm title={copy.deleteThisPost} close={close} run={() => remove.mutate()} />}
      <Failure error={remove.error || save.error} />
    </article>
  )
}

function Share({ post, close }) {
  const { t, user, notify } = useApp(),
    navigate = useNavigate(),
    [audience, set] = useState(user.defaultAudience || 'FRIENDS'),
    key = useRef()
  const send = useAction(
    (note) => {
      const body = { audience, note }
      if (key.current?.body !== JSON.stringify(body))
        key.current = { body: JSON.stringify(body), id: crypto.randomUUID() }
      return request('posts/' + post.id + '/shares', 'POST', body, {
        headers: { 'Idempotency-Key': key.current.id },
      })
    },
    (x) => {
      close()
      navigate('/shares/' + x.id)
    },
  )
  return (
    <Dialog title="Chia sẻ|Share" close={close}>
      <Person user={post.author} />
      <p>
        {t(
          'Chỉ người có quyền xem bài gốc mới mở được chia sẻ này.|Only people who can view the original post can open this share.',
        )}
      </p>
      <Audience value={audience} change={set} />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send.mutate(e.currentTarget.elements.note.value)
        }}
      >
        <textarea maxLength={500} name="note" aria-label={t('Ghi chú|Note')} />
        <Failure error={send.error} />
        <div className="row wrap">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + '/posts/' + post.id)
                notify('Đã sao chép|Copied')
              } catch {
                notify('Không thể sao chép|Cannot copy')
              }
            }}
          >
            {t('Sao chép liên kết|Copy link')}
          </button>
          <button className="primary" disabled={send.isPending}>
            {t('Chia sẻ ngay|Share now')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
