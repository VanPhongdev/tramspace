import { Router } from 'express'
import { authenticate, softAuthenticate } from '../../middlewares/auth.middleware.js'
import { validate } from '../../middlewares/validate.middleware.js'
import { createPostSchema, updatePostSchema } from './posts.schema.js'
import {
  getUserPostsHandler,
  getPostHandler,
  createPostHandler,
  toggleLikeHandler,
  toggleSaveHandler,
  getSavedPostsHandler,
  updatePostHandler,
  deletePostHandler,
} from './posts.controller.js'

const router = Router()

router.get('/users/:id/posts', softAuthenticate, getUserPostsHandler)

router.get('/saved', authenticate, getSavedPostsHandler)

router.get('/:id', getPostHandler)

// Upload middleware extracts files, validate handles text fields in req.body
router.post('/', authenticate, validate(createPostSchema), createPostHandler)

router.post('/:id/like', authenticate, toggleLikeHandler)

router.post('/:id/save', authenticate, toggleSaveHandler)

router.patch('/:id', authenticate, validate(updatePostSchema), updatePostHandler)

router.delete('/:id', authenticate, deletePostHandler)

export default router
