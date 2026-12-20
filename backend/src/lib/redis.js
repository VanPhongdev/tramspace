import { createClient } from 'redis';

const redis = createClient({ url: process.env.REDIS_URL });
redis.on('error', () => console.error('redis_unavailable'));
await redis.connect();

export default redis;