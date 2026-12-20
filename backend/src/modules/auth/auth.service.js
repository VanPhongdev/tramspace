import AppError from '../../utils/AppError.js';
import bcrypt from 'bcryptjs'
import prisma from '../../lib/prisma.js'
import redis from '../../lib/redis.js'
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../utils/jwt.js'

export const register = async ({ email, password, displayName, gender, dateOfBirth }) => {
  const exists = await prisma.user.findFirst({
    where: { email }
  })
  if (exists) throw new AppError('Email này đã tồn tại', 409)

  const hashed = await bcrypt.hash(password, 12)
  const user = await prisma.user.create({
    data: { email, displayName, password: hashed, gender, dateOfBirth },
    select: { id: true, displayName: true }
  })
  return user
}

export const login = async ({ email, password }) => {
  const user = await prisma.user.findUnique({ where: { email } })
  if (user?.status !== 'ACTIVE') throw new AppError('Email hoặc mật khẩu không đúng', 401)

  const valid = await bcrypt.compare(password, user.password)
  if (!valid) throw new AppError('Email hoặc mật khẩu không đúng', 401)

  const accessToken = signAccessToken(user.id)
  const refreshToken = signRefreshToken(user.id)

  // Lưu refresh token vào Redis, TTL 7 ngày
  await redis.setEx(`rt:${user.id}`, 60 * 60 * 24 * 7, refreshToken)

  return { accessToken, refreshToken, user: { id: user.id, email: user.email, displayName: user.displayName } }
}

export const refresh = async (token) => {
  const { userId } = verifyRefreshToken(token)
  if (!await prisma.user.count({where:{id:userId,status:'ACTIVE'}})) throw new AppError('Phiên không hợp lệ',401)
  const stored = await redis.get(`rt:${userId}`)
  if (!stored || stored !== token) throw new AppError('Refresh token không hợp lệ', 401)

  const accessToken = signAccessToken(userId)
  return { accessToken }
}

export const logout = async (userId) => {
  await redis.del(`rt:${userId}`)
}