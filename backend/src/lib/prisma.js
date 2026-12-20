import { PrismaClient } from '@prisma/client';

const prisma = globalThis.__prisma ?? new PrismaClient({ log: [] });

if (process.env.NODE_ENV !== 'production') {
    globalThis.__prisma = prisma;
}

export default prisma;