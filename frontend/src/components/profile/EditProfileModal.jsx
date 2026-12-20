import { useEffect, useState } from 'react';
import { useEditProfileForm } from './UseEditProfileForm';
import ProfileTab from './tabs/ProfileTab';
import PersonalInfoTab from './tabs/PersonalInfoTab';
import SocialLinksTab from './tabs/SocialLinksTab';
import PreferencesTab from './tabs/PreferencesTab';
import Modal from '../ui/Modal/Modal';
import Button from '../ui/Button/Button';

const TABS = [
  { key: 'profile', icon: 'person', label: 'Hồ sơ' },
  { key: 'personal', icon: 'badge', label: 'Thông tin cá nhân' },
  { key: 'social', icon: 'link', label: 'Liên kết mạng xã hội' },
  { key: 'prefs', icon: 'tune', label: 'Quyền riêng tư & Tùy chọn' },
];

/**
 * EditProfileModal — chỉnh sửa hồ sơ đầy đủ (4 tab).
 * Props: currentUser, isOpen, onClose, onUpdated(updatedUser)
 */
export default function EditProfileModal({ currentUser, isOpen, onClose, onUpdated }) {
  const [activeTab, setActiveTab] = useState('profile');

  const {
    form,
    updateField,
    avatarFile,
    setAvatarFile,
    coverFile,
    setCoverFile,
    saving,
    error,
    usernameError,
    cooldownInfo,
    isUsernameOnCooldown,
    isDirty,
    handleSave,
  } = useEditProfileForm(currentUser, isOpen, onUpdated, onClose);

  /* Reset về tab đầu mỗi khi mở modal */
  useEffect(() => {
    if (isOpen) setActiveTab('profile');
  }, [isOpen]);

  /* Đóng bằng Escape */
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    if (isOpen) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} style={{ maxWidth: 720, height: 560 }}>
      <Modal.Header title="Chỉnh sửa hồ sơ" onClose={onClose} />
      
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Sidebar */}
        <aside style={{ width: 220, flexShrink: 0, padding: 'var(--space-16) var(--space-8)', borderRight: '1px solid var(--color-surface-alt)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', overflowY: 'auto' }}>
          <p style={{ fontSize: 11, fontWeight: 'var(--font-weight-bold)', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-ink-soft)', padding: 'var(--space-4) var(--space-12) var(--space-8)', margin: 0 }}>Cài đặt tài khoản</p>
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`epm-sidebar-item ${activeTab === t.key ? 'epm-sidebar-item-active' : ''}`}
              onClick={() => setActiveTab(t.key)}
              style={{
                display: 'flex', alignItems: 'center', gap: 'var(--space-12)', padding: 'var(--space-8) var(--space-12)',
                background: activeTab === t.key ? 'var(--color-surface-alt)' : 'transparent',
                border: 'none', borderRadius: 'var(--radius-md)', cursor: 'pointer', textAlign: 'left',
                color: activeTab === t.key ? 'var(--color-ink)' : 'var(--color-ink-soft)',
                fontWeight: activeTab === t.key ? 'var(--font-weight-semibold)' : 'var(--font-weight-medium)',
                fontSize: 'var(--text-sm)',
                transition: 'all var(--transition-fast)'
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </aside>

        {/* Content */}
        <Modal.Body style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-24)', display: 'flex', flexDirection: 'column' }}>
          {activeTab === 'profile' && (
            <ProfileTab
              form={form}
              updateField={updateField}
              currentUser={currentUser}
              avatarFile={avatarFile}
              setAvatarFile={setAvatarFile}
              coverFile={coverFile}
              setCoverFile={setCoverFile}
            />
          )}
          {activeTab === 'personal' && (
            <PersonalInfoTab
              form={form}
              updateField={updateField}
              cooldownInfo={cooldownInfo}
              isUsernameOnCooldown={isUsernameOnCooldown}
              usernameError={usernameError}
            />
          )}
          {activeTab === 'social' && (
            <SocialLinksTab form={form} updateField={updateField} />
          )}
          {activeTab === 'prefs' && (
            <PreferencesTab form={form} updateField={updateField} />
          )}

          {error && <p style={{ color: 'var(--color-error)', fontSize: 'var(--text-sm)', marginTop: 'var(--space-12)' }}>{error}</p>}
        </Modal.Body>
      </div>

      <Modal.Footer>
        <div style={{ display: 'flex', flex: 1, alignItems: 'center' }}>
          {isDirty && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--color-warning)', fontSize: 'var(--text-sm)', fontWeight: 'var(--font-weight-medium)' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>error</span>
              Thay đổi chưa được lưu
            </span>
          )}
        </div>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Hủy bỏ
        </Button>
        <Button variant="primary" onClick={handleSave} isLoading={saving} disabled={!isDirty}>
          Lưu thay đổi
        </Button>
      </Modal.Footer>
    </Modal>
  );
}