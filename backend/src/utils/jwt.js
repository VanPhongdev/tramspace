import jwt from 'jsonwebtoken'
import { createHmac } from 'node:crypto'

export const mac = (value) => createHmac('sha256', process.env.JWT_REFRESH_SECRET).update(value).digest('hex')
export const signAccessToken = (userId, sid, epoch) =>
  jwt.sign({ userId, sid, epoch }, process.env.JWT_ACCESS_SECRET, { expiresIn: '10m', audience: 'access' })
export const verifyAccessToken = (token) =>
  jwt.verify(token, process.env.JWT_ACCESS_SECRET, { audience: 'access', algorithms: ['HS256'] })
export const refreshGrant = ({ id, generation, expiresAt }) =>
  jwt.sign({ sid: id, generation, exp: Math.floor(+expiresAt / 1000) }, process.env.JWT_REFRESH_SECRET, {
    audience: 'refresh',
  })
export const verifyGrant = (token) =>
  jwt.verify(token, process.env.JWT_REFRESH_SECRET, { audience: 'refresh', algorithms: ['HS256'] })
