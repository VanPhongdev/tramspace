ALTER TABLE "GrantEvent" DROP CONSTRAINT "GrantEvent_role_check";
ALTER TABLE "GrantEvent" ADD CONSTRAINT "GrantEvent_role_check" CHECK(role IN ('ANALYST','MODERATOR','USER_ADMIN','REVIEWER'));
CREATE TABLE "AccessRecord" (
 id BIGSERIAL PRIMARY KEY, "actorId" UUID NOT NULL, route INTEGER NOT NULL, "targetId" UUID,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AccessRecord_createdAt_idx" ON "AccessRecord"("createdAt");
CREATE TRIGGER immutable_access BEFORE UPDATE OR DELETE ON "AccessRecord" FOR EACH ROW EXECUTE FUNCTION guard_decision();
