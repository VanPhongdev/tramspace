CREATE TABLE "GrantEvent" (
 id UUID PRIMARY KEY, "requestId" UUID NOT NULL, "actorId" UUID NOT NULL, "targetId" UUID NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('ANALYST','MODERATOR','USER_ADMIN')),
 action TEXT NOT NULL CHECK(action IN ('PROPOSE','APPROVE','REVOKE')),
 reason TEXT NOT NULL, "expiresAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK("actorId"<>"targetId")
);
CREATE UNIQUE INDEX "GrantEvent_requestId_action_key" ON "GrantEvent" ("requestId",action);
CREATE INDEX "GrantEvent_createdAt_id_idx" ON "GrantEvent" ("createdAt",id);
CREATE TRIGGER immutable_grant_event BEFORE UPDATE OR DELETE ON "GrantEvent" FOR EACH ROW EXECUTE FUNCTION guard_decision();
