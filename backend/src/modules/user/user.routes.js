import { blockUser, unblockUser } from '../friends/friends.service.js'
import { Router } from 'express'
import { authenticate } from '../../middlewares/auth.middleware.js'
import { validate } from '../../middlewares/validate.middleware.js'
import { updateProfileSchema, updateUsernameSchema } from '../auth/auth.schema.js'
import {
  getProfileHandler,
  updateProfileHandler,
  uploadAvatarHandler,
  getMeHandler,
  updateUsernameHandler,
  uploadCoverHandler,
  followUserHandler,
  unfollowUserHandler
} from './user.controller.js'

const router = Router()

// GET /api/users/me — lấy thông tin chính mình (cần auth)
// Phải đặt TRƯỚC /:handle vì Express match từ trên xuống
router.get('/me', authenticate, getMeHandler)

// GET /api/users/:handle — xem profile theo UUID hoặc username (không cần auth, nhưng có auth để lấy friendship status)
router.get('/:handle', authenticate, getProfileHandler)

// PATCH /api/users/me — cập nhật profile (cần auth + validate)
router.patch('/me', authenticate, validate(updateProfileSchema), updateProfileHandler)

// PATCH /api/users/me/username — đặt/đổi username (giới hạn 1 lần/tuần)
router.patch('/me/username', authenticate, validate(updateUsernameSchema), updateUsernameHandler)

// POST /api/users/me/avatar — upload ảnh đại diện
router.post('/me/avatar', authenticate, uploadAvatarHandler)

// POST /api/users/me/cover — upload ảnh bìa
router.post('/me/cover', authenticate, uploadCoverHandler)

// POST /api/users/:id/follow
router.post('/:id/follow', authenticate, followUserHandler)

// DELETE /api/users/:id/follow
router.delete('/:id/follow', authenticate, unfollowUserHandler)

for (const [method, change] of [['put', blockUser], ['delete', unblockUser]]) {
  router[method]('/:id/block', authenticate, async (req,res) => {
    res.json({success:true, data:await change(req.user.userId,req.params.id)})
  })
}
export default router