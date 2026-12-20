import React from 'react';
import './Modal.css';

export default function Modal({ children, isOpen, onClose, className = '', style = {} }) {
  if (!isOpen) return null;

  return (
    <div className="ui-modal-overlay" onClick={onClose}>
      <div 
        className={`ui-modal-content ${className}`} 
        style={style}
        onClick={(e) => e.stopPropagation()} // Chặn click lan ra ngoài
      >
        {children}
      </div>
    </div>
  );
}

Modal.Header = function ModalHeader({ title, onClose, className = '', ...props }) {
  return (
    <div className={`ui-modal-header ${className}`} {...props}>
      <h3 className="ui-modal-title">{title}</h3>
      {onClose && (
        <button className="ui-modal-close" onClick={onClose}>
          <span className="material-symbols-outlined">close</span>
        </button>
      )}
    </div>
  );
};

Modal.Body = function ModalBody({ children, className = '', ...props }) {
  return <div className={`ui-modal-body ${className}`} {...props}>{children}</div>;
};

Modal.Footer = function ModalFooter({ children, className = '', ...props }) {
  return <div className={`ui-modal-footer ${className}`} {...props}>{children}</div>;
};
