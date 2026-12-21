import { Info } from './pages/Info'
import { Reels } from './components/Visual'
import { Review, ReportForm, Lists, Results, Connections, ShareDetail, Alerts } from './pages/Social'
import { copy } from './lib/copy'
import { useState, useEffect, useLayoutEffect, useRef, lazy, Suspense } from 'react'
import { createBrowserRouter, RouterProvider, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Context, useApp, usePreference } from './lib/state'
import api from './lib/api'
import MainLayout from './components/layout/MainLayout'
import HomePage from './pages/HomePage'
import { Failure } from './components/UI'
const Auth = lazy(() => import('./pages/LoginPage')),
  Profile = lazy(() => import('./pages/ProfilePage')),
  Settings = lazy(() => import('./pages/Settings'))
const Stream = lazy(() => import('./lib/Stream').then((module) => ({ default: module.Stream })))
const Messages = lazy(() => import('./pages/Messages'))
import './pages/messages.css'

const Network = lazy(() => import('./pages/Network'))
const Operations = lazy(() => import('./pages/Operations'))
function Workspace() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: 'always', networkMode: 'always' },
          mutations: { networkMode: 'always', retry: false },
        },
      }),
  )
  const location = useLocation()
  useEffect(() => {
    const refresh = (e) => {
      if (e.key !== 'tram-content') return
      client.removeQueries({ type: 'inactive', predicate: (q) => q.queryKey[0] !== 'draft' })
      client.invalidateQueries()
    }
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      client.clear()
    }
  }, [client])
  useLayoutEffect(() => {
    const key = location.key
    const target = scrollPositions.get(key) || 0
    const remember = () => scrollPositions.set(key, window.scrollY)
    const id = requestAnimationFrame(() => {
      window.scrollTo(0, target)
      window.addEventListener('scroll', remember, { passive: true })
    })
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('scroll', remember)
    }
  }, [location.key])
  return (
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <Stream />
      </Suspense>
      <Suspense fallback={<div className="skeleton" role="status" />}>
        <Routes>
          <Route path="/operations/:id?" element={<Operations />} />
          <Route path="/review/:id?" element={<Review />} />
          <Route element={<MainLayout />}>
            <Route path="/reels" element={<Reels />} />
            <Route path="/messages/:id?" element={<Messages />} />
            <Route path="/discover/:section?/:id?" element={<Network />} />
            <Route path="/connections" element={<Connections />} />
            <Route path="/notifications" element={<Alerts />} />
            <Route path="/search" element={<Results />} />
            <Route path="/report/:targetType/:id" element={<ReportForm />} />
            {['blocks', 'reports', 'shares'].map((type) => (
              <Route key={type} path={'/' + type} element={<Lists key={type} type={type} />} />
            ))}
            <Route path="/shares/:id" element={<ShareDetail />} />
            {['/', '/saved', '/posts/:id'].map((path) => (
              <Route key={path} path={path} element={<HomePage />} />
            ))}
            <Route path="/profile/:handle" element={<Profile />} />
            <Route path="/terms" element={<Info terms />} />
            <Route path="/about" element={<Info />} />
            <Route path="/settings/*" element={<Settings />} />
            <Route path="*" element={<Navigate replace to="/" />} />
          </Route>
        </Routes>
      </Suspense>
    </QueryClientProvider>
  )
}
const scrollPositions = new Map()
function Router() {
  const panels = useRef(null)
  const [guest] = useState(() => new QueryClient())
  const { user, t } = useApp()
  return (
    <Suspense fallback={<p role="status">{t(copy.loading)}</p>}>
      {user ? (
        <Workspace key={user.id} />
      ) : (
        <QueryClientProvider client={guest}>
          <Routes>
            <Route
              path="/about"
              element={
                <main className="solo">
                  <Info />
                </main>
              }
            />
            {['login', 'register', 'verify', 'forgot', 'reset'].map((mode) => (
              <Route key={mode} path={'/' + mode} element={<Auth key={mode} mode={mode} panels={panels} />} />
            ))}
            <Route path="*" element={<Navigate replace to="/login" />} />
          </Routes>
        </QueryClientProvider>
      )}
    </Suspense>
  )
}
const router = createBrowserRouter([{ path: '*', element: <Router /> }])
export default function App() {
  const [theme, setTheme] = usePreference('tram-theme', 'system'),
    [lang, setLang] = usePreference('tram-lang', 'vi')
  const [os, setOs] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches),
    dark = theme === 'dark' || (theme === 'system' && os)
  const [user, setUser] = useState(),
    [error, setError] = useState(),
    [toast, notify] = useState(''),
    [attempt, retry] = useState(0)
  const t = (s) => (lang === 'en' ? s.split('|')[1] || s.split('|')[0] : s.split('|')[0])
  useLayoutEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('link[rel=icon]').href = dark ? '/dark.svg' : '/light.svg'
  }, [lang, dark])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)'),
      update = () => setOs(media.matches)
    media.addEventListener('change', update)
    history.scrollRestoration = 'manual'
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => notify(''), 3600)
      return () => clearTimeout(id)
    }
  }, [toast])
  useEffect(() => {
    let active = true
    const end = () => {
      api.clear()
      scrollPositions.clear()
      setUser(null)
      notify(copy.sessionEndedSignInAgain)
    }
    const sync = (e) => {
      if (e.key === 'tramspace_logout' || e.key === 'tram-account') end()
    }
    window.addEventListener('storage', sync)
    window.addEventListener('session-ended', end)
    api
      .refresh()
      .then((r) => {
        if (active) setUser(r.data.self)
      })
      .catch((e) => {
        if (!active) return
        if (e.message === 'Logged out' || [401, 403].includes(e.response?.status)) setUser(null)
        else setError(e)
      })
    return () => {
      active = false
      window.removeEventListener('storage', sync)
      window.removeEventListener('session-ended', end)
    }
  }, [attempt])
  function forget() {
    api.clear()
    localStorage.setItem('tramspace_logout', '1')
    setUser(null)
    scrollPositions.clear()
  }
  async function logout() {
    try {
      await api.logout()
    } catch {
      notify(copy.signedOutLocallyRevocationUnconfirmed)
    } finally {
      forget()
    }
  }
  return (
    <Context.Provider
      value={{ theme, setTheme, lang, setLang, t, dark, user, setUser, notify, logout, forget }}
    >
      <>
        {error ? (
          <main className="solo">
            <Failure error={error} />
            <button
              onClick={() => {
                setError(null)
                retry(attempt + 1)
              }}
            >
              {t(copy.retry)}
            </button>
          </main>
        ) : user === undefined ? (
          <p role="status">{t(copy.loading)}</p>
        ) : (
          <RouterProvider router={router} />
        )}
        <div role="status" className="toast">
          {toast && t(toast)}
        </div>
      </>
    </Context.Provider>
  )
}
