-- Root rows do not benefit from the parent equality prefix used for replies.
CREATE INDEX "thread_root_order" ON "comments" ("post_id", "created_at" DESC, "id" DESC) WHERE "parent_comment_id" IS NULL;
