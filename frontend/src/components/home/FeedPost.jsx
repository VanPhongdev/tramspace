import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar from '../ui/Avatar/Avatar';
import Button from '../ui/Button/Button';
import MediaGrid from '../ui/MediaGrid/MediaGrid';
import Modal from '../ui/Modal/Modal';
import api from '../../lib/api';
import PostDetailModal from './PostDetailModal';
import CreatePost from './CreatePost';
import { formatNumber, formatRelativeTime } from '../../utils/format';

/**
 * FeedPost — Post card dùng chung cho HomePage và ProfilePage.
 * Props: post (object), showPinned (bool), currentUser (object), isModalView (bool)
 */
export default function FeedPost({ post, showPinned = false, currentUser, isModalView = false, onFocusComment, onPostDeleted, onPostUpdated }) {
  const [liked, setLiked] = useState(post.liked ?? false);
  const [saved, setSaved] = useState(post.saved ?? false);
  const [likeCount, setLikeCount] = useState(post.likeCount ?? post.likes ?? 0);
  const [commentCount, setCommentCount] = useState(post.commentCount ?? post.comments ?? 0);
  const [showModal, setShowModal] = useState(false);

  // 3-dot menu state
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Edit modal state (uses CreatePost)
  const [editOpen, setEditOpen] = useState(false);

  // Delete confirm state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const isAuthor = currentUser?.id === post.author?.id;
  const navigate = useNavigate();

  const goToProfile = (e) => {
    e.stopPropagation();
    const handle = post.author?.username || post.author?.id;
    if (handle) navigate(`/profile/${handle}`);
  };

  // Close menu on outside click
  useEffect(() => {
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const toggleLike = async () => {
    const wasLiked = liked;
    const nextLiked = !wasLiked;
    setLiked(nextLiked);
    setLikeCount((prev) => {
      const num = parseInt(prev, 10) || 0;
      return num + (nextLiked ? 1 : -1);
    });
    try {
      await api.toggleLikePost(post.id);
    } catch (err) {
      console.error('request_failed');
      setLiked(wasLiked);
      setLikeCount((prev) => {
        const num = parseInt(prev, 10) || 0;
        return num + (wasLiked ? 1 : -1);
      });
    }
  };

  const toggleSave = async () => {
    const wasSaved = saved;
    setSaved(!wasSaved);
    try {
      await api.toggleSavePost(post.id);
    } catch (err) {
      console.error('request_failed');
      setSaved(wasSaved);
    }
  };

  const handleEdit = async (content, files, visibility, retained) => {
    try {
      const kept=(post.assetIds||[]).filter((_,i)=>retained.includes(post.images[i]))
      if(kept.length+files.length>10)throw Error('Tối đa 10 ảnh')
      const assetIds=[...kept,...await api.upload(files)]
      const updated = await api.updatePost(post.id, { content, visibility,assetIds,version:post.version });
      setEditOpen(false);
      if (onPostUpdated) onPostUpdated(updated);
    } catch (err) {
      console.error('request_failed');
      throw err; // let CreatePost keep draft
    }
  };

  const handleDelete = async () => {
    setDeleteLoading(true);
    try {
      await api.deletePost(post.id);
      setDeleteConfirmOpen(false);
      if (onPostDeleted) onPostDeleted(post.id);
    } catch (err) {
      console.error('request_failed');
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <>
      <article className="feed-post" style={isModalView ? { margin: 0, borderRadius: 0, border: 'none', boxShadow: 'none' } : {}}>
        {/* Pinned banner */}
        {showPinned && post.pinned && (
          <div className="feed-post-pinned-banner">
            <span className="material-symbols-outlined">push_pin</span>
            <span>Đã ghim</span>
          </div>
        )}

        {/* Header */}
        <div className="feed-post-header">
          <div className="feed-post-author">
            {/* Avatar — click để xem profile */}
            <span
              onClick={goToProfile}
              style={{ cursor: 'pointer', display: 'flex', flexShrink: 0 }}
              title={`Xem trang cá nhân ${post.author?.name}`}
            >
              <Avatar
                src={post.author?.avatarUrl}
                name={post.author?.name}
                id={post.author?.id}
                size="md"
              />
            </span>
            <div>
              <div className="feed-author-meta">
                {/* Tên — click để xem profile */}
                <span
                  className="feed-author-name"
                  onClick={goToProfile}
                  style={{ cursor: 'pointer' }}
                  title={`Xem trang cá nhân ${post.author?.name}`}
                >
                  {post.author?.name}
                </span>
                {post.author?.badge && (
                  <span
                    className="feed-author-badge"
                    style={{ background: `${post.author.badgeColor}22`, color: post.author.badgeColor }}
                  >
                    {post.author.badge}
                  </span>
                )}
              </div>
              <p className="feed-post-time">
                {formatRelativeTime(post.createdAt || post.time)}
                {post.location && <> • {post.location}</>}
                {post.visibility && (
                  <span className="material-symbols-outlined feed-privacy-icon" style={{ fontSize: 14, marginLeft: 6, verticalAlign: 'middle' }}>
                    {post.visibility === 'PUBLIC' ? 'public' : post.visibility === 'FRIENDS' ? 'group' : 'lock'}
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* 3-dot menu */}
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button
              className="icon-btn"
              aria-label="Tùy chọn"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <span className="material-symbols-outlined">more_horiz</span>
            </button>

            {menuOpen && (
              <div style={{
                position: 'absolute',
                top: '110%',
                right: 0,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 12,
                boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                minWidth: 200,
                zIndex: 100,
                overflow: 'hidden',
              }}>
                {/* Lưu bài viết — ai cũng dùng được */}
                <button
                  onClick={() => { toggleSave(); setMenuOpen(false); }}
                  style={menuItemStyle}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 20, color: saved ? 'var(--color-primary)' : 'inherit' }}>
                    {saved ? 'bookmark' : 'bookmark_border'}
                  </span>
                  {saved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}
                </button>

                {/* Chỉnh sửa & Xóa — chỉ dành cho tác giả */}
                {isAuthor && (
                  <>
                    <div style={{ height: 1, background: 'var(--color-border)', margin: '4px 0' }} />
                    <button
                      onClick={() => { setEditOpen(true); setMenuOpen(false); }}
                      style={menuItemStyle}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 20 }}>edit</span>
                      Chỉnh sửa bài viết
                    </button>
                    <button
                      onClick={() => { setDeleteConfirmOpen(true); setMenuOpen(false); }}
                      style={{ ...menuItemStyle, color: '#e11d48' }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 20, color: '#e11d48' }}>delete</span>
                      Xóa bài viết
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="feed-post-content">
          <p>{post.content}</p>
        </div>

        {post.hasImage && post.images?.length > 0 && (
          <MediaGrid images={post.images} maxDisplay={4} />
        )}

        {/* Actions */}
        <div className="feed-post-actions">
          <div className="feed-actions-left">
            <button
              className={`feed-action-btn ${liked ? 'liked' : ''}`}
              onClick={toggleLike}
              aria-label="Thích"
            >
              <span
                className="material-symbols-outlined"
                style={{ fontVariationSettings: liked ? "'FILL' 1" : "'FILL' 0" }}
              >
                favorite
              </span>
              <span>Thích ({formatNumber(likeCount)})</span>
            </button>

            <button
              className="feed-action-btn"
              aria-label="Bình luận"
              onClick={() => {
                if (isModalView && onFocusComment) {
                  onFocusComment();
                } else {
                  setShowModal(true);
                }
              }}
            >
              <span className="material-symbols-outlined">chat_bubble</span>
              <span>Bình luận ({formatNumber(commentCount)})</span>
            </button>

            <button className="feed-action-btn secondary" aria-label="Chia sẻ">
              <span className="material-symbols-outlined">share</span>
              <span>Chia sẻ ({formatNumber(post.shareCount ?? post.shares ?? 0)})</span>
            </button>
          </div>

          <button
            className={`icon-btn ${saved ? 'saved' : ''}`}
            onClick={toggleSave}
            aria-label={saved ? 'Bỏ lưu' : 'Lưu bài viết'}
          >
            <span
              className="material-symbols-outlined"
              style={{ fontVariationSettings: saved ? "'FILL' 1" : "'FILL' 0", color: saved ? 'var(--color-primary)' : undefined }}
            >
              bookmark
            </span>
          </button>
        </div>

        {showModal && !isModalView && (
          <PostDetailModal
            post={post}
            currentUser={currentUser}
            initialCommentCount={commentCount}
            onCommentCountChange={(change) => setCommentCount((prev) => prev + change)}
            onClose={() => setShowModal(false)}
          />
        )}
      </article>

      {/* ── Edit via CreatePost ──────────────────────────────────── */}
      <CreatePost
        isOpen={editOpen}
        currentUser={currentUser}
        editPost={post}
        onSubmit={handleEdit}
        onClose={() => setEditOpen(false)}
      />

      {/* ── Delete Confirm Modal ─────────────────────────────────────── */}
      <Modal isOpen={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)}>
        <Modal.Body style={{ padding: 'var(--space-32)', textAlign: 'center' }}>
          <span className="material-symbols-outlined" style={{ display: 'block', fontSize: 48, color: 'var(--color-error)', marginBottom: 'var(--space-16)' }}>
            delete_forever
          </span>
          <h3 style={{ margin: '0 0 var(--space-8)', fontSize: 'var(--text-xl)', fontWeight: 'var(--font-weight-bold)', color: 'var(--color-ink)' }}>
            Xóa bài viết?
          </h3>
          <p style={{ margin: '0 0 var(--space-32)', color: 'var(--color-ink-soft)', fontSize: 'var(--text-base)' }}>
            Bài viết sẽ bị xóa vĩnh viễn và không thể khôi phục.
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-12)', justifyContent: 'center' }}>
            <Button variant="secondary" onClick={() => setDeleteConfirmOpen(false)}>
              Hủy
            </Button>
            <Button variant="danger" onClick={handleDelete} isLoading={deleteLoading}>
              Xóa bài viết
            </Button>
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
}

/* ── Styles ─────────────────────────────────────────────────────── */
const menuItemStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-12)',
  width: '100%',
  padding: 'var(--space-12) var(--space-16)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  fontSize: 'var(--text-sm)',
  fontWeight: 'var(--font-weight-medium)',
  color: 'var(--color-ink)',
  textAlign: 'left',
  transition: 'background 0.15s',
};
