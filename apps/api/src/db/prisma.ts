import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __headwayPrisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.__headwayPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__headwayPrisma = prisma;
} else {
  // Reuse warm instance across serverless invocations.
  globalForPrisma.__headwayPrisma = prisma;
}
