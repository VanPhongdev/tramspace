BEGIN;
-- Refuse divergent pre-existing bookmarks rather than replacing them.
CREATE TABLE IF NOT EXISTS saved_posts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, post_id)
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='saved_posts'::regclass
    AND pg_get_constraintdef(oid)='PRIMARY KEY (user_id, post_id)')
    OR (SELECT count(*) FROM pg_constraint WHERE conrelid='saved_posts'::regclass
      AND contype='f' AND confdeltype='c' AND convalidated
      AND pg_get_constraintdef(oid) IN ('FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE',
      'FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE')) <> 2
  THEN RAISE EXCEPTION 'Review saved_posts catalog before upgrade'; END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_posts_deleted_visibility ON posts(is_deleted, visibility);
CREATE INDEX IF NOT EXISTS idx_users_followers_count ON users(followers_count DESC);
CREATE INDEX IF NOT EXISTS idx_users_updated_at ON users(updated_at DESC);
ALTER TABLE users ADD COLUMN friend_list_visibility varchar(20) NOT NULL DEFAULT 'PRIVATE'
  CHECK(friend_list_visibility IN ('PUBLIC','FRIENDS','PRIVATE')),
  ADD COLUMN presence_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE posts ALTER COLUMN visibility SET DEFAULT 'FRIENDS',
  ADD CONSTRAINT post_audience CHECK(visibility IN ('PUBLIC','FRIENDS','PRIVATE'));
ALTER TABLE post_likes ADD COLUMN kind varchar(12) NOT NULL DEFAULT 'LIKE' CHECK(kind IN ('LIKE','LOVE','SUPPORT'));
ALTER TABLE comment_likes ADD COLUMN kind varchar(12) NOT NULL DEFAULT 'LIKE' CHECK(kind IN ('LIKE','LOVE','SUPPORT'));

-- Legacy provenance is unknown. Never infer it from timestamps.
ALTER TABLE follows ADD COLUMN source varchar(16) NOT NULL DEFAULT 'UNKNOWN'
  CHECK(source IN ('UNKNOWN','EXPLICIT','FRIENDSHIP')),
  ADD COLUMN suppressed boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT distinct_follow CHECK(follower_id <> following_id);
CREATE TABLE blocks (
  actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(actor_id,target_id), CHECK(actor_id<>target_id)
);
CREATE INDEX blocks_target_id_idx ON blocks(target_id);
ALTER TABLE friend_requests ADD CONSTRAINT distinct_members CHECK(sender_id <> receiver_id),
  ADD CONSTRAINT valid_request CHECK(status IN ('PENDING','ACCEPTED','REJECTED'));
-- Fail atomically on ambiguous pairs. Preserve rejected history.
CREATE UNIQUE INDEX one_active_pair ON friend_requests
  (LEAST(sender_id,receiver_id), GREATEST(sender_id,receiver_id))
  WHERE status IN ('PENDING','ACCEPTED');

-- Existing deep threads stay readable. New replies may only target a live root.
CREATE FUNCTION check_comment_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.post_id IS DISTINCT FROM NEW.post_id OR OLD.parent_comment_id IS DISTINCT FROM NEW.parent_comment_id
      THEN RAISE EXCEPTION 'Comment parent is immutable' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.parent_comment_id IS NOT NULL THEN
    PERFORM 1 FROM comments WHERE id=NEW.parent_comment_id AND post_id=NEW.post_id
      AND parent_comment_id IS NULL AND is_deleted=false FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid comment parent' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comment_parent_guard BEFORE INSERT OR UPDATE OF parent_comment_id, post_id ON comments
  FOR EACH ROW EXECUTE FUNCTION check_comment_parent();

UPDATE users u SET
  followers_count=(SELECT count(*) FROM follows WHERE following_id=u.id AND NOT suppressed),
  following_count=(SELECT count(*) FROM follows WHERE follower_id=u.id AND NOT suppressed),
  friends_count=(SELECT count(*) FROM friend_requests WHERE status='ACCEPTED' AND u.id IN (sender_id,receiver_id));
UPDATE posts p SET comment_count=(SELECT count(*) FROM comments WHERE post_id=p.id AND is_deleted=false);
UPDATE comments c SET reply_count=(SELECT count(*) FROM comments WHERE parent_comment_id=c.id AND is_deleted=false);
ALTER TABLE users ADD CONSTRAINT valid_relationship_counts CHECK(friends_count>=0 AND followers_count>=0 AND following_count>=0);
ALTER TABLE posts ADD CONSTRAINT valid_comment_count CHECK(comment_count>=0);
ALTER TABLE comments ADD CONSTRAINT valid_reply_count CHECK(reply_count>=0);
COMMIT;
