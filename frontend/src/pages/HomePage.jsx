import { Stories } from '../components/Visual'
import { useState } from 'react'
import { copy } from '../lib/copy'
import { Link, useLocation, useParams, useSearchParams, useOutletContext } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Compass, ImagePlus, SlidersHorizontal, Check } from 'lucide-react'
import { request, useAction, useApp, useList } from '../lib/state'
import { Avatar, Confirm, Menu, Title, Status } from '../components/UI'
import FeedPost from '../components/home/FeedPost'
export function Posts({ path, filter }) {
  const q = useList(path),
    { t } = useApp()
  const [confirm, ask] = useState(false),
    clear = useAction(() => request('me/unavailable-bookmarks', 'DELETE'))
  const items = q.items.filter((p) => !filter || (filter === 'images') === !!p.images.length)
  return (
    <>
      {path === 'me/saved' && !!q.data?.pages[0]?.meta.unavailable && (
        <button className="soft" disabled={clear.isPending} onClick={() => ask(true)}>
          {t('Bỏ lưu các bài không còn truy cập được|Remove inaccessible bookmarks')}
        </button>
      )}
      {confirm && (
        <Confirm
          title="Bỏ lưu tất cả bài không còn truy cập được?|Remove all inaccessible bookmarks?"
          close={() => ask(false)}
          run={() => clear.mutate()}
        />
      )}
      {items.map((post) => (
        <FeedPost post={post} key={post.id} />
      ))}
      {q.items.length > 0 && !items.length && <p>{t(copy.noMatchesInLoadedPosts)}</p>}
      {path === 'feed' && !q.error && !q.isFetching && !q.isPending && !q.items.length ? (
        <section className="card first-feed">
          <Compass />
          <h2>{t('Bảng tin của bạn đang trống|Your feed is empty')}</h2>
          <p>
            {t(
              'Chia sẻ khoảnh khắc đầu tiên hoặc tìm những người bạn muốn theo dõi.|Share your first moment or find people to follow.',
            )}
          </p>
          <Link className="soft" to="/discover/suggestions">
            {t('Gợi ý kết bạn|Find people')}
          </Link>
        </section>
      ) : (
        <Status q={q} />
      )}
    </>
  )
}
function Detail({ id }) {
  const q = useQuery({
    queryKey: ['post', id],
    queryFn: ({ signal }) => request('posts/' + id, 'GET', undefined, { signal }),
  })
  return (
    <>
      <Title>{copy.post}</Title>
      {q.error || !q.data ? <Status q={q} /> : <FeedPost post={q.data} detail key={id} />}
    </>
  )
}
export default function HomePage() {
  const { id } = useParams(),
    { user, t } = useApp(),
    { compose, hasDraft } = useOutletContext(),
    { pathname } = useLocation(),
    [params, select] = useSearchParams()
  if (id) return <Detail id={id} />
  const saved = pathname === '/saved',
    filter = params.get('format') || '',
    labels = { '': copy.allFormats, images: copy.photos, text: copy.text }
  return (
    <>
      {!saved && <Stories />}
      {!saved && (
        <div className="card pad row quick">
          <Avatar user={user} />
          <button onClick={compose}>
            {t(hasDraft ? copy.resumeDraft : copy.whatSOnYourMind)}
            <ImagePlus />
          </button>
        </div>
      )}
      <div className="row between strip">
        <h1>{t(saved ? copy.saved : copy.home)}</h1>
        {!saved && <Link to="/shares">{t('Bài chia sẻ|Shares')}</Link>}
        <Menu
          label={copy.filterLoadedPosts}
          trigger={
            <>
              <SlidersHorizontal />
              {t(labels[filter] || labels[''])}
            </>
          }
        >
          {(close) =>
            Object.entries(labels).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  close()
                  select(key ? { format: key } : {})
                }}
              >
                {t(label)}
                {key === filter && <Check />}
              </button>
            ))
          }
        </Menu>
      </div>
      <Posts key={pathname} path={saved ? 'me/saved' : 'feed'} filter={filter} />
    </>
  )
}
