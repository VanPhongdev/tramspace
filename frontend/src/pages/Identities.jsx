import { GoogleIcon, GitHubIcon } from './ProviderIcons'
import { useState, useEffect } from 'react'
import { Dialog } from '../components/UI'
import { useApp, useAction, request } from '../lib/state'
import api from '../lib/api'
export default function Identities({ linked }) {
  const [options, set] = useState([]),
    [provider, choose] = useState(null),
    { t } = useApp()
  useEffect(() => {
    request('auth/csrf')
      .then((x) => set(x.providers || []))
      .catch(() => {})
  }, [])
  const remove = linked?.includes(provider)
  const change = useAction(
    async ({ name, currentPassword }) => {
      if (linked?.includes(name)) return request('me/identities/' + name, 'DELETE', { currentPassword })
      const response = await api.oauth(name, { intent: linked ? 'link' : 'login', currentPassword })
      if (!linked) localStorage.removeItem('tramspace_logout')
      window.location.assign(response.data.data.url)
    },
    () => choose(null),
  )
  const names = linked
    ? [...new Set([...options, ...linked])]
    : [...options.filter((n) => n !== 'github'), 'github']
  return (
    <>
      {!linked && new URLSearchParams(location.search).has('oauth') && (
        <p role="alert">
          {t(
            'Không thể đăng nhập. Hãy đăng nhập bằng mật khẩu rồi liên kết trong Cài đặt.|Sign in with your password first and link your account in Settings.',
          )}
        </p>
      )}
      {names.map((name) => (
        <button
          key={name}
          title={!linked && !options.includes(name) ? t('Sắp ra mắt|Coming soon') : undefined}
          disabled={change.isPending || (!linked && !options.includes(name))}
          type="button"
          onClick={() => (linked ? choose(name) : change.mutate({ name }))}
        >
          {linked ? (
            <>
              {t(linked.includes(name) ? 'Hủy liên kết|Unlink' : 'Liên kết|Link')}{' '}
              {name === 'google' ? 'Google' : 'GitHub'}
            </>
          ) : name === 'google' ? (
            <>
              <GoogleIcon />
              Google
            </>
          ) : (
            <>
              <GitHubIcon />
              GitHub
            </>
          )}
        </button>
      ))}
      {provider && (
        <Dialog
          title={remove ? 'Hủy liên kết|Unlink' : 'Liên kết tài khoản|Link account'}
          close={() => choose(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              change.mutate({ name: provider, currentPassword: e.currentTarget.elements.secret.value })
            }}
          >
            <label>
              {t('Mật khẩu hiện tại|Current password')}
              <input required name="secret" type="password" autoComplete="current-password" />
            </label>
            <button disabled={change.isPending}>{t('Xác nhận|Confirm')}</button>
          </form>
        </Dialog>
      )}
    </>
  )
}
