BEGIN;
-- AlterTable
ALTER TABLE "media" ADD COLUMN     "assetId" UUID;

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "epoch" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "links" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "linksPublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "status" SET DEFAULT 'PENDING_EMAIL';

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "epoch" INTEGER NOT NULL,
    "device" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 0,
    "remember" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "draftId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'RESERVED',
    "providerRef" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "key" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Outbox" (
    "id" UUID NOT NULL,
    "uniqueKey" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "payload" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inbox" (
    "eventId" UUID NOT NULL,
    "topic" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inbox_pkey" PRIMARY KEY ("eventId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Session_digest_key" ON "Session"("digest");

-- CreateIndex
CREATE INDEX "Session_userId_revokedAt_idx" ON "Session"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "Challenge_userId_purpose_usedAt_idx" ON "Challenge"("userId", "purpose", "usedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_providerRef_key" ON "Asset"("providerRef");

-- CreateIndex
CREATE INDEX "Asset_state_expiresAt_idx" ON "Asset"("state", "expiresAt");

-- CreateIndex
CREATE INDEX "Asset_ownerId_draftId_idx" ON "Asset"("ownerId", "draftId");

-- CreateIndex
CREATE INDEX "Receipt_expiresAt_idx" ON "Receipt"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Outbox_uniqueKey_key" ON "Outbox"("uniqueKey");

-- CreateIndex
CREATE INDEX "Outbox_state_availableAt_idx" ON "Outbox"("state", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "media_assetId_key" ON "media"("assetId");

-- AddForeignKey
ALTER TABLE "media" ADD CONSTRAINT "media_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challenge" ADD CONSTRAINT "Challenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Unverified legacy users must complete verification. Never unlock disabled users.
UPDATE users SET status='PENDING_EMAIL' WHERE status='ACTIVE' AND is_email_verified IS NOT TRUE;
ALTER TABLE users ADD CONSTRAINT account_state CHECK (status IS NOT NULL AND status IN ('ACTIVE','PENDING_EMAIL','DISABLED','LOCKED'));
CREATE UNIQUE INDEX users_canonical_email ON users (lower(trim(email)));
CREATE UNIQUE INDEX users_canonical_handle ON users (lower(username));
ALTER TABLE "Challenge" ADD CHECK (attempts BETWEEN 0 AND 5);
ALTER TABLE "Asset" ADD CHECK (state IN ('RESERVED','READY','ATTACHED','DETACHED','DELETING','DELETED') AND size BETWEEN 1 AND 8388608 AND width BETWEEN 1 AND 4096 AND height BETWEEN 1 AND 4096);
CREATE FUNCTION invalidate_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status OR NEW.password IS DISTINCT FROM OLD.password THEN
   NEW.epoch := OLD.epoch+1;
   UPDATE "Session" SET "revokedAt"=now() WHERE "userId"=NEW.id AND "revokedAt" IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_epoch BEFORE UPDATE OF status,password ON users FOR EACH ROW EXECUTE FUNCTION invalidate_sessions();
COMMIT;
