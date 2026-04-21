/**
 * Prisma client for schema tooling / generated enum types. Runtime org data paths use Supabase.
 * Importing `prisma` from app routes is discouraged; keep `DATABASE_URL` only if you run Prisma CLI.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/app/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return new Proxy(
      {},
      {
        get() {
          throw new Error(
            "DATABASE_URL must be set to use the Prisma data client.",
          );
        },
      },
    ) as PrismaClient;
  }

  if (!globalForPrisma.pgPool) {
    globalForPrisma.pgPool = new Pool({ connectionString });
  }

  const adapter = new PrismaPg(globalForPrisma.pgPool);
  return new PrismaClient({ adapter });
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? (globalForPrisma.prisma = createPrismaClient());
