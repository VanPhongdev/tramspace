-- Index the exact sort keys used for saved posts and both levels of a discussion.
CREATE INDEX "saved_owner_order" ON "saved_posts" ("user_id", "created_at" DESC, "post_id" DESC);
CREATE INDEX "thread_parent_order" ON "comments" ("post_id", "parent_comment_id", "created_at" DESC, "id" DESC);
