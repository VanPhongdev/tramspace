import { Users, Newspaper, Flag } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Status, Title, Dialog } from '../components/UI'
import { request, useList, useApp, useAction } from '../lib/state'

const tabs = {
  GRANT_ADMIN: [['admin/grants', 'Phân quyền|Permissions']],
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
          {path === 'admin/grants' ? (
            <Grants />
          ) : path === 'admin/metrics' ? (
            <Metrics />
          ) : (
            <Records key={path} path={path} />
          )}
        </>
      )}
    </main>
  )
}
function Metrics() {
  const { t, lang } = useApp()
  const [range, select] = useState({ days: 0, query: '' })
  const q = useQuery(resource('admin/metrics' + range.query))
  const figures = { active: Users, posts: Newspaper, reports: Flag }
  function choose(days, now) {
    select({
      days,
      query: days
        ? '?' +
          new URLSearchParams({
            from: new Date(now - days * 86400000).toISOString(),
            to: new Date(now).toISOString(),
          })
        : '',
    })
  }
  return (
    <section className="card pad">
      <h2>{t('Tổng quan hoạt động|Activity overview')}</h2>
      <div className="row wrap" role="group" aria-label={t('Thời điểm tạo|Creation period')}>
        {[
          [0, 'Tất cả|All time'],
          [7, '7 ngày qua|Last 7 days'],
          [30, '30 ngày qua|Last 30 days'],
        ].map(([days, label]) => (
          <button
            key={days}
            aria-pressed={range.days === days}
            className={range.days === days ? 'primary' : 'soft'}
            onClick={() => choose(days, Date.now())}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {!q.data || q.error ? (
        <Status q={q} />
      ) : (
        <dl className="metric-grid">
          {Object.entries(metrics).map(([key, label]) => {
            const Glyph = figures[key]
            return (
              <div key={key}>
                <dt>
                  <Glyph aria-hidden="true" size={20} />
                  {t(label)}
                </dt>
                <dd>
                  <strong>{q.data[key]?.toLocaleString(lang) || '< 5'}</strong>
                </dd>
              </div>
            )
          })}
        </dl>
      )}
      <small>
        {t(
          'Lọc theo ngày tạo, tính theo trạng thái hiện tại. Ẩn số chính xác dưới 5.|Filtered by creation date and current status. Exact counts below five are hidden.',
        )}
      </small>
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

function Grants() {
  const { t, user } = useApp(),
    path = 'admin/grants',
    q = useList(path),
    [item, choose] = useState(null)
  const names = { PROPOSE: 'Đề xuất|Propose', APPROVE: 'Phê duyệt|Approve', REVOKE: 'Thu hồi|Revoke' }
  const save = useAction(
    (values) =>
      item.action === 'PROPOSE'
        ? request(path, 'POST', { ...values, expiresAt: new Date(values.expiresAt).toISOString() })
        : request(path + '/' + item.requestId + '/actions', 'POST', { ...values, action: item.action }),
    () => choose(null),
  )
  return (
    <section>
      <button className="primary" onClick={() => choose({ action: 'PROPOSE' })}>
        {t('Đề xuất cấp quyền|Propose access')}
      </button>
      {!q.error &&
        q.items.map((x) => (
          <article key={x.id} className="pad" style={{ overflowWrap: 'anywhere' }}>
            <strong>
              {t(names[x.action])} · {x.role}
            </strong>
            <p>
              {t('Tài khoản|Account')} {x.targetId}
            </p>
            <small>
              {t('Người thực hiện|By')} {x.actorId} · {new Date(x.createdAt).toLocaleString()}
            </small>
            <p>{x.reason}</p>
            {x.expiresAt && (
              <p>
                {t('Hết hạn|Expires')} {new Date(x.expiresAt).toLocaleString()}
              </p>
            )}
            {x.targetId !== user.id &&
              x.action !== 'REVOKE' &&
              !q.items.some(
                (y) => x.requestId === y.requestId && y.action !== x.action && y.action !== 'PROPOSE',
              ) &&
              (x.action === 'APPROVE' || x.actorId !== user.id) && (
                <button
                  onClick={() => choose({ ...x, action: x.action === 'APPROVE' ? 'REVOKE' : 'APPROVE' })}
                >
                  {t(names[x.action === 'APPROVE' ? 'REVOKE' : 'APPROVE'])}
                </button>
              )}
          </article>
        ))}
      <Status q={q} />
      {item && (
        <Dialog title={names[item.action]} close={() => choose(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate(Object.fromEntries(new FormData(e.currentTarget)))
            }}
          >
            {item.action === 'PROPOSE' ? (
              <>
                <label>
                  {t('ID tài khoản|Account ID')}
                  <input name="targetId" required />
                </label>
                <label>
                  {t('Quyền|Permission')}
                  <select name="role">
                    {['ANALYST', 'MODERATOR', 'USER_ADMIN', 'REVIEWER'].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('Hết hạn|Expires')}
                  <input type="datetime-local" name="expiresAt" required />
                </label>
              </>
            ) : (
              <p>
                {item.role} · {item.targetId}
              </p>
            )}
            <label>
              {t('Lý do|Reason')}
              <textarea required name="reason" minLength={3} maxLength={500} />
            </label>
            <label>
              {t('Mật khẩu hiện tại|Current password')}
              <input name="currentPassword" type="password" autoComplete="current-password" required />
            </label>
            <button className="primary" disabled={save.isPending}>
              {t(names[item.action])}
            </button>
          </form>
        </Dialog>
      )}
    </section>
  )
}
