import {verifyAccessToken} from '../utils/jwt.js'
import db from '../lib/prisma.js'
import AppError from '../utils/AppError.js'

export const denied=()=>new AppError('Phiên không hợp lệ',401)
export const live=()=>({revokedAt:null,expiresAt:{gt:new Date()},lastActiveAt:{gt:new Date(Date.now()-7*86400000)}})
export async function authenticate(req,res,next){
 let claim
 try {claim=verifyAccessToken(req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1])} catch {throw denied()}
 const {userId,sid,epoch}=claim
 if(!userId||!sid||!Number.isInteger(epoch)||!await db.session.count({where:{...live(),id:sid,userId,epoch,user:{status:'ACTIVE',epoch}}}))throw denied()
 req.user={userId,sid,epoch}
 next()
}
