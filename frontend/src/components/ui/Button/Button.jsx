import React from 'react';
import './Button.css';

export default function Button({ 
  children, 
  variant = 'primary', // primary, secondary, danger, ghost
  size = 'md',         // sm, md, lg
  fullWidth = false,
  isLoading = false,
  leftIcon,
  rightIcon,
  className = '',
  disabled,
  ...props 
}) {
  const baseClass = 'ui-btn';
  const variantClass = `ui-btn--${variant}`;
  const sizeClass = `ui-btn--${size}`;
  const widthClass = fullWidth ? 'ui-btn--full' : '';
  const loadingClass = isLoading ? 'ui-btn--loading' : '';

  return (
    <button 
      className={`${baseClass} ${variantClass} ${sizeClass} ${widthClass} ${loadingClass} ${className}`.replace(/\s+/g, ' ').trim()}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading && <span className="ui-btn-spinner" />}
      {!isLoading && leftIcon && <span className="ui-btn-icon material-symbols-outlined">{leftIcon}</span>}
      <span className="ui-btn-text">{children}</span>
      {!isLoading && rightIcon && <span className="ui-btn-icon material-symbols-outlined">{rightIcon}</span>}
    </button>
  );
}
