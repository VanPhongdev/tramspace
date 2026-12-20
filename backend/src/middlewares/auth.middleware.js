import { verifyAccessToken } from '../utils/jwt.js'
import prisma from '../lib/prisma.js'

export async function authenticate(req,res,next) {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
  let id
  try {
    id = verifyAccessToken(token).userId
  } catch {
    return res.status(401).json({message:'Phiên không hợp lệ'})
  }
  if (!id || !await prisma.user.count({where:{id,status:'ACTIVE'}}))
    return res.status(401).json({message:'Phiên không hợp lệ'})
  req.user = {userId:id}
  next()
}
