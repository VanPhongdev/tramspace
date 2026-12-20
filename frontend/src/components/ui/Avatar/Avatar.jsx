import React from 'react';
import './Avatar.css';

const getColorFromId = (id) => {
  if (!id) return 'var(--color-accent)'; // default color
  const colors = [
    '#006b5f', '#1976d2', '#d32f2f', '#f57c00',
    '#7b1fa2', '#c2185b', '#0288d1', '#388e3c',
    '#fbc02d', '#e64a19', '#5d4037', '#455a64'
  ];
  let hash = 0;
  const strId = String(id);
  for (let i = 0; i < strId.length; i++) {
    hash = strId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
};

const getInitials = (name) => {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '??';
  return parts.length === 1
    ? parts[0].slice(0, 2).toUpperCase()
    : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export default function Avatar({ 
  src, 
  name = 'Avatar', 
  id,
  size = 'md', // sm, md, lg, xl
  isStoryNode = false, // Biến avatar thành "Trạm dừng" nối tiếp
  showConnectingLine = false, // Hiển thị đường nối của Trạm dừng
  style = {},
  ...props
}) {
  const sizeClass = `ui-avatar--${size}`;
  const storyClass = isStoryNode ? 'ui-avatar--story' : '';

  const bgColor = !src ? getColorFromId(id) : undefined;
  const computedInitials = !src ? getInitials(name) : '';

  return (
    <div className={`ui-avatar-wrapper ${sizeClass} ${storyClass}`} style={style} {...props}>
      {/* Đường mảnh kết nối (Signature element) */}
      {showConnectingLine && <div className="ui-avatar-connector" />}
      
      <div className="ui-avatar" style={!src ? { backgroundColor: bgColor } : {}}>
        {src ? (
          <img src={src} alt={name} className="ui-avatar-img" />
        ) : (
          <span className="ui-avatar-initials">{computedInitials}</span>
        )}
      </div>

      {/* Dấu chấm nhỏ cho Trạm dừng (nếu là story node) */}
      {isStoryNode && <div className="ui-avatar-station-dot" />}
    </div>
  );
}
