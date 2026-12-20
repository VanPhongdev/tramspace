import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { getSignatureHandler } from './upload.controller.js';

const router = Router();

router.get('/signature', authenticate, getSignatureHandler);

export default router;
