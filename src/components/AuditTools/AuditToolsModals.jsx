import { LoaderCircle, BookOpen, Paperclip, CheckCircle, Users, Sparkles, Check } from 'lucide-react'
import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../utils/supabase'

const formatTextWithLists = (text) => {
  if (!text) return text;
  // Format items like " a)", " 1)" etc. to be on a new line and indented
  return text.replace(/(?:\s+)([a-z0-9]{1,2}\))/g, '\n  $1');
}

export function AuditChecklistSection({
  activeRun,
  error,
  success,
  activeClauses,
  resultsMap,
  setResultsMap,
  savingProgress,
  handleSaveResults,
  handleGoBack,
  updateClauseField,
  setActiveRun,
  fetchData,
  linkedCarsMap,
  handleRemoveCarLink,
  onSelectCar,
  collaborators = [],
  activeEditing = {},
  remoteFlashMap = {},
  saveStatus = 'saved',
  recentActivity = '',
  broadcastClauseChange,
  broadcastFieldFocus,
  broadcastFieldBlur,
  currentAuditorProfile
}) {
  const [currentPage, setCurrentPage] = useState(1)
  const [searchClause, setSearchClause] = useState('')
  const [jumpPage, setJumpPage] = useState('')
  const itemsPerPage = 5
  
  const filteredClauses = activeClauses.filter(clause => {
    if (!searchClause) return true
    const searchLower = searchClause.toLowerCase()
    return (
      (clause.clause_number && clause.clause_number.toString().toLowerCase().includes(searchLower)) ||
      (clause.title && clause.title.toLowerCase().includes(searchLower)) ||
      (clause.requirement && clause.requirement.toLowerCase().includes(searchLower))
    )
  })

  const totalPages = Math.ceil(filteredClauses.length / itemsPerPage) || 1
  const paginatedClauses = filteredClauses.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const [uploadingFiles, setUploadingFiles] = useState({})

  const handleFileUpload = async (e, clauseId) => {
    const file = e.target.files[0]
    if (!file) return

    setUploadingFiles(prev => ({ ...prev, [clauseId]: true }))
    try {
      const fileExt = file.name.split('.').pop()
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`
      const filePath = `${activeRun.id}/${fileName}`

      const { data, error } = await supabase.storage
        .from('audit-evidence')
        .upload(filePath, file, { cacheControl: '31536000', upsert: false })

      if (error) throw error

      const { data: urlData } = supabase.storage
        .from('audit-evidence')
        .getPublicUrl(filePath)

      if (updateClauseField) {
        updateClauseField(clauseId, 'attachment_url', urlData.publicUrl)
      } else {
        setResultsMap(prev => ({
          ...prev,
          [clauseId]: { ...(prev[clauseId] || { status: 'na', evidence: '', notes: '' }), attachment_url: urlData.publicUrl }
        }))
        if (broadcastClauseChange) {
          broadcastClauseChange(clauseId, 'attachment_url', urlData.publicUrl)
        }
      }
    } catch (err) {
      console.error('Upload error:', err)
      alert('Failed to upload file. Please try again.')
    } finally {
      setUploadingFiles(prev => ({ ...prev, [clauseId]: false }))
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header Info with Google Docs Style Collaboration Bar */}
      <div className="iso-card" style={{ marginBottom: '24px', padding: '16px 20px', background: '#fff', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h3 style={{ margin: '0 0 4px 0', fontSize: '18px', color: '#1A435A' }}>
              Audit Checklist: {activeRun?.template_name || activeRun?.audit_schedules?.audit_checklist_templates?.title || activeRun?.title || 'Standard Checklist'}
            </h3>
            <span style={{ fontSize: '13px', color: '#64748b' }}>
              Standard: {activeRun?.standard_name || (activeRun?.audit_schedules?.iso_standards ? `${activeRun.audit_schedules.iso_standards.name}${activeRun.audit_schedules.iso_standards.version ? ` (${activeRun.audit_schedules.iso_standards.version})` : ''}` : 'N/A')}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            {/* Search Clause */}
            <input 
              type="text" 
              placeholder="Search clause..." 
              value={searchClause}
              onChange={(e) => {
                setSearchClause(e.target.value)
                setCurrentPage(1)
              }}
              style={{ 
                padding: '6px 12px', 
                border: '1px solid #cbd5e1', 
                borderRadius: '6px', 
                fontSize: '14px', 
                outline: 'none',
                width: '200px'
              }}
            />

            {/* Jump to Page */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '14px', color: '#475569' }}>Page:</span>
              <input 
                type="number" 
                min="1" 
                max={totalPages}
                value={jumpPage}
                onChange={(e) => setJumpPage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const p = parseInt(jumpPage)
                    if (p >= 1 && p <= totalPages) {
                      setCurrentPage(p)
                      setJumpPage('') // Clear after jump
                    }
                  }
                }}
                onBlur={() => {
                  const p = parseInt(jumpPage)
                  if (p >= 1 && p <= totalPages) {
                    setCurrentPage(p)
                  }
                  setJumpPage('') // Clear when unfocused
                }}
                placeholder={currentPage.toString()}
                style={{ 
                  width: '60px', 
                  padding: '6px', 
                  border: '1px solid #cbd5e1', 
                  borderRadius: '6px', 
                  fontSize: '14px', 
                  outline: 'none',
                  textAlign: 'center'
                }}
              />
              <span style={{ fontSize: '14px', color: '#94a3b8' }}>/ {totalPages}</span>
            </div>

            <button
              className="btn-add-action"
              style={{ background: '#ffffff', color: '#475569', border: '1px solid #cbd5e1', boxShadow: '0 1px 2px rgba(0,0,0,0.05)', fontSize: '14px', padding: '6px 14px' }}
              disabled={savingProgress}
              onClick={() => {
                if (handleGoBack) {
                  handleGoBack()
                } else {
                  setActiveRun(null)
                  fetchData()
                }
              }}
            >
              {savingProgress ? 'Saving...' : 'Go Back'}
            </button>
          </div>
        </div>

        {/* Real-Time Google Docs Collaboration Bar */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderTop: '1px solid #f1f5f9',
          paddingTop: '12px',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          {/* Active Collaborators */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Users size={16} style={{ color: '#0284c7' }} />
              <span style={{ fontSize: '12.5px', fontWeight: '600', color: '#334155' }}>
                Co-Auditors:
              </span>
            </div>

            {collaborators.length === 0 ? (
              <span style={{ fontSize: '12px', color: '#94a3b8' }}>Connecting to collaboration room...</span>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div className="collaborator-avatar-stack">
                  {collaborators.map((c, i) => (
                    <div
                      key={c.id || i}
                      className="collaborator-avatar-item"
                      style={{ background: c.color }}
                      title={`${c.name} (${c.role || 'Auditor'})${c.isSelf ? ' - You' : ''}`}
                    >
                      {(c.name || 'A').substring(0, 1).toUpperCase()}
                    </div>
                  ))}
                </div>
                <span style={{
                  fontSize: '11.5px',
                  fontWeight: '600',
                  color: '#0369a1',
                  background: 'rgba(2, 132, 199, 0.08)',
                  padding: '3px 8px',
                  borderRadius: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}>
                  <span className="live-pulse-dot" style={{ width: '6px', height: '6px' }} />
                  {collaborators.length} online
                </span>
              </div>
            )}
          </div>

          {/* Sync Status & Activity Feed Ticker */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {recentActivity && (
              <div className="co-activity-ticker" title={recentActivity}>
                <span>⚡ {recentActivity}</span>
              </div>
            )}

            <div
              className={`cloud-sync-pill ${saveStatus === 'saving' ? 'is-saving' : saveStatus === 'synced' ? 'is-synced' : 'is-saved'}`}
              style={
                saveStatus === 'error'
                  ? { background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }
                  : saveStatus === 'unsaved'
                    ? { background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }
                    : undefined
              }
            >
              {saveStatus === 'saving' ? (
                <>
                  <LoaderCircle size={13} className="spin" />
                  <span>Saving changes...</span>
                </>
              ) : saveStatus === 'unsaved' ? (
                <>
                  <LoaderCircle size={13} className="spin" />
                  <span>Unsaved changes...</span>
                </>
              ) : saveStatus === 'error' ? (
                <>
                  <span>Save failed — click Save Progress</span>
                </>
              ) : saveStatus === 'synced' ? (
                <>
                  <Sparkles size={13} />
                  <span>Synced with co-auditors</span>
                </>
              ) : (
                <>
                  <Check size={13} />
                  <span>Saved to cloud</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="iso-inline-message iso-inline-message--error" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '24px', width: '100%', overflowX: 'auto' }}>
        {activeClauses.length === 0 ? (
          <p style={{ color: '#64748b', textAlign: 'center' }}>No clauses found for this ISO standard. Please add clauses first.</p>
        ) : (
          <div className="iso-table-wrap" style={{ overflowX: 'auto' }}>
            <table className="iso-table" style={{ tableLayout: 'fixed', width: '100%', minWidth: '1000px' }}>
              <thead>
                <tr>
                  <th style={{ width: '12%' }}>Clause</th>
                  <th style={{ width: '30%' }}>What To Look for and how?</th>
                  <th style={{ width: '25%' }}>Evidence / Observation</th>
                  <th style={{ width: '19%' }}>Findings</th>
                  <th style={{ width: '14%' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {paginatedClauses.map(clause => {
                  const resultKey = clause.result_id || clause.id
                  const clauseKey = clause.clause_id || clause.id
                  const answer = resultsMap[resultKey] || { status: 'na', evidence: '', notes: '' }
                  return (
                    <tr key={resultKey}>
                      <td className="valign-top" style={{ paddingRight: '16px' }}>
                        <strong style={{ color: '#0891b2', display: 'block', marginBottom: '6px', fontSize: '14px' }}>Clause {clause.clause_number}</strong>
                        <span style={{ fontSize: '13.5px', color: '#334155', fontWeight: '500', display: 'block', wordBreak: 'break-word' }}>{clause.title}</span>
                      </td>
                      <td className="valign-top" style={{ fontSize: '13.5px', paddingRight: '20px', wordBreak: 'break-word', whiteSpace: 'normal', lineHeight: '1.5' }}>
                        {clause.requirement && (
                          <div style={{ marginBottom: '12px' }}>
                            <strong style={{ color: '#1A435A' }}>Requirement:</strong><br/>
                            <span style={{ color: '#334155', whiteSpace: 'pre-wrap', display: 'block', textAlign: 'justify' }}>{formatTextWithLists(clause.requirement)}</span>
                          </div>
                        )}
                        {clause.what_to_look_for && (
                          <div style={{ color: '#64748b' }}>
                            <strong style={{ color: '#475569' }}>Guide:</strong><br/>
                            <span style={{ whiteSpace: 'pre-wrap', display: 'block', textAlign: 'justify' }}>{formatTextWithLists(clause.what_to_look_for)}</span>
                          </div>
                        )}
                      </td>
                      <td className="valign-top" style={{ paddingRight: '16px' }}>
                        {/* Google Docs active editor presence indicator */}
                        {activeEditing[resultKey]?.evidence && (
                          <div className="co-editor-badge" style={{
                            color: activeEditing[resultKey].evidence.color || '#2563eb',
                            background: `${activeEditing[resultKey].evidence.color || '#2563eb'}18`,
                            border: `1px solid ${activeEditing[resultKey].evidence.color || '#2563eb'}40`
                          }}>
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: activeEditing[resultKey].evidence.color || '#2563eb' }} />
                            {activeEditing[resultKey].evidence.name} is typing...
                          </div>
                        )}
                        <textarea
                          className={`input-field ${remoteFlashMap[resultKey]?.evidence ? 'remote-updated-flash' : ''}`}
                          rows={4}
                          placeholder="Enter evidence..."
                          value={answer.evidence || ''}
                          onChange={(e) => {
                            const val = e.target.value
                            if (updateClauseField) {
                              updateClauseField(resultKey, 'evidence', val)
                            } else {
                              setResultsMap(prev => ({
                                ...prev,
                                [resultKey]: { ...(prev[resultKey] || answer), evidence: val }
                              }))
                              if (broadcastClauseChange) {
                                broadcastClauseChange(resultKey, 'evidence', val)
                              }
                            }
                          }}
                          onFocus={() => {
                            if (broadcastFieldFocus) broadcastFieldFocus(resultKey, 'evidence')
                          }}
                          onBlur={() => {
                            if (broadcastFieldBlur) broadcastFieldBlur(resultKey, 'evidence')
                          }}
                          style={{
                            display: 'block',
                            margin: 0,
                            marginBottom: '10px',
                            width: '100%',
                            resize: 'vertical',
                            minHeight: '80px',
                            borderRadius: '8px',
                            borderColor: activeEditing[resultKey]?.evidence ? activeEditing[resultKey].evidence.color : undefined,
                            boxShadow: activeEditing[resultKey]?.evidence ? `0 0 0 1px ${activeEditing[resultKey].evidence.color}40` : undefined
                          }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <label style={{
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '12px',
                            fontWeight: '500',
                            color: '#0891b2',
                            background: 'rgba(8, 145, 178, 0.1)',
                            border: '1px solid rgba(8, 145, 178, 0.2)',
                            padding: '6px 10px',
                            borderRadius: '6px',
                            transition: 'all 0.2s'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.background = 'rgba(8, 145, 178, 0.15)'}
                          onMouseOut={(e) => e.currentTarget.style.background = 'rgba(8, 145, 178, 0.1)'}
                          >
                            {uploadingFiles[resultKey] ? <LoaderCircle size={14} className="spin" /> : <Paperclip size={14} />}
                            {uploadingFiles[resultKey] ? 'Uploading...' : 'Attach File'}
                            <input
                              type="file"
                              style={{ display: 'none' }}
                              onChange={(e) => handleFileUpload(e, resultKey)}
                            />
                          </label>
                          {answer.attachment_url && (
                            <a href={answer.attachment_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <CheckCircle size={14} /> View File
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="valign-top" style={{ paddingRight: '16px' }}>
                        {/* Google Docs active editor presence indicator */}
                        {activeEditing[resultKey]?.notes && (
                          <div className="co-editor-badge" style={{
                            color: activeEditing[resultKey].notes.color || '#2563eb',
                            background: `${activeEditing[resultKey].notes.color || '#2563eb'}18`,
                            border: `1px solid ${activeEditing[resultKey].notes.color || '#2563eb'}40`
                          }}>
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: activeEditing[resultKey].notes.color || '#2563eb' }} />
                            {activeEditing[resultKey].notes.name} is editing...
                          </div>
                        )}
                        <textarea
                          className={`input-field ${remoteFlashMap[resultKey]?.notes ? 'remote-updated-flash' : ''}`}
                          rows={4}
                          placeholder="Enter findings / CAR notes..."
                          value={answer.notes || ''}
                          onChange={(e) => {
                            const val = e.target.value
                            if (updateClauseField) {
                              updateClauseField(resultKey, 'notes', val)
                            } else {
                              setResultsMap(prev => ({
                                ...prev,
                                [resultKey]: { ...(prev[resultKey] || answer), notes: val }
                              }))
                              if (broadcastClauseChange) {
                                broadcastClauseChange(resultKey, 'notes', val)
                              }
                            }
                          }}
                          onFocus={() => {
                            if (broadcastFieldFocus) broadcastFieldFocus(resultKey, 'notes')
                          }}
                          onBlur={() => {
                            if (broadcastFieldBlur) broadcastFieldBlur(resultKey, 'notes')
                          }}
                          style={{
                            display: 'block',
                            margin: 0,
                            marginBottom: '10px',
                            width: '100%',
                            resize: 'vertical',
                            minHeight: '80px',
                            borderRadius: '8px',
                            borderColor: activeEditing[resultKey]?.notes ? activeEditing[resultKey].notes.color : undefined,
                            boxShadow: activeEditing[resultKey]?.notes ? `0 0 0 1px ${activeEditing[resultKey].notes.color}40` : undefined
                          }}
                        />
                        {/* Linked CARs display */}
                        {linkedCarsMap && linkedCarsMap[clauseKey]?.length > 0 && (
                          <div style={{ fontSize: '11px', color: '#f59e0b', fontWeight: 'bold' }}>
                            Linked CARs: {linkedCarsMap[clauseKey].map(car => car.reference_no).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="valign-top">
                        <select
                          className={remoteFlashMap[resultKey]?.status ? 'remote-updated-flash' : ''}
                          value={answer.status || 'na'}
                          onChange={(e) => {
                            const val = e.target.value
                            if (updateClauseField) {
                              updateClauseField(resultKey, 'status', val)
                            } else {
                              setResultsMap(prev => ({
                                ...prev,
                                [resultKey]: { ...(prev[resultKey] || answer), status: val }
                              }))
                              if (broadcastClauseChange) {
                                broadcastClauseChange(resultKey, 'status', val)
                              }
                            }
                          }}
                          style={{
                            display: 'block',
                            fontFamily: 'inherit',
                            fontSize: '14px',
                            fontWeight: '600',
                            padding: '8px 32px 8px 12px',
                            width: '100%',
                            appearance: 'none',
                            WebkitAppearance: 'none',
                            MozAppearance: 'none',
                            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`,
                            backgroundRepeat: 'no-repeat',
                            backgroundPosition: 'right 12px center',
                            backgroundSize: '16px',
                            borderRadius: '8px',
                            border: '1px solid',
                            outline: 'none',
                            backgroundColor: answer.status === 'compliant' ? '#f0fdf4' : 
                                             answer.status === 'major_nc' ? '#fef2f2' : 
                                             answer.status === 'minor_nc' ? '#fffbeb' : 
                                             answer.status === 'ofi' ? '#eff6ff' : '#f8fafc',
                            borderColor: answer.status === 'compliant' ? '#bbf7d0' : 
                                         answer.status === 'major_nc' ? '#fecaca' : 
                                         answer.status === 'minor_nc' ? '#fde68a' : 
                                         answer.status === 'ofi' ? '#bfdbfe' : '#cbd5e1',
                            color: answer.status === 'compliant' ? '#16a34a' : 
                                   answer.status === 'major_nc' ? '#dc2626' : 
                                   answer.status === 'minor_nc' ? '#d97706' : 
                                   answer.status === 'ofi' ? '#2563eb' : '#64748b'
                          }}
                        >
                          <option value="compliant" style={{ background: '#ffffff', color: '#1A435A', fontWeight: '500' }}>Compliant</option>
                          <option value="ofi" style={{ background: '#ffffff', color: '#1A435A', fontWeight: '500' }}>OFI</option>
                          <option value="minor_nc" style={{ background: '#ffffff', color: '#1A435A', fontWeight: '500' }}>Minor NC</option>
                          <option value="major_nc" style={{ background: '#ffffff', color: '#1A435A', fontWeight: '500' }}>Major NC</option>
                          <option value="na" style={{ background: '#ffffff', color: '#1A435A', fontWeight: '500' }}>N/A</option>
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #cbd5e1', paddingTop: '16px', width: '100%', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            className="sidebar-button"
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            Previous
          </button>
          <span style={{ fontSize: '13px', color: '#64748b' }}>
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            className="sidebar-button"
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            style={{ padding: '6px 12px', fontSize: '12px' }}
          >
            Next
          </button>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            type="button"
            className="sidebar-button"
            onClick={() => handleSaveResults(false)}
            disabled={savingProgress || activeClauses.length === 0}
          >
            {savingProgress ? 'Saving...' : 'Save Progress'}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => handleSaveResults(true)}
            disabled={savingProgress || activeClauses.length === 0}
          >
            {savingProgress ? 'Completing...' : 'Complete Audit'}
          </button>
        </div>
      </div>
    </div>
  )
}


export function AuditRunDetailsModal({
  isDetailsModalOpen,
  selectedRunDetails,
  setIsDetailsModalOpen,
  loadingRunDetails,
  runClauses,
  runResults,
  handlePrintReport
}) {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 992);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 992);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!isDetailsModalOpen || !selectedRunDetails) return null

  return createPortal(
    <>
      <div 
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100%',
          height: '100%',
          background: 'rgba(15, 23, 42, 0.4)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999, // Super high z-index to stay above everything
          padding: '20px',
          boxSizing: 'border-box'
        }}
        onClick={() => setIsDetailsModalOpen(false)}
      >
        <div 
          className="modal-card audit-run-details-card"
          style={{
            position: 'relative',
            width: '100%',
            maxWidth: '750px',
            maxHeight: '90vh',
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.15)',
            borderRadius: '16px',
            padding: '24px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            margin: 0
          }}
          onClick={(e) => e.stopPropagation()}
        >
        <div className="modal-header audit-run-details-header" style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', color: '#1A435A' }}>
              Audit Details: {selectedRunDetails.title}
            </h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#64748b' }}>
              Standard: {selectedRunDetails.standard_name} | Auditor: {selectedRunDetails.auditor_name}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-button audit-run-details-close"
            onClick={() => setIsDetailsModalOpen(false)}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '18px' }}
          >
            ✕
          </button>
        </div>

      <div style={{ maxHeight: 'calc(90vh - 220px)', overflowY: 'auto', paddingRight: '4px', margin: '16px 0' }}>
        {loadingRunDetails ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
            <LoaderCircle size={24} className="iso-spinner" style={{ margin: '0 auto 8px' }} />
            Loading checklist findings...
          </div>
        ) : runClauses.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#64748b', fontSize: '13.5px' }}>
            No evaluated clauses found.
          </div>
        ) : (
          runClauses.flatMap((clause, clauseIndex) => {
            const matchingResults = runResults.filter(r => r.clause_id === clause.id)
            const rowsToRender = matchingResults.length > 0
              ? matchingResults
              : [{ id: `empty-${clause.id}`, status: 'na', evidence: '', notes: '', requirement: '', what_to_look_for: '' }]

            const statusColors = {
              compliant: { bg: 'rgba(16, 185, 129, 0.1)', text: '#10b981', label: 'Compliant' },
              ofi: { bg: 'rgba(37, 99, 235, 0.1)', text: '#2563eb', label: 'OFI' },
              minor_nc: { bg: 'rgba(245, 158, 11, 0.1)', text: '#d97706', label: 'Minor NC' },
              major_nc: { bg: 'rgba(239, 68, 68, 0.1)', text: '#ef4444', label: 'Major NC' },
              partial: { bg: 'rgba(245, 158, 11, 0.1)', text: '#f59e0b', label: 'Partial' },
              non_compliant: { bg: 'rgba(239, 68, 68, 0.1)', text: '#ef4444', label: 'Non-Compliant' },
              na: { bg: 'rgba(100, 116, 139, 0.1)', text: '#94a3b8', label: 'N/A' }
            }

            return rowsToRender.map((result, rowIdx) => {
              const badge = statusColors[result.status] || statusColors.na
              const isLastCard = clauseIndex === runClauses.length - 1 && rowIdx === rowsToRender.length - 1

              return (
                <div
                  key={`${clause.id}-${result.id || rowIdx}`}
                  style={{
                    padding: '14px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    marginBottom: isLastCard ? 0 : '12px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                    <div>
                      <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#0891b2', marginRight: '8px' }}>
                        Clause {clause.clause_number}{rowsToRender.length > 1 ? ` (Item ${rowIdx + 1})` : ''}
                      </span>
                      <strong style={{ fontSize: '13.5px', color: '#1A435A' }}>
                        {clause.title}
                      </strong>
                    </div>
                    <span style={{ fontSize: '11px', background: badge.bg, color: badge.text, padding: '2px 8px', borderRadius: '4px', fontWeight: 'bold', textTransform: 'uppercase', flexShrink: 0 }}>
                      {badge.label}
                    </span>
                  </div>

                  {result.requirement && (
                    <div style={{ fontSize: '12.5px', color: '#334155', padding: '6px 10px', background: 'rgba(8, 145, 178, 0.05)', borderLeft: '2px solid #0891b2', borderRadius: '0 4px 4px 0', marginTop: '8px' }}>
                      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}><strong>Requirement:</strong> {result.requirement}</p>
                      {result.what_to_look_for && <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#64748b', whiteSpace: 'pre-wrap' }}><strong>What to look for:</strong> {result.what_to_look_for}</p>}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '8px' }}>
                    {result.evidence && (
                      <p style={{ margin: 0, fontSize: '12.5px', color: '#334155', background: '#f1f5f9', padding: '6px 10px', borderRadius: '4px' }}>
                        <span style={{ color: '#475569', fontWeight: 'bold' }}>Evidence: </span>
                        {result.evidence}
                      </p>
                    )}
                    {result.notes && (
                      <p style={{ margin: 0, fontSize: '12.5px', color: '#334155', background: '#f1f5f9', padding: '6px 10px', borderRadius: '4px' }}>
                        <span style={{ color: '#475569', fontWeight: 'bold' }}>Findings Notes: </span>
                        {result.notes}
                      </p>
                    )}
                    {rowIdx === 0 && clause.linked_cars && clause.linked_cars.length > 0 && (
                      <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 'bold', textTransform: 'uppercase', flexShrink: 0 }}>Linked CARs:</span>
                        {clause.linked_cars.map(car => (
                          <div 
                            key={car.id} 
                            style={{ 
                              display: 'inline-flex', 
                              alignItems: 'center', 
                              background: '#fffbeb', 
                              border: '1px solid #fde68a', 
                              padding: '2px 8px', 
                              borderRadius: '12px', 
                              fontSize: '11px', 
                              color: '#b45309', 
                              gap: '6px' 
                            }}
                          >
                            <BookOpen size={10} />
                            {car.reference_no || car.title || `CAR-${car.id}`} ({car.status})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          })
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: '8px 16px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', border: '1px solid rgba(239, 68, 68, 0.25)', background: 'rgba(239, 68, 68, 0.08)', color: '#dc2626', borderRadius: '6px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' }}
            onClick={() => handlePrintReport(selectedRunDetails)}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-download"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
            PDF Report
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: '8px 16px', fontSize: '13px' }}
            onClick={() => setIsDetailsModalOpen(false)}
          >
            Close
          </button>
        </div>
      </div>
    </div>
    </>,
    document.body
  )
}
