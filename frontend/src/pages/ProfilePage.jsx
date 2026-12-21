import { copy } from '../lib/copy'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { Pencil, Ellipsis } from 'lucide-react'
import { useList, useApp, useAction, request } from '../lib/state'
import { Person, Status, Avatar, Menu, Confirm, Failure } from '../components/UI'
import { Posts } from './HomePage'

function Friends({ id }) {
  const q = useList('users/' + id + '/friends')
  return (
    <section className="card pad">
      {q.items.map((x) => (
        <Person key={x.id} user={x} />
      ))}
      <Status q={q} />
    </section>
  )
}
function Relationship({ profile: p }) {
  const { t, notify } = useApp(),
    navigate = useNavigate(),
    [confirm, ask] = useState(null)
  const client = useQueryClient()
  const { id, friendshipStatus: s } = p
  const perform = useAction(
    async ([url, method]) => {
      if (url.startsWith('pending')) {
        const rows = await request(
          'me/friend-requests?direction=' +
            (s === 'PENDING_SENT' ? 'outgoing' : 'incoming') +
            '&userId=' +
            id,
        )
        if (!rows.length) {
          await client.invalidateQueries()
          throw Error('stale')
        }
        return request('friend-requests/' + rows[0].id + url.slice(7), method)
      }
      return request(url, method, url === 'friend-requests' ? { userId: id } : undefined)
    },
    () => notify(copy.updated),
  )
  const block = useAction(
    () => request('me/blocks/' + id, 'PUT'),
    () => {
      client.removeQueries({ type: 'inactive' })
      navigate('/settings/privacy', { replace: true, state: { blocked: id } })
    },
  )
  const actions = {
    NONE: [[copy.addFriend, 'friend-requests', 'POST']],
    FRIENDS: [[copy.unfriend, 'friends/' + id, 'DELETE']],
    PENDING_SENT: [[copy.cancelRequest, 'pending', 'DELETE']],
    PENDING_RECEIVED: [
      [copy.accept, 'pending/accept', 'PUT'],
      [copy.decline, 'pending/reject', 'PUT'],
    ],
  }
  return (
    <>
      <div className="row wrap">
        {actions[s]?.map(([label, url, method]) => (
          <button
            className="primary"
            key={url}
            disabled={perform.isPending}
            onClick={() => (s === 'FRIENDS' ? ask([url, method]) : perform.mutate([url, method]))}
          >
            {t(label)}
          </button>
        ))}
        <button
          disabled={perform.isPending}
          className="soft"
          onClick={() => perform.mutate(['users/' + id + '/follow', p.isFollowing ? 'DELETE' : 'PUT'])}
        >
          {t(p.isFollowing ? copy.unfollow : copy.follow)}
        </button>
        <Menu label={copy.profileOptions} trigger={<Ellipsis />}>
          {(close) => (
            <>
              {' '}
              <Link onClick={close} to={'/report/USER/' + id}>
                {t('Báo cáo|Report')}
              </Link>
              <button
                onClick={() => {
                  close()
                  ask('block')
                }}
              >
                {t(copy.block)}
              </button>
            </>
          )}
        </Menu>
      </div>
      {confirm && (
        <Confirm
          title={confirm === 'block' ? copy.blockThisAccountUndoIsAvailableOn : copy.unfriendAlt}
          run={() => (confirm === 'block' ? block.mutate() : perform.mutate(confirm))}
          close={() => ask(null)}
        />
      )}
      <Failure error={perform.error || block.error} />
    </>
  )
}
export default function ProfilePage() {
  const { handle } = useParams(),
    { user, t, lang } = useApp(),
    [params, select] = useSearchParams(),
    friends = params.get('tab') === 'friends',
    photos = params.get('tab') === 'photos'
  const q = useQuery({
    queryKey: ['profile', handle],
    queryFn: ({ signal }) => request('profiles/' + encodeURIComponent(handle), 'GET', undefined, { signal }),
  })
  if (q.error || !q.data) return <Status q={q} />
  const p = q.data,
    self = p.id === user.id
  return (
    <>
      <section className="card profile">
        {p.coverUrl ? (
          <img
            crossOrigin={p.coverUrl?.includes('/api/v1/assets/') ? 'use-credentials' : undefined}
            src={p.coverUrl}
            alt=""
            className="cover"
          />
        ) : (
          <div className="cover">
            <div className="station" />
          </div>
        )}
        <div className="pad">
          <div className="row between">
            <Avatar user={p} />
            {self && (
              <Link className="soft" to="/settings/profile">
                <Pencil />
                {t(copy.editProfile)}
              </Link>
            )}
          </div>
          <h1>{p.name}</h1>
          {p.username && <small>@{p.username}</small>}
          <p>{p.bio}</p>
          {p.links
            ?.filter((x) => x.startsWith('https://'))
            .map((x, i) => (
              <a key={i} href={x} rel="noreferrer" target="_blank">
                {x}
              </a>
            ))}
          {self ? (
            <div className="row wrap">
              {[
                ['friendsCount', copy.friends],
                ['followersCount', copy.followers],
                ['followingCount', copy.following],
              ].map(
                ([k, l]) =>
                  p[k] != null && (
                    <small key={k}>
                      {p[k].toLocaleString(lang)} {t(l)}
                    </small>
                  ),
              )}
            </div>
          ) : (
            <Relationship profile={p} />
          )}
          <hr />
          <div className="row">
            <button aria-pressed={!friends && !photos} onClick={() => select({})}>
              {t(copy.posts)}
            </button>
            <button aria-pressed={photos} onClick={() => select({ tab: 'photos' })}>
              {t('Ảnh|Photos')}
            </button>
            <button aria-pressed={friends} onClick={() => select({ tab: 'friends' })}>
              {t(copy.friendsAlt)}
            </button>
          </div>
        </div>
      </section>
      {friends ? (
        <Friends id={p.id} />
      ) : (
        <Posts filter={photos ? 'images' : ''} path={'users/' + p.id + '/posts'} />
      )}
    </>
  )
}
