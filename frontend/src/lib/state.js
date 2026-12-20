import { copy } from './copy'
import { createContext, useContext, useEffect, useState } from 'react'
import { useQueryClient, useInfiniteQuery, useMutation } from '@tanstack/react-query'
import api from './api'
export const Context = createContext(null)
export const useApp = () => useContext(Context)
export const request = (url, method = 'GET', data, opts = {}) =>
  api.raw({ url: '/api/v1/' + url, method, data, ...opts }).then((r) => r.data.data)
export const denied = (e) => [403, 404].includes(e?.response?.status)
export function message(e) {
  if (e?.invalidPhoto) return copy.unreadableImageOrDimensionsExceed40964096
  return (
    {
      400: copy.checkTheHighlightedFields,
      401: copy.invalidCredentialsOrInactiveAccount,
      403: copy.accessDenied,
      404: copy.contentUnavailable,
      409: copy.changedDataOrNameAlreadyTakenReview,
      422: copy.expiredCodeOrInvalidAction,
      429: copy.tooManyRequestsWaitAndRetry,
    }[e?.response?.status] ||
    (!e?.response && e?.isAxiosError
      ? copy.connectionFailedCheckYourNetworkAndRetry
      : copy.couldNotCompleteCheckAndRetry)
  )
}
export function useList(path) {
  const q = useInfiniteQuery({
    queryKey: ['list', path],
    refetchInterval: path === 'presence' ? 10000 : false,
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) =>
      (
        await api.raw.get('/api/v1/' + path, {
          signal,
          params: { cursor: pageParam || undefined, limit: 15 },
        })
      ).data,
    getNextPageParam: (p) => p.meta.nextCursor || undefined,
  })
  return { ...q, items: denied(q.error) ? [] : (q.data?.pages.flatMap((p) => p.data) ?? []) }
}
// One client per authenticated viewer. Apply only changed fields in all projections.
export function patchEntity(client, id, changes, drop = false) {
  client.setQueriesData(
    { queryKey: ['list'] },
    (old) =>
      old && {
        ...old,
        pages: old.pages.map((p) => ({
          ...p,
          data: p.data.flatMap((x) => (x.id !== id ? [x] : drop ? [] : [{ ...x, ...changes }])),
        })),
      },
  )
  client.setQueryData(['post', id], (old) => old && { ...old, ...changes })
}
export function useAction(fn, success) {
  const client = useQueryClient()
  const { notify } = useApp()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (data) => {
      await success?.(data)
      if (api.active()) {
        localStorage.setItem('tram-content', crypto.randomUUID())
        client.removeQueries({
          type: 'inactive',
          predicate: (q) => ['post', 'profile', 'resource', 'suggest'].includes(q.queryKey[0]),
        })
        await client.invalidateQueries()
      }
    },
    onError: (e) => {
      notify(message(e))
      if (denied(e)) client.resetQueries()
    },
  })
}
export function useGuard(dirty) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}
export function usePreference(key, fallback) {
  const [value, set] = useState(() => localStorage.getItem(key) || fallback)
  useEffect(() => {
    const sync = (e) => {
      if (e.key === key) set(e.newValue || fallback)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, fallback])
  return [
    value,
    (v) => {
      localStorage.setItem(key, v)
      set(v)
    },
  ]
}
