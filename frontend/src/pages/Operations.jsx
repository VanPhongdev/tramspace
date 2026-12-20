import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Status, Title, Dialog } from '../components/UI'
import { request, useList, useApp, useAction } from '../lib/state'

const tabs = {
  USER_ADMIN: [['admin/users', 'Tài khoản|Accounts']],
  MODERATOR: [
    ['review/decisions', 'Xem xét lại|Reconsider'],
    ['review/audit', 'Nhật ký|Audit log'],
  ],
  ANALYST: [['admin/metrics', 'Chỉ số|Metrics']],
}
const labels = {
  ACTIVE: 'Hoạt động|Active',
  LOCKED: 'Đã khóa|Locked',
  DISABLED: 'Vô hiệu hóa|Disabled',
  PENDING_EMAIL: 'Chờ xác minh|Pending email',
  RESTORE: 'Khôi phục|Restore',
  RESTRICT: 'Hạn chế|Restrict',
  CLAIM: 'Tiếp nhận|Claim',
  DISMISS: 'Bỏ qua|Dismiss',
  ESCALATE: 'Chuyển cấp|Escalate',
  DUPLICATE: 'Trùng lặp|Duplicate',
}
const metrics = {
  active: 'Tài khoản hoạt động|Active accounts',
  posts: 'Bài công khai|Public posts',
  reports: 'Báo cáo đang mở|Open reports',
}
function resource(path) {
  return { queryKey: ['resource', path], queryFn: () => request(path) }
}
export default function Operations() {
  const { t } = useApp(),
    q = useQuery(resource('me/settings')),
    { id } = useParams()
  const options = (q.data?.roles || []).flatMap((r) => tabs[r] || [])
  const [selected, set] = useState()
  const path = options.find(([key]) => key === selected)?.[0] || options[0]?.[0]
  return (
    <main className="solo review">
      <Title>Quản trị|Administration</Title>
      {q.error || !q.data ? (
        <Status q={q} />
      ) : !path ? (
        <p>{t('Không đủ quyền|Access denied')}</p>
      ) : id ? (
        <Account id={id} />
      ) : (
        <>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {options.map(([url, label]) => (
              <button
                key={url}
                aria-pressed={url === path}
                className={url === path ? 'primary' : 'soft'}
                onClick={() => set(url)}
              >
                {t(label)}
              </button>
            ))}
          </div>
          {path === 'admin/metrics' ? <Metrics /> : <Records key={path} path={path} />}
        </>
      )}
    </main>
  )
}
function Metrics() {
  const { t } = useApp(),
    q = useQuery(resource('admin/metrics'))
  if (q.error || !q.data) return <Status q={q} />
  return (
    <section className="card pad">
      {Object.entries(metrics).map(([key, label]) => (
        <p key={key}>
          {t(label)} · <strong>{q.data[key] ?? '< 5'}</strong>
        </p>
      ))}
      <small>{t('Ẩn số chính xác dưới 5.|Exact counts below five are hidden.')}</small>
    </section>
  )
}
function Account({ id }) {
  const { t } = useApp(),
    path = 'admin/users/' + id,
    q = useQuery(resource(path)),
    x = q.data
  if (q.error || !x) return <Status q={q} />
  return (
    <>
      <section className="card pad">
        <h2>{x.displayName || x.username}</h2>
        <p>{x.id}</p>
        <p>{t(labels[x.status])}</p>
        {x.status !== 'PENDING_EMAIL' && <Decision x={x} path={path + '/status'} />}
      </section>
      <h2>{t('Lịch sử tài khoản|Account history')}</h2>
      <Records path={path + '/history'} />
    </>
  )
}
function Records({ path }) {
  const { t } = useApp(),
    [filter, set] = useState(''),
    q = useList(path + filter)
  return (
    <section className="card pad" style={{ overflowWrap: 'anywhere' }}>
      {path === 'admin/users' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const params = new URLSearchParams(new FormData(e.currentTarget))
            if (!params.get('status')) params.delete('status')
            set('?' + params)
          }}
        >
          <input name="q" aria-label={t('Tên|Name')} maxLength={50} />
          <select name="status" aria-label={t('Trạng thái|Status')}>
            <option value="">{t('Tất cả|All')}</option>
            {Object.keys(labels)
              .slice(0, 4)
              .map((k) => (
                <option key={k} value={k}>
                  {t(labels[k])}
                </option>
              ))}
          </select>
          <button>{t('Tìm|Search')}</button>
        </form>
      )}
      {!q.error &&
        q.items.map((x) => (
          <article key={x.id}>
            <hr />
            {path === 'admin/users' ? (
              <Link to={'/operations/' + x.id}>
                {x.displayName || x.username || x.id} · {t(labels[x.status])}
              </Link>
            ) : (
              <>
                <strong>{t(labels[x.action || x.status])}</strong> ·{' '}
                <time>{new Date(x.createdAt).toLocaleString()}</time>
                <p>
                  {x.report?.targetType} {x.report?.targetId}
                </p>
                <p>
                  {t('Người xử lý|Handled by')} · {x.actorId || x.reviewerId}
                </p>
                <p>{x.reason}</p>
                {path === 'review/decisions' && (
                  <Decision x={x} path={'review/decisions/' + x.id + '/reconsider'} />
                )}
              </>
            )}
          </article>
        ))}
      <Status q={q} />
    </section>
  )
}
function Decision({ x, path }) {
  const { t } = useApp(),
    [open, set] = useState(false),
    restore = !!x.action
  const change = useAction(
    (form) => request(path, restore ? 'POST' : 'PATCH', { ...form, version: x.version }),
    () => set(false),
  )
  const title = restore ? labels.RESTORE : 'Đổi trạng thái|Change status'
  return (
    <>
      <button onClick={() => set(true)}>{t(title)}</button>
      {open && (
        <Dialog title={title} close={() => set(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              change.mutate(Object.fromEntries(new FormData(e.currentTarget)))
            }}
          >
            {!restore && (
              <label>
                {t('Trạng thái mới|New status')}
                <select name="status">
                  {(x.status === 'ACTIVE' ? ['LOCKED', 'DISABLED'] : ['ACTIVE']).map((k) => (
                    <option key={k} value={k}>
                      {t(labels[k])}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t('Lý do|Reason')}
              <textarea required minLength={3} maxLength={500} name="reason" />
            </label>
            <label>
              {t('Mật khẩu hiện tại|Current password')}
              <input type="password" required autoComplete="current-password" name="currentPassword" />
            </label>
            <button className="primary" disabled={change.isPending}>
              {t('Xác nhận|Confirm')}
            </button>
          </form>
        </Dialog>
      )}
    </>
  )
}
