import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { sanitizeErrorMessage } from '@/utils/friendlyError'

export default function Toast({ 
  message, 
  type = 'info', 
  onClose, 
  duration = 4000,
  onConfirm,
  confirmText = 'Confirm',
  cancelText = 'Cancel'
}) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    setVisible(true)
  }, [message])

  useEffect(() => {
    // If it's a confirmation toast, do not auto-dismiss
    if (onConfirm) return

    const timer = setTimeout(() => {
      setVisible(false)
      if (onClose) onClose()
    }, duration)
    return () => clearTimeout(timer)
  }, [duration, onClose, onConfirm, message])

  if (!visible) return null

  const handleDismiss = () => {
    setVisible(false)
    if (onClose) onClose()
  }

  const toastContent = (
    <>
      {onConfirm && (
        <div 
          className="toast-modal-backdrop"
          onClick={handleDismiss}
        />
      )}
      <div className={`toast-alert-card toast-status--${type} ${onConfirm ? 'toast-center' : ''}`}>
        <div className="toast-inner-cluster">
          <span className="toast-indicator-icon">
            {type === 'success' && '🔹'}
            {type === 'error' && '🔸'}
            {type === 'info' && '🔹'}
          </span>
          <div className="toast-body-text" style={{ flex: 1 }}>
            <p style={{ margin: 0 }}>{type === 'error' ? sanitizeErrorMessage(message) : message}</p>
            {onConfirm && (
              <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                <button 
                  onClick={onConfirm}
                  className="btn-gradient-primary"
                  style={{ padding: '8px 24px', fontSize: '15px', minHeight: '38px' }}
                >
                  {confirmText}
                </button>
                <button 
                  onClick={handleDismiss}
                  className="btn-secondary-light"
                  style={{ padding: '8px 24px', fontSize: '15px', minHeight: '38px', borderRadius: '8px' }}
                >
                  {cancelText}
                </button>
              </div>
            )}
          </div>
        </div>
        {!onConfirm && (
          <button className="toast-dismiss-button" onClick={handleDismiss} aria-label="Close notification">
            &times;
          </button>
        )}
      </div>
    </>
  )

  if (typeof document !== 'undefined') {
    return createPortal(toastContent, document.body)
  }
  return toastContent
}
