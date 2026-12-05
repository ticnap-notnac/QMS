import { useState, useEffect } from 'react'
import { isAdminRole } from '@/utils/roleUtils.js'

import { useNavigate, useLocation } from 'react-router-dom'
import SettingsNavbar from '@/components/Navbars/SettingsNavbar'
import Toast from '@/components/UI/Toast'
import useSettingsPageLogic from '@/hooks/user/useSettingsPageLogic'
import SettingsProfileForm from '@/components/Forms/SettingsProfileForm'
import PasswordSection from '@/components/Auth/PasswordSection'
import AuditToolsPage from './AuditToolsPage'
import SubmissionLoadingOverlay from '@/components/UI/SubmissionLoadingOverlay.jsx'
import './SettingsPage.css'

export default function SettingsPage(props) {
  const navigate = useNavigate()
  const location = useLocation()
  const {
    userRole,
    userPermissions,
    authUserId,
    onProfileUpdate,
  } = props

  const {
    userProfile,
    setUserProfile,
    activeSection,
    setActiveSection,
    loading,
    toast,
    setToast,
    saving,
    passwords,
    setPasswords,
    handleUpdateChanges,
    isDirty,
    showConfirmModal,
    setShowConfirmModal,
    handleCancel,
    confirmRevert,
  } = useSettingsPageLogic({ authUserId, onProfileUpdate })

  const [highContrast, setHighContrast] = useState(false)
  const [textScale, setTextScale] = useState('normal')
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    if (location.state?.section) {
      setActiveSection(location.state.section)
    }
  }, [location.state])

  useEffect(() => {
    setHighContrast(localStorage.getItem('accessibility-high-contrast') === 'true')
    setTextScale(localStorage.getItem('accessibility-text-scale') || 'normal')
    setReduceMotion(localStorage.getItem('accessibility-reduce-motion') === 'true')
  }, [activeSection])

  const handleSaveAccessibility = () => {
    localStorage.setItem('accessibility-high-contrast', highContrast)
    localStorage.setItem('accessibility-text-scale', textScale)
    localStorage.setItem('accessibility-reduce-motion', reduceMotion)

    // Apply live
    document.body.classList.toggle('high-contrast-mode', highContrast)
    document.documentElement.setAttribute('data-text-scale', textScale)
    document.body.classList.toggle('reduce-motion-mode', reduceMotion)

    setToast({ message: 'Accessibility preferences updated successfully.', type: 'success' })
  }

  return (
    <div className="page-root">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <main className="page-container settings-page-container">
        <h1 className="page-heading settings-page-title">Settings</h1>

        <SettingsNavbar userRole={userRole} />

        {/* ── 🚀 DYNAMIC INLINE OVERRIDE ENGINE ── */}
        <div 
          className="settings-container settings-container--profile"
          style={activeSection === 'Audit Tools' ? { maxWidth: '1220px', width: '100%' } : {}}
        >
          <div className="settings-sidebar settings-sidebar--profile">
            <button 
              onClick={() => navigate('/settings/profile')} 
              className="sidebar-button"
            >
              User Information
            </button>
            <button onClick={() => setActiveSection('Profile & Account')} className={`sidebar-button ${activeSection === 'Profile & Account' ? 'active' : ''}`}>
              Profile & Account
            </button>
            <button onClick={() => setActiveSection('Accessibility')} className={`sidebar-button ${activeSection === 'Accessibility' ? 'active' : ''}`}>
              Accessibility
            </button>
          </div>

          <div className="settings-main settings-main--profile">
            {loading ? (
              <div className="settings-content settings-content--profile" style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
                <span className="glass-card-subtext">Loading settings...</span>
              </div>
            ) : (
              <>
                {activeSection === 'Profile & Account' && (
                  <div className="settings-content settings-content--profile">
                    <SettingsProfileForm {...{ userProfile, setUserProfile }} />
                    <PasswordSection {...{ passwords, setPasswords }} />
                    <div style={{ display: 'flex', gap: '16px', marginTop: '24px' }}>
                      <button className="btn-primary settings-save-button" onClick={handleUpdateChanges} disabled={saving || !isDirty}>
                        {saving ? 'Saving...' : 'Update Changes'}
                      </button>
                      {isDirty && (
                        <button className="btn-outline settings-cancel-button" onClick={() => handleCancel()} disabled={saving} style={{ color: '#4987A4', borderColor: '#4987A4' }}>
                          Revert Changes
                        </button>
                      )}
                    </div>
                    
                    {showConfirmModal && (
                      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
                        <div style={{ background: '#fff', padding: '32px', borderRadius: '16px', maxWidth: '400px', width: '100%', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
                          <h3 style={{ margin: '0 0 16px 0', color: '#1A435A', fontSize: '18px' }}>Unsaved Changes</h3>
                          <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '24px', lineHeight: '1.6' }}>You have unsaved changes to your profile. Are you sure you want to revert them? This action cannot be undone.</p>
                          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                            <button className="btn-secondary-light" onClick={() => setShowConfirmModal(false)}>Cancel</button>
                            <button className="btn-primary" style={{ background: '#ef4444', border: 'none' }} onClick={confirmRevert}>Revert</button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeSection === 'Accessibility' && (
                  <div className="settings-content settings-content--profile">
                    <h2 style={{ fontSize: '16px', fontWeight: 600, color: '#1A435A', margin: '0 0 4px 0' }}>Accessibility Settings</h2>
                    <p style={{ color: '#64748b', fontSize: '13px', margin: '0 0 20px 0' }}>
                      Configure display and navigation helper options to fit your preference.
                    </p>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingLeft: '20px' }}>
                      {/* Contrast Setting */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                        <div>
                          <strong style={{ fontSize: '14px', color: '#1A435A' }}>High Contrast Mode</strong>
                          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Increase contrast of text and borders for readability.</div>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={highContrast}
                          onChange={(e) => setHighContrast(e.target.checked)}
                          style={{ width: '18px', height: '18px', cursor: 'pointer' }} 
                        />
                      </div>

                      {/* Font Size Setting */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                        <div>
                          <strong style={{ fontSize: '14px', color: '#1A435A' }}>Text Scaling</strong>
                          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Scales font sizes across dashboard containers.</div>
                        </div>
                        <select 
                          className="form-input" 
                          value={textScale}
                          onChange={(e) => setTextScale(e.target.value)}
                          style={{ width: '140px', padding: '4px 8px', fontSize: '13px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                        >
                          <option value="normal">Normal (100%)</option>
                          <option value="large">Large (115%)</option>
                          <option value="xlarge">Extra Large (130%)</option>
                        </select>
                      </div>

                      {/* Animations Setting */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                        <div>
                          <strong style={{ fontSize: '14px', color: '#1A435A' }}>Reduce Motion</strong>
                          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Disables translation transitions and page micro-animations.</div>
                        </div>
                        <input 
                          type="checkbox" 
                          checked={reduceMotion}
                          onChange={(e) => setReduceMotion(e.target.checked)}
                          style={{ width: '18px', height: '18px', cursor: 'pointer' }} 
                        />
                      </div>
                    </div>

                    <button className="btn-primary mt-24 settings-save-button" onClick={handleSaveAccessibility}>
                      Save Preferences
                    </button>
                  </div>
                )}

                {activeSection === 'Audit Tools' && (isAdminRole(userRole) || userRole === 'auditor' || userPermissions?.pages?.includes('audit_tools')) && (
                  <div className="settings-content settings-content--profile" style={{ width: '100%' }}>
                    <AuditToolsPage {...props} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
      <SubmissionLoadingOverlay isOpen={saving} message="Saving settings changes..." />
    </div>
  )
}
