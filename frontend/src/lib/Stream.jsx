import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { io } from 'socket.io-client'
import { getAccessToken } from './api'
import { request } from './state'
export function Stream() {
  const client = useQueryClient()
  useEffect(() => {
    let seq = 0,
      timer,
      closed = false
    const socket = io(import.meta.env.VITE_API_URL || window.location.origin, {
      auth: (done) => done({ token: getAccessToken() }),
      transports: ['websocket'],
    })
    function update() {
      client.removeQueries({ type: 'inactive', predicate: (q) => q.queryKey[0] !== 'draft' })
      client.invalidateQueries()
    }
    socket.on('connect', () => {
      socket.emit('subscribe', seq)
      if (seq) update()
    })
    socket.on('sync', (state) => {
      if (!state.reset && state.throughSeq <= seq) return
      if (seq || state.throughSeq) update()
      seq = state.throughSeq
    })
    function retry() {
      if (closed || socket.active) return
      clearTimeout(timer)
      timer = setTimeout(async () => {
        try {
          await request('me/settings')
          if (!closed) socket.connect()
        } catch {
          retry()
        }
      }, 15000)
    }
    socket.on('disconnect', retry)
    socket.on('connect_error', retry)
    return () => {
      closed = true
      clearTimeout(timer)
      socket.disconnect()
    }
  }, [client])
  return null
}
