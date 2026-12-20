-- Reverse lookups for aggregate counters and viewer-filtered post projections.
CREATE INDEX "post_likes_post_id_idx" ON "post_likes" ("post_id");
CREATE INDEX "comment_likes_comment_id_idx" ON "comment_likes" ("comment_id");
CREATE INDEX "media_post_id_idx" ON "media" ("post_id");
