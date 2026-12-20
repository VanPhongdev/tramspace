BEGIN;
-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "groupId" UUID;

-- AlterTable
ALTER TABLE "comments" ADD COLUMN     "moderated" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Community" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "ownerId" UUID NOT NULL,

    CONSTRAINT "Community_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "role" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "groupId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "zone" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "ownerId" UUID NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "state" TEXT NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Topic" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,

    CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dismissal" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "viewerId" UUID NOT NULL,
    "targetId" UUID NOT NULL,

    CONSTRAINT "Dismissal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftRead" INTEGER NOT NULL DEFAULT 0,
    "rightRead" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftId" UUID NOT NULL,
    "rightId" UUID NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "text" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderId" UUID NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Signal" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seq" SERIAL NOT NULL,
    "topic" TEXT NOT NULL,
    "recipientId" UUID NOT NULL,

    CONSTRAINT "Signal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Identity" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "Identity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountChange" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "previous" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "targetId" UUID NOT NULL,

    CONSTRAINT "AccountChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Clip" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "state" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "duration" DOUBLE PRECISION,
    "width" INTEGER,
    "height" INTEGER,
    "postId" UUID,
    "ownerId" UUID NOT NULL,

    CONSTRAINT "Clip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Story" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "audience" TEXT NOT NULL,
    "caption" TEXT NOT NULL,
    "assetId" UUID,
    "clipId" UUID,
    "ownerId" UUID NOT NULL,

    CONSTRAINT "Story_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_PostToTopic" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_PostToTopic_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "Community_createdAt_id_idx" ON "Community"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Community_ownerId_createdAt_idx" ON "Community"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "Membership_createdAt_id_idx" ON "Membership"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Membership_groupId_createdAt_idx" ON "Membership"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "Membership_userId_createdAt_idx" ON "Membership"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_groupId_userId_key" ON "Membership"("groupId", "userId");

-- CreateIndex
CREATE INDEX "Event_createdAt_id_idx" ON "Event"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Event_startsAt_idx" ON "Event"("startsAt");

-- CreateIndex
CREATE INDEX "Event_ownerId_createdAt_idx" ON "Event"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "Attendance_createdAt_id_idx" ON "Attendance"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Attendance_eventId_createdAt_idx" ON "Attendance"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "Attendance_userId_createdAt_idx" ON "Attendance"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_eventId_userId_key" ON "Attendance"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Topic_name_key" ON "Topic"("name");

-- CreateIndex
CREATE INDEX "Topic_createdAt_id_idx" ON "Topic"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Dismissal_createdAt_id_idx" ON "Dismissal"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Dismissal_viewerId_createdAt_idx" ON "Dismissal"("viewerId", "createdAt");

-- CreateIndex
CREATE INDEX "Dismissal_targetId_createdAt_idx" ON "Dismissal"("targetId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Dismissal_viewerId_targetId_key" ON "Dismissal"("viewerId", "targetId");

-- CreateIndex
CREATE INDEX "Conversation_createdAt_id_idx" ON "Conversation"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Conversation_leftId_createdAt_idx" ON "Conversation"("leftId", "createdAt");

-- CreateIndex
CREATE INDEX "Conversation_rightId_createdAt_idx" ON "Conversation"("rightId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_leftId_rightId_key" ON "Conversation"("leftId", "rightId");

-- CreateIndex
CREATE UNIQUE INDEX "Message_seq_key" ON "Message"("seq");

-- CreateIndex
CREATE INDEX "Message_createdAt_id_idx" ON "Message"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Message_conversationId_seq_idx" ON "Message"("conversationId", "seq");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_senderId_createdAt_idx" ON "Message"("senderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Signal_seq_key" ON "Signal"("seq");

-- CreateIndex
CREATE INDEX "Signal_createdAt_id_idx" ON "Signal"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Signal_recipientId_seq_idx" ON "Signal"("recipientId", "seq");

-- CreateIndex
CREATE INDEX "Signal_recipientId_createdAt_idx" ON "Signal"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "Identity_createdAt_id_idx" ON "Identity"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Identity_userId_createdAt_idx" ON "Identity"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Identity_userId_provider_key" ON "Identity"("userId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "Identity_provider_subject_key" ON "Identity"("provider", "subject");

-- CreateIndex
CREATE INDEX "AccountChange_createdAt_id_idx" ON "AccountChange"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AccountChange_actorId_createdAt_idx" ON "AccountChange"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AccountChange_targetId_createdAt_idx" ON "AccountChange"("targetId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Clip_ref_key" ON "Clip"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "Clip_postId_key" ON "Clip"("postId");

-- CreateIndex
CREATE INDEX "Clip_createdAt_id_idx" ON "Clip"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Clip_state_createdAt_idx" ON "Clip"("state", "createdAt");

-- CreateIndex
CREATE INDEX "Clip_ownerId_createdAt_idx" ON "Clip"("ownerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Story_assetId_key" ON "Story"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "Story_clipId_key" ON "Story"("clipId");

-- CreateIndex
CREATE INDEX "Story_createdAt_id_idx" ON "Story"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Story_expiresAt_idx" ON "Story"("expiresAt");

-- CreateIndex
CREATE INDEX "Story_ownerId_createdAt_idx" ON "Story"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "_PostToTopic_B_index" ON "_PostToTopic"("B");

-- CreateIndex
CREATE INDEX "posts_groupId_created_at_idx" ON "posts"("groupId", "created_at");

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Community"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Community" ADD CONSTRAINT "Community_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Community"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dismissal" ADD CONSTRAINT "Dismissal_viewerId_fkey" FOREIGN KEY ("viewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dismissal" ADD CONSTRAINT "Dismissal_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_leftId_fkey" FOREIGN KEY ("leftId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_rightId_fkey" FOREIGN KEY ("rightId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signal" ADD CONSTRAINT "Signal_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Identity" ADD CONSTRAINT "Identity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountChange" ADD CONSTRAINT "AccountChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountChange" ADD CONSTRAINT "AccountChange_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clip" ADD CONSTRAINT "Clip_postId_fkey" FOREIGN KEY ("postId") REFERENCES "posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clip" ADD CONSTRAINT "Clip_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_clipId_fkey" FOREIGN KEY ("clipId") REFERENCES "Clip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PostToTopic" ADD CONSTRAINT "_PostToTopic_A_fkey" FOREIGN KEY ("A") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PostToTopic" ADD CONSTRAINT "_PostToTopic_B_fkey" FOREIGN KEY ("B") REFERENCES "Topic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Community" ADD CHECK(mode IN ('OPEN','APPROVAL'));
ALTER TABLE "Membership" ADD CHECK(role IN ('OWNER','MODERATOR','MEMBER')), ADD CHECK(state IN ('PENDING','ACTIVE','REMOVED'));
CREATE UNIQUE INDEX single_owner ON "Membership" ("groupId") WHERE role='OWNER';
ALTER TABLE "Conversation" ADD CHECK("leftId"<"rightId");
ALTER TABLE "Event" ADD CHECK("endsAt">"startsAt"), ADD CHECK(audience IN ('PUBLIC','PRIVATE','FRIENDS'));
ALTER TABLE "Attendance" ADD CHECK(state IN ('INTERESTED','GOING','DECLINED'));
ALTER TABLE "Story" ADD CHECK(num_nonnulls("assetId","clipId")=1), ADD CHECK(audience IN ('PUBLIC','PRIVATE','FRIENDS'));
ALTER TABLE "Clip" ADD CHECK(state IN ('RESERVED','PROCESSING','READY','FAILED','DELETING','DELETED')), ADD CHECK(size BETWEEN 1 AND 209715200), ADD CHECK(state <> 'READY' OR (num_nonnulls(duration,width,height)=3 AND duration>0 AND duration<=300 AND least(width,height) BETWEEN 1 AND 1080 AND greatest(width,height)<=1920));
ALTER TABLE comments ADD CHECK(NOT moderated OR is_deleted IS TRUE);
CREATE TRIGGER immutable_account_change BEFORE UPDATE OR DELETE ON "AccountChange" FOR EACH ROW EXECUTE FUNCTION guard_decision();
COMMIT;
