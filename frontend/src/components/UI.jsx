import { copy } from '../lib/copy'
import { useRef, useState, useLayoutEffect, useId } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { X, ArrowLeft, LoaderCircle, Eye, EyeOff } from 'lucide-react'
import { useApp, message, denied } from '../lib/state'
export function Brand() {
  return (
    <Link aria-label="TramSpace" className="brand" to="/">
      <img src={useApp().dark ? '/dark.svg' : '/light.svg'} alt="" />
      TramSpace
    </Link>
  )
}
export function Icon({ label, children, ...props }) {
  const { t } = useApp()
  return (
    <button type="button" className="icon" aria-label={t(label)} title={t(label)} {...props}>
      {children}
    </button>
  )
}
export function Avatar({ user }) {
  const [failed, set] = useState(null)
  return user.avatarUrl && failed !== user.avatarUrl ? (
    <img
      className="avatar"
      alt=""
      crossOrigin={user.avatarUrl?.includes('/api/v1/assets/') ? 'use-credentials' : undefined}
      src={user.avatarUrl}
      onError={() => set(user.avatarUrl)}
    />
  ) : (
    <span className="avatar" aria-hidden="true">
      {(user.name || user.displayName || '?').split(' ').at(-1)[0]}
    </span>
  )
}
export function Person({ user, children, onClick }) {
  return (
    <Link onClick={onClick} className="person" to={'/profile/' + (user.username || user.id)}>
      <Avatar user={user} />
      <span>
        <b>{user.name || user.displayName}</b>
        <small>{children || (user.username && '@' + user.username)}</small>
      </span>
    </Link>
  )
}
export function Title({ children }) {
  const navigate = useNavigate()
  return (
    <div className="row">
      <Icon label={copy.back} onClick={() => (history.state?.idx ? navigate(-1) : navigate('/'))}>
        <ArrowLeft />
      </Icon>
      <h1>{useApp().t(children)}</h1>
    </div>
  )
}
export function Dialog({ title, close, children, variant = '' }) {
  const ref = useRef(null),
    id = useId(),
    { t } = useApp()
  useLayoutEffect(() => {
    const node = ref.current
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant}
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return
        const box = e.currentTarget
        const stops = [...box.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(
          (node) => node.tabIndex >= 0 && !node.matches(':disabled') && node.getClientRects().length,
        )
        const first = stops[0],
          last = stops.at(-1)
        if (e.shiftKey && e.target === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && e.target === last) {
          e.preventDefault()
          first.focus()
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="row between">
        <h2 id={id}>{t(title)}</h2>
        <Icon label={copy.close} onClick={close}>
          <X />
        </Icon>
      </div>
      {children}
    </dialog>
  )
}
export function Confirm({ title, close, run, dismiss = true }) {
  const { t } = useApp()
  return (
    <Dialog title={title} close={close}>
      <div className="row end">
        <button type="button" onClick={close}>
          {t(copy.cancel)}
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => {
            run()
            if (dismiss) close()
          }}
        >
          {t(copy.confirm)}
        </button>
      </div>
    </Dialog>
  )
}
export function Menu({ label, trigger, children, styleName = '', combo = false, back }) {
  const [open, set] = useState(false),
    anchorId = useId(),
    panel = useRef(null),
    { t } = useApp(),
    id = useId()
  function close() {
    document.getElementById(anchorId)?.focus({ preventScroll: true })
    set(false)
  }
  useLayoutEffect(() => {
    if (!open) return
    const box = panel.current,
      anchor = document.getElementById(anchorId)
    const place = () => {
      const r = anchor.getBoundingClientRect(),
        below = innerHeight - r.bottom - 14,
        above = r.top - 14,
        up = below < box.scrollHeight && above > below
      box.style.maxHeight = Math.max(0, up ? above : below) + 'px'
      box.style.left =
        Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, combo ? r.left : r.right - box.offsetWidth)) +
        'px'
      box.style.top = Math.max(8, up ? r.top - 6 - box.offsetHeight : r.bottom + 6) + 'px'
    }
    const outside = (e) => {
      if (!box.contains(e.target) && !anchor.contains(e.target)) set(false)
    }
    place()
    if (!combo) box.querySelector('button,a')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(place)
    observer.observe(box)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, combo, anchorId])
  const attrs = {
    id: anchorId,
    'aria-expanded': open,
    'aria-label': t(label),
    'aria-controls': open ? id : undefined,
  }
  return (
    <div
      className={'menu ' + styleName}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          e.stopPropagation()
          if (back) back()
          else close()
        }
        if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault()
          if (!open) return set(true)
          let nodes = [...panel.current.querySelectorAll('a,button')]
          nodes[
            (nodes.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + nodes.length) %
              nodes.length
          ]?.focus()
        }
      }}
    >
      {combo ? (
        trigger(
          {
            ...attrs,
            role: 'combobox',
            'aria-autocomplete': 'list',
            onFocus: () => set(true),
            onClick: () => set(true),
          },
          close,
        )
      ) : (
        <button type="button" {...attrs} title={t(label)} onClick={() => set(!open)}>
          {trigger}
        </button>
      )}
      {open && (
        <div
          id={id}
          ref={panel}
          className="panel"
          role={combo ? 'listbox' : undefined}
          aria-label={combo ? t(label) : undefined}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}
export function Field({ label, error, type = 'text', ...props }) {
  const { t } = useApp(),
    [show, set] = useState(false),
    id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      <div className="row">
        <input
          {...props}
          id={id}
          type={show ? 'text' : type}
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
        />
        {type === 'password' && (
          <Icon label={show ? copy.hidePassword : copy.showPassword} onClick={() => set(!show)}>
            {show ? <EyeOff /> : <Eye />}
          </Icon>
        )}
      </div>
      {error && (
        <small className="error" id={id + '-error'}>
          {t(error)}
        </small>
      )}
    </div>
  )
}
export function Failure({ error }) {
  const { t } = useApp()
  return error ? (
    <p role="alert" className="error">
      {t(typeof error === 'string' ? error : message(error))}
    </p>
  ) : null
}
export function Status({ q, empty = copy.nothingHereYet }) {
  const { t } = useApp()
  if (q.error)
    return (
      <div className="pad">
        <Failure error={q.error} />
        {!denied(q.error) && (
          <button onClick={() => (q.isFetchNextPageError ? q.fetchNextPage() : q.refetch())}>
            {t(copy.retry)}
          </button>
        )}
      </div>
    )
  if (q.isPending)
    return (
      <div role="status" className="skeleton">
        {t(copy.loading)}
      </div>
    )
  if (q.isFetching)
    return (
      <small role="status">
        <LoaderCircle />
        {t(copy.updating)}
      </small>
    )
  if (!q.items?.length) return <p className="pad">{t(empty)}</p>
  return q.hasNextPage ? <button onClick={() => q.fetchNextPage()}>{t(copy.loadMore)}</button> : null
}
