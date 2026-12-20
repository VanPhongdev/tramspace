import { useEffect, useRef, useState } from 'react';
import Avatar from '../ui/Avatar/Avatar';
import Button from '../ui/Button/Button';
import Modal from '../ui/Modal/Modal';
import MediaGrid from '../ui/MediaGrid/MediaGrid';

const MAX_IMAGES = 10;

/**
 * CreatePost — Modal tạo/chỉnh sửa bài viết phong cách Facebook.
 * Props:
 *   currentUser, onSubmit(content, files[], visibility), isOpen, onClose,
 *   initialFiles[]    — ảnh File để tạo mới
 *   editPost          — object bài viết cần chỉnh sửa (chế độ edit)
 */
export default function CreatePost({ currentUser, onSubmit, isOpen, onClose, initialFiles = [], editPost = null }) {
  const isEditMode = !!editPost;

  const [text, setText] = useState('');
  const [imageFiles, setImageFiles] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [visibility, setVisibility] = useState('FRIENDS');
  const [posting, setPosting] = useState(false);

  // Confirm-discard dialog
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);

  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  /* Khi modal mở: load dữ liệu tương ứng */
  useEffect(() => {
    if (!isOpen) return;

    if (isEditMode) {
      // Chế độ chỉnh sửa: điền nội dung bài viết cũ
      setText(editPost.content ?? '');
      setVisibility(editPost.visibility ?? 'FRIENDS');
      // Hiển thị ảnh hiện có dưới dạng URL (không phải File)
      setImageFiles([]);
      setImagePreviews(editPost.images ?? []);
    } else {
      // Chế độ tạo mới
      setText('');
      setVisibility('FRIENDS');
      if (initialFiles.length > 0) {
        setImageFiles(initialFiles);
        setImagePreviews(initialFiles.map((f) => URL.createObjectURL(f)));
      } else {
        setImageFiles([]);
        setImagePreviews([]);
      }
    }
    setTimeout(() => textareaRef.current?.focus(), 80);
  }, [isOpen]);

  /* Đóng bằng Escape */
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') handleClose(); };
    if (isOpen) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, text, imageFiles]);

  if (!isOpen) return null;

  /* ── Kiểm tra có thay đổi không (chế độ edit) ── */
  const hasChanges = isEditMode
    ? (text !== (editPost.content ?? '') || visibility !== (editPost.visibility ?? 'FRIENDS') || imageFiles.length > 0 || imagePreviews.length !== (editPost.images?.length??0))
    : (text.trim().length > 0 || imageFiles.length > 0);

  /* ── Handlers ── */
  const handlePost = async () => {
    if (posting || (!text.trim() && imageFiles.length === 0 && imagePreviews.length === 0)) return;
    setPosting(true);
    try {
      await onSubmit?.(text, imageFiles, visibility,imagePreviews.filter(x=>!x.startsWith('blob:')));
      resetState();
      onClose?.();
    } catch {
      window.alert('Không thể lưu bài. Vui lòng kiểm tra nội dung và thử lại.')
    } finally {
      setPosting(false);
    }
  };

  const handleClose = () => {
    if (hasChanges) {
      setShowDiscardDialog(true);
    } else {
      resetState();
      onClose?.();
    }
  };

  const handleDiscardConfirm = () => {
    setShowDiscardDialog(false);
    resetState();
    onClose?.();
  };

  const handleImageChange = (e) => {
    const selected = Array.from(e.target.files ?? []);
    if (!selected.length) return;
    const remaining = MAX_IMAGES - imagePreviews.length;
    if(selected.length>remaining){e.target.value='';window.alert('Tối đa 10 ảnh');return} const toAdd=selected;
    setImageFiles((p) => [...p, ...toAdd]);
    setImagePreviews((p) => [...p, ...toAdd.map((f) => URL.createObjectURL(f))]);
    e.target.value = '';
  };

  const handleRemoveAll = () => {
    // Chỉ revoke URL cho file mới (blob://), URL ảnh cũ không cần revoke
    imagePreviews.filter(x=>x.startsWith('blob:')).forEach(x=>URL.revokeObjectURL(x));
    setImageFiles([]);
    setImagePreviews([]);
  };

  const resetState = () => {
    imagePreviews.filter(x=>x.startsWith('blob:')).forEach(x=>URL.revokeObjectURL(x));
    setText('');
    setImageFiles([]);
    setImagePreviews([]);
    setVisibility('FRIENDS');
  };

  /* ── Grid helpers ── */
  const count = imagePreviews.length;

  const canPost = (text.trim().length > 0 || count > 0) && !posting;

  return (
    <>
      {/* ── Main Modal ── */}
      <Modal isOpen={isOpen} onClose={handleClose}>
        <Modal.Header title={isEditMode ? 'Chỉnh sửa bài viết' : 'Tạo bài viết'} onClose={handleClose} />

        <Modal.Body style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)', padding: 'var(--space-16) var(--space-24)', overflowY: 'auto' }}>

          {/* User row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-12)' }}>
            <Avatar
              src={currentUser?.avatarUrl}
              name={currentUser?.name || currentUser?.displayName || currentUser?.email || 'User'}
              id={currentUser?.id}
              size="md"
            />
            <div>
              <p style={{ margin: '0 0 var(--space-4)', fontWeight: 'var(--font-weight-bold)', fontSize: 'var(--text-base)', color: 'var(--color-ink)' }}>
                {currentUser?.name ?? 'Người dùng'}
              </p>
              <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-sm)', padding: '4px 8px', gap: 4 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                  {visibility === 'PUBLIC' ? 'public' : visibility === 'FRIENDS' ? 'group' : 'lock'}
                </span>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  style={{ appearance: 'none', background: 'none', border: 'none', outline: 'none', fontSize: 'var(--text-xs)', fontWeight: 'var(--font-weight-semibold)', cursor: 'pointer', paddingRight: 16, fontFamily: 'var(--font-family-base)', color: 'var(--color-ink)' }}
                >
                  <option value="PUBLIC">Công khai</option>
                  <option value="FRIENDS">Bạn bè</option>
                  <option value="PRIVATE">Chỉ mình tôi</option>
                </select>
                <span className="material-symbols-outlined" style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', fontSize: 16 }}>
                  arrow_drop_down
                </span>
              </div>
            </div>
          </div>

          {/* Body */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-12)', flex: 1 }}>
            <textarea
              ref={textareaRef}
              placeholder={`${currentUser?.name ?? 'Bạn'} ơi, bạn đang nghĩ gì thế?`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={count > 0 ? 3 : 6}
              style={{ width: '100%', background: 'none', border: 'none', outline: 'none', resize: 'none', fontSize: 'var(--text-xl)', color: 'var(--color-ink)', fontFamily: 'var(--font-family-base)' }}
              aria-label="Nội dung bài viết"
            />

            {count > 0 && (
              <div style={{ position: 'relative', borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--color-surface-alt)' }}>
                <MediaGrid images={imagePreviews} maxDisplay={4} />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{ position: 'absolute', top: 'var(--space-8)', left: 'var(--space-8)', background: 'var(--color-surface)', border: 'none', borderRadius: 'var(--radius-full)', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-semibold)', cursor: 'pointer', boxShadow: 'var(--shadow-sm)' }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>edit</span>
                  Chỉnh sửa tất cả
                </button>
                <button
                  type="button"
                  onClick={handleRemoveAll}
                  style={{ position: 'absolute', top: 'var(--space-8)', right: 'var(--space-8)', width: 32, height: 32, borderRadius: 'var(--radius-full)', background: 'var(--color-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer', boxShadow: 'var(--shadow-sm)' }}
                  aria-label="Xóa tất cả ảnh"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
                </button>
              </div>
            )}
          </div>

          {/* Action bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--space-12) var(--space-16)', border: '1px solid var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
            <span style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink-soft)' }}>Thêm vào bài viết của bạn</span>
            <div style={{ display: 'flex', gap: 'var(--space-8)' }}>
              <button type="button" onClick={() => fileInputRef.current?.click()} disabled={count >= MAX_IMAGES} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Ảnh/Video">
                <span className="material-symbols-outlined" style={{ color: '#45bd62', fontSize: 24 }}>image</span>
              </button>
              <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Gắn thẻ người">
                <span className="material-symbols-outlined" style={{ color: '#1877f2', fontSize: 24 }}>group_add</span>
              </button>
              <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Cảm xúc/Hoạt động">
                <span className="material-symbols-outlined" style={{ color: '#f7b928', fontSize: 24 }}>mood</span>
              </button>
              <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Check in">
                <span className="material-symbols-outlined" style={{ color: '#f5533d', fontSize: 24 }}>location_on</span>
              </button>
              <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Xem thêm">
                <span className="material-symbols-outlined" style={{ color: 'var(--color-ink-soft)', fontSize: 24 }}>more_horiz</span>
              </button>
            </div>
          </div>

          {/* Footer */}
        </Modal.Body>
        <Modal.Footer style={{ padding: 'var(--space-16) var(--space-20)', display: 'flex', flexDirection: 'column' }}>
          <input ref={fileInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={handleImageChange} />
          <Button variant="primary" fullWidth onClick={handlePost} disabled={!canPost} isLoading={posting}>
            {isEditMode ? 'Lưu' : 'Đăng'}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* ── Discard Confirm Dialog ── */}
      <Modal isOpen={showDiscardDialog} onClose={() => setShowDiscardDialog(false)}>
        <Modal.Body style={{ padding: 'var(--space-24)', textAlign: 'center' }}>
          <h3 style={{ margin: '0 0 var(--space-8)', fontSize: 'var(--text-lg)', fontWeight: 'var(--font-weight-bold)' }}>
            Thay đổi chưa lưu
          </h3>
          <p style={{ margin: '0 0 var(--space-24)', color: 'var(--color-ink-soft)', fontSize: 'var(--text-sm)' }}>
            Hệ thống sẽ không lưu các thay đổi của bạn.
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-12)', justifyContent: 'center' }}>
            <Button variant="ghost" onClick={() => setShowDiscardDialog(false)}>
              Tiếp tục chỉnh sửa
            </Button>
            <Button variant="danger" onClick={handleDiscardConfirm}>
              Bỏ
            </Button>
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
}
