import React from 'react';
import './Input.css';

export default function Input({ 
  label, 
  error, 
  helperText, 
  leftIcon, 
  rightIcon, 
  className = '', 
  id,
  ...props 
}) {
  // Tự động generate ID nếu không truyền, để link Label với Input
  const inputId = id || `ui-input-${Math.random().toString(36).substr(2, 9)}`;
  const hasError = !!error;

  return (
    <div className={`ui-input-wrapper ${className}`}>
      {label && (
        <label htmlFor={inputId} className={`ui-input-label ${hasError ? 'ui-input-label--error' : ''}`}>
          {label}
        </label>
      )}
      
      <div className="ui-input-container">
        {leftIcon && (
          <span className="ui-input-icon ui-input-icon--left material-symbols-outlined">
            {leftIcon}
          </span>
        )}
        
        <input
          id={inputId}
          className={`ui-input-field ${leftIcon ? 'ui-input-field--has-left' : ''} ${rightIcon ? 'ui-input-field--has-right' : ''} ${hasError ? 'ui-input-field--error' : ''}`}
          {...props}
        />
        
        {rightIcon && (
          <span className="ui-input-icon ui-input-icon--right material-symbols-outlined">
            {rightIcon}
          </span>
        )}
      </div>

      {(error || helperText) && (
        <span className={`ui-input-helper ${hasError ? 'ui-input-helper--error' : ''}`}>
          {error || helperText}
        </span>
      )}
    </div>
  );
}
