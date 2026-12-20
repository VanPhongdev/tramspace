import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import redis from '../lib/redis.js';

const namespace = process.env.NODE_ENV === 'test' ? process.env.TEST_LIMIT_NAMESPACE + ':' : ''

// Limiter for general API endpoints
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300, // Limit each IP to 300 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (...args) => redis.sendCommand(args),
    prefix: namespace + 'rl:global:', // Unique prefix
  }),
  message: {
    success: false,
    message: 'Bạn đã thao tác quá nhanh. Vui lòng thử lại sau vài phút.'
  }
});

// Stricter limiter for Authentication endpoints (Login, Register)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // Limit each IP to 10 login/register requests per window
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (...args) => redis.sendCommand(args),
    prefix: namespace + 'rl:auth:', // Unique prefix
  }),
  message: {
    success: false,
    message: 'Bạn đã thử đăng nhập/đăng ký sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
  }
});
