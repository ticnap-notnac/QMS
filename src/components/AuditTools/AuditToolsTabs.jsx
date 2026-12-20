import { useState, useEffect, useMemo, useRef } from 'react'
import { BookOpen, LoaderCircle, Calendar, Plus, CheckCircle, Clock, Trash2, Filter, Search, Users } from 'lucide-react'
import SearchableDropdown from '../Forms/SearchableDropdown'
import ConfirmDialog from '../Modals/ConfirmDialog'

function getSourceBadge(source) {
  const s = String(source || 'SYSTEM').toUpperCase()
  let bg = '#f1f5f9'
  let color = '#475569'
  let border = '#cbd5e1'
  if (s === 'AUTH') {
    bg = 'rgba(14, 165, 233, 0.1)'
    color = '#0284c7'
    border = 'rgba(14, 165, 233, 0.3)'
  } else if (s === 'DOCUMENTS' || s === 'DCC') {
    bg = 'rgba(16, 185, 129, 0.1)'
    color = '#059669'
    border = 'rgba(16, 185, 129, 0.3)'
  } else if (s === 'AUDIT') {
    bg = 'rgba(139, 92, 246, 0.1)'
    color = '#7c3aed'
    border = 'rgba(139, 92, 246, 0.3)'
  } else if (s === 'REPORTS') {
    bg = 'rgba(245, 158, 11, 0.1)'
    color = '#d97706'
    border = 'rgba(245, 158, 11, 0.3)'
  }
  return (
    <span style={{
      fontSize: '11px',
      background: bg,
      color: color,
      border: `1px solid ${border}`,
      padding: '2px 8px',
      borderRadius: '12px',
      fontWeight: '700',
      letterSpacing: '0.4px',
      display: 'inline-block'
    }}>
      {s}
    </span>
  )
}

function formatActionTitle(action) {
  if (typeof action !== 'string') return JSON.stringify(action)
  const map = {
    user_login_success: 'User Login',
    user_logout_success: 'User Logout',
    user_login_failure: 'Login Failed',
    user_update: 'Update User',
    role_update: 'Update Role',
    CREATE_ISO_STANDARD: 'Create ISO Standard',
    UPDATE_ISO_STANDARD: 'Update ISO Standard',
    DELETE_ISO_STANDARD: 'Delete ISO Standard',
    create_car: 'Create CAR',
    update_car: 'Update CAR',
    create_qddr: 'Create QDDR',
    update_qddr: 'Update QDDR',
    CREATE_CHECKLIST_TEMPLATE: 'Create Checklist Template',
    UPDATE_CHECKLIST_TEMPLATE: 'Update Checklist Template',
    DELETE_CHECKLIST_TEMPLATE: 'Delete Checklist Template',
    START_AUDIT: 'Start Audit',
    COMPLETE_AUDIT: 'Complete Audit'
  }
  if (map[action]) return map[action]
  return action
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase())
}

function formatLogDetails(log) {
  const details = log.details || log.metadata
  if (!details || (typeof details === 'object' && Object.keys(details).length === 0)) {
    if (log.action === 'user_login_success') return 'Successful login to QMS portal'
    if (log.action === 'user_logout_success') return 'User logged out of session'
    if (log.action === 'user_login_failure') return 'Authentication attempt failed'
    return '—'
  }
  if (typeof details === 'string') return details
  if (details.details) return String(details.details)
  if (log.action === 'user_update') return `Target User: ${details.email || details.user_name || details.id || 'User'}`
  if (log.action === 'role_update') return `Role: ${details.role_name || details.id || 'Role'}`
  if (log.action === 'CREATE_ISO_STANDARD' || log.action === 'UPDATE_ISO_STANDARD') {
    return `Standard: ${details.name || details.title || details.id || 'ISO Standard'}`
  }
  if (details.reference_no) return `Reference No: ${details.reference_no}`
  if (details.title) return `Title: ${details.title}`
  if (details.message) return String(details.message)
  return JSON.stringify(details)
}

export function AuditLogsTab({
  isInsideSettings,
  logsLoading,
  logsError,
  logs,
  logsTotal,
  logsLimit,
  logsPage,
  setLogsPage,
  fetchAuditLogs
}) {
  const [filterSource, setFilterSource] = useState('ALL')
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  
  const totalPages = Math.max(1, Math.ceil(logsTotal / logsLimit))
  
  const filteredLogs = useMemo(() => {
    let result = logs || [];
    if (filterSource !== 'ALL') {
      result = result.filter(log => (log.source || 'system').toUpperCase() === filterSource);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      result = result.filter(log => {
        const action = String(log.action || '').toLowerCase()
        const user = String(log.user_display || log.user_auth_id || '').toLowerCase()
        const source = String(log.source || '').toLowerCase()
        const ip = String(log.ip || '').toLowerCase()
        const details = typeof log.details === 'object' ? JSON.stringify(log.details).toLowerCase() : String(log.details || '').toLowerCase()
        return action.includes(q) || user.includes(q) || source.includes(q) || ip.includes(q) || details.includes(q)
      })
    }
    return result;
  }, [logs, filterSource, searchQuery])

  return (
    <div className="tab-content" style={isInsideSettings ? { marginTop: '20px' } : {}}>
      <div className="settings-container--profile" style={{ minHeight: 'auto', padding: '24px', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
          <div>
            <h3 className="settings-section-title" style={{ marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BookOpen size={20} className="icon-cyan" />
              Audit Activity Logs
              <span style={{ fontSize: '11.5px', background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '12px', fontWeight: '600' }}>
                {logsTotal || filteredLogs.length} events
              </span>
            </h3>
            
            <p style={{ color: '#94a3b8', fontSize: '13.5px', margin: 0, lineHeight: '1.4' }}>
              Track all system actions, checklist updates, corrective actions, and policy reads logged under the Quality Management System.
            </p>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ position: 'relative', width: '220px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search logs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 10px 7px 32px',
                  fontSize: '13px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ position: 'relative' }}>
              <button 
                type="button"
                onClick={() => setIsFilterOpen(!isFilterOpen)}
                className="sidebar-button"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', height: '34px', padding: '0 14px', background: filterSource !== 'ALL' ? '#f0f9ff' : '#ffffff', border: filterSource !== 'ALL' ? '1px solid #0ea5e9' : '1px solid #cbd5e1', color: filterSource !== 'ALL' ? '#0ea5e9' : '#1A435A', borderRadius: '6px', fontWeight: '500', fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s' }}
                title="Filter Audit Logs"
              >
                <Filter size={14} />
                Filter {filterSource !== 'ALL' && `(${filterSource})`}
              </button>
              {isFilterOpen && (
                <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: '8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)', zIndex: 50, minWidth: '150px', padding: '4px' }}>
                  <div style={{ padding: '6px 12px', fontSize: '11px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>Filter by Source</div>
                  <button type="button" onClick={() => { setFilterSource('ALL'); setIsFilterOpen(false); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', background: filterSource === 'ALL' ? '#f1f5f9' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '13px', borderRadius: '4px' }}>All Sources</button>
                  <button type="button" onClick={() => { setFilterSource('AUTH'); setIsFilterOpen(false); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', background: filterSource === 'AUTH' ? '#f1f5f9' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '13px', borderRadius: '4px' }}>Auth</button>
                  <button type="button" onClick={() => { setFilterSource('SYSTEM'); setIsFilterOpen(false); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', background: filterSource === 'SYSTEM' ? '#f1f5f9' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '13px', borderRadius: '4px' }}>System</button>
                  <button type="button" onClick={() => { setFilterSource('DOCUMENTS'); setIsFilterOpen(false); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', background: filterSource === 'DOCUMENTS' ? '#f1f5f9' : 'transparent', border: 'none', cursor: 'pointer', fontSize: '13px', borderRadius: '4px' }}>Documents</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {logsLoading && (
          <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
            <LoaderCircle size={24} className="iso-spinner" style={{ margin: '0 auto 8px' }} />
            Loading audit activity logs...
          </div>
        )}

        {logsError && (
          <div className="iso-inline-message iso-inline-message--error" style={{ marginBottom: '16px' }}>
            {logsError}
          </div>
        )}

        {!logsLoading && !logsError && (
          <>
            <div className="iso-table-wrap" style={{ marginTop: '12px' }}>
              <table className="iso-table audit-logs-table" style={{ width: '100%', tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th style={{ width: '15%' }}>Timestamp</th>
                    <th style={{ width: '18%' }}>User</th>
                    <th style={{ width: '10%', textAlign: 'center' }}>Source</th>
                    <th style={{ width: '18%' }}>Action</th>
                    <th style={{ width: '27%' }}>Details / Context</th>
                    <th style={{ width: '12%', textAlign: 'center' }}>IP Address</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="iso-empty-state">
                        No audit activity logs found.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => {
                      const logDate = new Date(log.created_at)
                      const dateStr = logDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                      const timeStr = logDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                      const userDisplay = log.user_display || log.user_auth_id || 'System'
                      const initials = (userDisplay || 'S')
                        .split(' ')
                        .filter(Boolean)
                        .map(w => w[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase() || 'S'
                      const detailsText = formatLogDetails(log)

                      return (
                        <tr key={log.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                              <span style={{ fontSize: '12.5px', fontWeight: '600', color: '#1A435A' }}>{dateStr}</span>
                              <span style={{ fontSize: '11px', color: '#64748b' }}>{timeStr}</span>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                              <div style={{
                                width: '26px',
                                height: '26px',
                                borderRadius: '50%',
                                background: '#e0f2fe',
                                color: '#0284c7',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '10.5px',
                                fontWeight: '700',
                                flexShrink: 0
                              }}>
                                {initials}
                              </div>
                              <span style={{ fontSize: '13px', fontWeight: '600', color: '#1A435A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={userDisplay}>
                                {userDisplay}
                              </span>
                            </div>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {getSourceBadge(log.source)}
                          </td>
                          <td>
                            <span style={{ fontSize: '12.5px', fontWeight: '600', color: '#0f172a' }}>
                              {formatActionTitle(log.action)}
                            </span>
                          </td>
                          <td style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontSize: '12.5px', color: '#475569' }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={detailsText}>
                              {detailsText}
                            </div>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span style={{
                              fontFamily: 'monospace',
                              fontSize: '11.5px',
                              color: '#475569',
                              background: '#f8fafc',
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid #e2e8f0',
                              display: 'inline-block'
                            }}>
                              {log.ip || '—'}
                            </span>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>

            {logsTotal > logsLimit && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '16px', marginTop: '20px' }}>
                <button
                  type="button"
                  className="sidebar-button"
                  style={{ padding: '6px 12px', fontSize: '12px' }}
                  disabled={logsPage === 0}
                  onClick={() => {
                    const newPage = logsPage - 1
                    setLogsPage(newPage)
                    fetchAuditLogs(newPage)
                  }}
                >
                  Previous
                </button>
                <span style={{ fontSize: '13px', color: '#64748b' }}>
                  {filteredLogs.length === 0 ? 'Page 0 of 0' : `Page ${logsPage + 1} of ${totalPages}`}
                </span>
                <button
                  type="button"
                  className="sidebar-button"
                  style={{ padding: '6px 12px', fontSize: '12px' }}
                  disabled={logsPage >= totalPages - 1}
                  onClick={() => {
                    const newPage = logsPage + 1
                    setLogsPage(newPage)
                    fetchAuditLogs(newPage)
                  }}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function AuditReportsTab({
  isInsideSettings,
  completedRuns,
  loadingReports,
  reportsError,
  fetchRunDetails,
  handlePrintReport
}) {
  const totalGaps = completedRuns.reduce((acc, curr) => acc + curr.minorNcClauses + curr.majorNcClauses + curr.ofiClauses, 0)
  const failedRunsCount = completedRuns.filter(r => r.statusText === 'Failed / Critical').length

  return (
    <div className="tab-content" style={isInsideSettings ? { marginTop: '20px' } : {}}>
      <div className="settings-container--profile" style={{ minHeight: 'auto', padding: '24px', flexDirection: 'column', gap: '20px' }}>
        <div>
          <h3 className="settings-section-title" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BookOpen size={20} className="icon-cyan" />
            Completed Audit Reports
          </h3>
          <p style={{ color: '#64748b', fontSize: '13.5px', marginTop: '-8px', marginBottom: '20px', lineHeight: '1.4' }}>
            View dynamic compliance score cards, read specific clause evaluations, and download print-ready records of completed quality audits.
          </p>
        </div>

        {/* Stats Summary Cards Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', width: '100%', marginBottom: '12px' }}>
          <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>Total Audits</span>
            <span style={{ fontSize: '24px', fontWeight: 'bold', color: '#1A435A' }}>{completedRuns.length}</span>
          </div>
          <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>Critical / Failed Runs</span>
            <span style={{ fontSize: '24px', fontWeight: 'bold', color: '#ef4444' }}>{failedRunsCount}</span>
          </div>
          <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', textTransform: 'uppercase', fontWeight: 'bold' }}>Total Findings Found</span>
            <span style={{ fontSize: '24px', fontWeight: 'bold', color: '#f59e0b' }}>{totalGaps}</span>
          </div>
        </div>

        {loadingReports ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
            <LoaderCircle size={24} className="iso-spinner" style={{ margin: '0 auto 8px' }} />
            Loading completed audit runs...
          </div>
        ) : reportsError ? (
          <div className="iso-inline-message iso-inline-message--error" style={{ width: '100%' }}>
            {reportsError}
          </div>
        ) : completedRuns.length === 0 ? (
          <div style={{ width: '100%', padding: '32px 0', textAlign: 'center', color: '#64748b', border: '1px dashed #cbd5e1', borderRadius: '8px' }}>
            No completed audits found. Complete an active schedule to generate reports here!
          </div>
        ) : (
          <div className="iso-table-wrap" style={{ width: '100%' }}>
            <table className="iso-table">
              <thead>
                <tr>
                  <th style={{ width: '25%' }}>Audit Run</th>
                  <th style={{ width: '20%' }}>ISO Standard</th>
                  <th style={{ width: '20%' }}>Conducted By</th>
                  <th style={{ width: '25%' }} className="text-center">Status / Findings</th>
                  <th style={{ width: '10%' }} className="text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {completedRuns.map(run => (
                  <tr key={run.id}>
                    <td>
                      <strong>{run.title}</strong>
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                        Completed: {new Date(run.completed_at).toLocaleDateString()}
                      </div>
                    </td>
                    <td>{run.standard_name}</td>
                    <td>{run.auditor_name}</td>
                    <td className="text-center">
                      <span 
                        style={{ 
                          fontWeight: 'bold', 
                          color: run.statusText === 'Failed / Critical' ? '#ef4444' : '#10b981',
                          fontSize: '14px',
                          display: 'inline-block',
                          background: run.statusText === 'Failed / Critical' ? '#fef2f2' : '#f0fdf4',
                          padding: '4px 10px',
                          borderRadius: '16px',
                          border: `1px solid ${run.statusText === 'Failed / Critical' ? '#fecaca' : '#bbf7d0'}`,
                          marginBottom: '6px'
                        }}
                      >
                        {run.statusText}
                      </span>
                      <div style={{ fontSize: '11px', color: '#64748b', display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {run.majorNcClauses > 0 && <span style={{ color: '#dc2626', fontWeight: '600' }}>{run.majorNcClauses} Major NC</span>}
                        {run.minorNcClauses > 0 && <span style={{ color: '#d97706', fontWeight: '600' }}>{run.minorNcClauses} Minor NC</span>}
                        {run.ofiClauses > 0 && <span style={{ color: '#2563eb', fontWeight: '600' }}>{run.ofiClauses} OFI</span>}
                        {run.majorNcClauses === 0 && run.minorNcClauses === 0 && run.ofiClauses === 0 && <span>No findings</span>}
                      </div>
                    </td>
                    <td className="text-center">
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '6px 10px', fontSize: '12px' }}
                          onClick={() => fetchRunDetails(run)}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', height: '28px', border: '1px solid rgba(239, 68, 68, 0.25)', background: 'rgba(239, 68, 68, 0.08)', color: '#dc2626', borderRadius: '6px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s' }}
                          onClick={() => handlePrintReport(run)}
                          title="Download PDF"
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-download"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                            PDF
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export function AuditSchedulesTab({
  isInsideSettings,
  handleScheduleSubmit,
  title,
  setTitle,
  standardId,
  setStandardId,
  standards,
  scheduledDate,
  setScheduledDate,
  auditorId,
  setAuditorId,
  auditors,
  error,
  success,
  saving,
  loading,
  schedules,
  handleStartAudit,
  handleDeleteSchedule,
  confirmDeleteScheduleDialogProps,
  templateId,
  setTemplateId,
  templates,
  activeAuditorsBySchedule = {},
  progressBySchedule = {}
}) {
  const auditorOptions = useMemo(() => {
    const seen = new Set()
    return auditors
      .filter(aud => String(aud.status || 'ACTIVE').toUpperCase() === 'ACTIVE')
      .map(aud => {
        const id = aud.auth_id || aud.id
        const role = aud.roles?.role_name || 'Auditor'
        const name = `${aud.first_name || ''} ${aud.last_name || ''}`.trim()
        return {
          id,
          label: `${name} (${role})`
        }
      })
      .filter(opt => {
        const norm = opt.label.trim().toLowerCase()
        if (seen.has(norm)) return false
        seen.add(norm)
        return true
      })
  }, [auditors])

  const [auditorSearchValue, setAuditorSearchValue] = useState('')

  const filteredTemplates = useMemo(() => {
    if (!standardId) return []
    return templates.filter(t => String(t.standard_id) === String(standardId))
  }, [templates, standardId])

  useEffect(() => {
    if (!auditorId) {
      setAuditorSearchValue('')
      return
    }
    const found = auditorOptions.find(opt => opt.id === auditorId)
    if (found) {
      setAuditorSearchValue(found.label)
    }
  }, [auditorId, auditorOptions])

  // Clear template selection if standard changes
  useEffect(() => {
    setTemplateId('')
  }, [standardId, setTemplateId])

  return (
    <div className="tab-content" style={isInsideSettings ? { marginTop: '20px' } : {}}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '32px' }}>
        
        {/* Creation Form */}
        <div className="settings-container--profile" style={{ minHeight: 'auto', padding: '24px', flexDirection: 'column' }}>
          <h3 className="settings-section-title" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Plus size={20} className="icon-cyan" />
            Create Audit Schedule
          </h3>

          <form onSubmit={handleScheduleSubmit} className="iso-form" style={{ width: '100%' }}>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="audit-title">Audit Title</label>
                <input
                  id="audit-title"
                  type="text"
                  placeholder="e.g., Q2 Internal Quality Audit"
                  className="form-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="standard-select">ISO Standard</label>
                <select
                  id="standard-select"
                  className="form-input"
                  value={standardId}
                  onChange={(e) => setStandardId(e.target.value)}
                >
                  <option value="">Select a standard...</option>
                  {standards.map(std => (
                    <option key={std.id} value={std.id}>
                      {std.name} ({std.version})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="template-select">Checklist Template (Optional)</label>
                <select
                  id="template-select"
                  className="form-input"
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  disabled={!standardId}
                >
                  <option value="">Select template...</option>
                  {filteredTemplates.map(temp => (
                    <option key={temp.id} value={temp.id}>
                      {temp.title} ({temp.audit_checklist_items?.length || 0} items)
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="schedule-date">Scheduled Date</label>
                <input
                  id="schedule-date"
                  type="date"
                  className="form-input"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  min={new Date().toISOString().split('T')[0]}
                  max="9999-12-31"
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <SearchableDropdown
                  label="Lead Auditor"
                  value={auditorSearchValue}
                  onValueChange={(val) => {
                    setAuditorSearchValue(val)
                    if (!String(val || '').trim()) {
                      setAuditorId('')
                    }
                  }}
                  options={auditorOptions}
                  placeholder="Search and select lead auditor..."
                  onSelectOption={(option) => {
                    setAuditorId(option.id)
                  }}
                />
              </div>
              <div className="form-group"></div>
            </div>

            <div className="iso-actions-row" style={{ marginTop: '8px' }}>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? (
                  <>
                    <LoaderCircle size={16} className="iso-spinner" style={{ marginRight: '8px', display: 'inline' }} />
                    Saving...
                  </>
                ) : 'Save Schedule'}
              </button>
            </div>
          </form>
        </div>

        {/* Schedules List */}
        <div className="settings-container--profile" style={{ minHeight: 'auto', padding: '24px', flexDirection: 'column' }}>
          <h3 className="settings-section-title" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Calendar size={20} className="icon-cyan" />
            Scheduled Audits
          </h3>

          <div className="iso-table-wrap">
            <table className="iso-table">
              <thead>
                <tr>
                  <th style={{ width: '25%' }}>Audit Title / Template</th>
                  <th style={{ width: '20%' }}>ISO Standard</th>
                  <th style={{ width: '20%' }}>Lead Auditor</th>
                  <th style={{ width: '15%' }}>Date</th>
                  <th style={{ width: '10%' }} className="text-center">Status</th>
                  <th style={{ width: '10%' }} className="text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="iso-empty-state">
                      <LoaderCircle size={24} className="iso-spinner" style={{ margin: '0 auto 8px' }} />
                      Loading schedules...
                    </td>
                  </tr>
                ) : schedules.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="iso-empty-state">
                      No audits scheduled yet. Create one above!
                    </td>
                  </tr>
                ) : (
                  schedules.map(sched => {
                    const activeAuditors = activeAuditorsBySchedule[sched.id] || []
                    const progress = progressBySchedule[sched.id] || null
                    const isInProgress = sched.status === 'in_progress' || activeAuditors.length > 0

                    return (
                      <tr key={sched.id}>
                        <td>
                          <strong>{sched.title}</strong>
                          {sched.template_name && (
                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                              Template: {sched.template_name}
                            </div>
                          )}
                          
                          {/* Real-time Collaborators / Activity on Schedule */}
                          {isInProgress && activeAuditors.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
                              <div className="collaborator-avatar-stack">
                                {activeAuditors.slice(0, 3).map((aud, idx) => (
                                  <div
                                    key={aud.id || idx}
                                    className="collaborator-avatar-item"
                                    style={{
                                      background: aud.color || '#0284c7',
                                      width: '22px',
                                      height: '22px',
                                      fontSize: '10px'
                                    }}
                                    title={`${aud.name} (Currently auditing)`}
                                  >
                                    {(aud.name || 'A').substring(0, 1).toUpperCase()}
                                  </div>
                                ))}
                              </div>
                              <span style={{ fontSize: '11px', color: '#0284c7', fontWeight: '600' }}>
                                {activeAuditors.length === 1
                                  ? `${activeAuditors[0].name} co-auditing`
                                  : `${activeAuditors.length} auditors active now`}
                              </span>
                            </div>
                          )}

                          {/* Live evaluation progress */}
                          {isInProgress && progress && progress.total > 0 && (
                            <div style={{ marginTop: '6px', width: '180px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', marginBottom: '3px' }}>
                                <span>Evaluated: {progress.evaluated}/{progress.total}</span>
                                <span style={{ fontWeight: '600', color: '#0284c7' }}>{progress.percent}%</span>
                              </div>
                              <div style={{ width: '100%', height: '5px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                                <div style={{ width: `${progress.percent}%`, height: '100%', background: 'linear-gradient(90deg, #0284c7, #06b6d4)', transition: 'width 0.4s ease' }} />
                              </div>
                            </div>
                          )}
                        </td>
                        <td>{sched.standard_name}</td>
                        <td>{sched.auditor_name}</td>
                        <td>{sched.scheduled_date}</td>
                        <td className="text-center">
                          {sched.status === 'completed' ? (
                            <span className="iso-status-pill is-active" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <CheckCircle size={12} />
                              Completed
                            </span>
                          ) : isInProgress ? (
                            <span className="iso-status-pill" style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              background: 'rgba(2, 132, 199, 0.1)',
                              color: '#0284c7',
                              border: '1px solid rgba(2, 132, 199, 0.3)',
                              fontWeight: '600'
                            }}>
                              <span className="live-pulse-dot" />
                              In Progress
                            </span>
                          ) : (
                            <span className="iso-status-pill is-inactive" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Clock size={12} />
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="text-center">
                          {sched.status !== 'completed' && (
                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                              <button
                                type="button"
                                className="btn-primary"
                                style={{
                                  padding: '6px 12px',
                                  fontSize: '12px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  background: isInProgress ? 'linear-gradient(135deg, #0284c7, #0891b2)' : undefined,
                                  boxShadow: isInProgress ? '0 2px 4px rgba(2, 132, 199, 0.25)' : undefined
                                }}
                                onClick={() => handleStartAudit(sched)}
                                title={isInProgress ? 'Collaborate on this live audit' : 'Start Audit'}
                              >
                                {isInProgress && <Users size={13} />}
                                {isInProgress ? 'Collaborate' : 'Start Run'}
                              </button>
                              <button
                                type="button"
                                className="sidebar-button"
                                style={{ padding: '6px 10px', fontSize: '12px', color: '#ef4444' }}
                                onClick={() => handleDeleteSchedule(sched.id)}
                                title="Delete Schedule"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <ConfirmDialog {...confirmDeleteScheduleDialogProps} />
      </div>
    </div>
  )
}

export function AuditTemplatesTab({
  isInsideSettings,
  templates,
  templatesLoading,
  standards,
  fetchClausesForStandard,
  handleCreateTemplate,
  handleUpdateTemplate,
  handleDeleteTemplate,
  error,
  setError,
  success,
  setSuccess,
  saving
}) {
  const [showForm, setShowForm] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState(null)
  
  const [formTitle, setFormTitle] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formStandardId, setFormStandardId] = useState('')
  const [formItems, setFormItems] = useState([])
  const [loadingClauses, setLoadingClauses] = useState(false)
  const isInitialMountRef = useRef(true)

  // 💾 DRAFT AUTO-RESTORE: On open create form, check for saved draft
  useEffect(() => {
    if (showForm && !editingTemplate && isInitialMountRef.current) {
      try {
        const savedDraft = localStorage.getItem('draft_audit_template')
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft)
          if (parsed.formTitle) setFormTitle(parsed.formTitle)
          if (parsed.formDescription) setFormDescription(parsed.formDescription)
          if (parsed.formStandardId) setFormStandardId(parsed.formStandardId)
          if (parsed.formItems && Array.isArray(parsed.formItems)) setFormItems(parsed.formItems)
        }
      } catch (err) {
        console.warn('Failed to load template draft:', err)
      }
      isInitialMountRef.current = false
    }
  }, [showForm, editingTemplate])

  // 💾 DRAFT AUTO-SAVE: As admin types, persist to localStorage
  useEffect(() => {
    if (showForm && !editingTemplate) {
      const draft = { formTitle, formDescription, formStandardId, formItems }
      if (formTitle || formDescription || formStandardId || formItems.length > 0) {
        localStorage.setItem('draft_audit_template', JSON.stringify(draft))
      }
    }
  }, [showForm, editingTemplate, formTitle, formDescription, formStandardId, formItems])

  const makeRowKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

  const handleStandardChange = async (stdId) => {
    setFormStandardId(stdId)
    if (!stdId) {
      setFormItems([])
      return
    }
    setLoadingClauses(true)
    try {
      const clauses = await fetchClausesForStandard(stdId)
      const items = clauses.map(clause => ({
        rowKey: makeRowKey(),
        clause_id: clause.id,
        clause_number: clause.clause_number,
        title: clause.title,
        requirement: '',
        what_to_look_for: ''
      }))
      setFormItems(items)
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingClauses(false)
    }
  }

  const handleOpenCreate = () => {
    setError('')
    setSuccess('')
    setEditingTemplate(null)
    isInitialMountRef.current = true
    
    // Check if draft exists
    let hasDraft = false
    try {
      const saved = localStorage.getItem('draft_audit_template')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed.formTitle || parsed.formDescription || parsed.formStandardId || (parsed.formItems && parsed.formItems.length > 0)) {
          setFormTitle(parsed.formTitle || '')
          setFormDescription(parsed.formDescription || '')
          setFormStandardId(parsed.formStandardId || '')
          setFormItems(parsed.formItems || [])
          hasDraft = true
        }
      }
    } catch (e) {}

    if (!hasDraft) {
      setFormTitle('')
      setFormDescription('')
      setFormStandardId('')
      setFormItems([])
    }
    setShowForm(true)
  }

  const handleOpenEdit = (template) => {
    setError('')
    setSuccess('')
    setEditingTemplate(template)
    setFormTitle(template.title || '')
    setFormDescription(template.description || '')
    setFormStandardId(template.standard_id || '')
    
    const items = (template.audit_checklist_items || []).map(item => ({
      rowKey: makeRowKey(),
      clause_id: item.clause_id,
      clause_number: item.iso_clauses?.clause_number || 'N/A',
      title: item.iso_clauses?.title || 'Custom Clause',
      requirement: item.requirement || '',
      what_to_look_for: item.what_to_look_for || ''
    }))
    setFormItems(items)
    setShowForm(true)
  }

  const handleAddRequirementRow = (index) => {
    const source = formItems[index]
    if (!source) return
    const newRow = {
      rowKey: makeRowKey(),
      clause_id: source.clause_id,
      clause_number: source.clause_number,
      title: source.title,
      requirement: '',
      what_to_look_for: ''
    }
    const next = [...formItems]
    next.splice(index + 1, 0, newRow)
    setFormItems(next)
  }

  const handleRemoveRequirementRow = (index) => {
    const target = formItems[index]
    if (!target) return
    const sameClauseCount = formItems.filter(i => i.clause_id === target.clause_id).length
    if (sameClauseCount <= 1) return
    setFormItems(formItems.filter((_, idx) => idx !== index))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!formTitle.trim()) {
      setError('Template title is required.')
      return
    }

    const payload = {
      title: formTitle.trim(),
      description: formDescription.trim(),
      standardId: formStandardId || null,
      items: formItems.map(item => ({
        clause_id: item.clause_id,
        requirement: item.requirement || '',
        what_to_look_for: item.what_to_look_for || ''
      }))
    }

    try {
      if (editingTemplate) {
        await handleUpdateTemplate(editingTemplate.id, payload)
      } else {
        await handleCreateTemplate(payload)
        localStorage.removeItem('draft_audit_template')
      }
      setShowForm(false)
    } catch (err) {
      // handled in hook
    }
  }

  const [templateToDelete, setTemplateToDelete] = useState(null)

  const handleDelete = (id) => setTemplateToDelete(id)

  const confirmDeleteTemplate = async () => {
    if (!templateToDelete) return
    try {
      await handleDeleteTemplate(templateToDelete)
    } catch (err) {
      // handled in hook
    } finally {
      setTemplateToDelete(null)
    }
  }

  const cancelDeleteTemplate = () => setTemplateToDelete(null)

  const confirmDeleteTemplateDialogProps = {
    isOpen: !!templateToDelete,
    title: 'Delete Checklist Template',
    message: 'Are you sure you want to delete this checklist template?',
    confirmText: 'Delete',
    cancelText: 'Cancel',
    isDestructive: true,
    isLoading: saving,
    onConfirm: confirmDeleteTemplate,
    onCancel: cancelDeleteTemplate,
  }

  if (showForm) {
    return (
      <div className="tab-content" style={isInsideSettings ? { marginTop: '20px' } : {}}>
        <div className="settings-container--profile" style={{ minHeight: 'auto', padding: '24px', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
            <h3 className="settings-section-title" style={{ margin: 0 }}>
              {editingTemplate ? 'Edit Checklist Template' : 'Create Checklist Template'}
            </h3>
            <button className="sidebar-button" onClick={() => setShowForm(false)} style={{ borderColor: '#cbd5e1' }}>
              Back to List
            </button>
          </div>

          <form onSubmit={handleSubmit} className="iso-form" style={{ width: '100%' }}>
            <div className="form-group">
              <label>Template Title</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g., ISO 22000 Comprehensive Audit Checklist"
                value={formTitle}
                onChange={e => setFormTitle(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea
                className="form-input"
                rows={3}
                placeholder="Describe the purpose or scope of this template..."
                value={formDescription}
                onChange={e => setFormDescription(e.target.value)}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div className="form-group">
              <label>ISO Standard</label>
              <select
                className="form-input"
                value={formStandardId}
                onChange={e => handleStandardChange(e.target.value)}
                disabled={!!editingTemplate}
              >
                <option value="">Select standard to load clauses...</option>
                {standards.map(std => (
                  <option key={std.id} value={std.id}>
                    {std.name} ({std.version})
                  </option>
                ))}
              </select>
              {!editingTemplate && <p style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>Selecting standard will automatically load all active clauses below.</p>}
            </div>

            <div style={{ marginTop: '24px', marginBottom: '24px' }}>
              <h4 style={{ color: '#1A435A', marginBottom: '12px', fontSize: '15px' }}>Checklist Requirements & Instructions</h4>
              
              {loadingClauses ? (
                <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
                  <LoaderCircle size={24} className="iso-spinner" style={{ margin: '0 auto 8px' }} />
                  Loading standard clauses...
                </div>
              ) : formItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', border: '1px dashed #cbd5e1', borderRadius: '8px' }}>
                  Select an ISO standard above to populate the checklist clauses.
                </div>
              ) : (
                <div className="iso-table-wrap">
                  <table className="iso-table">
                    <thead>
                      <tr>
                        <th style={{ width: '12%' }}>Clause ID</th>
                        <th style={{ width: '40%' }}>Requirement (Custom)</th>
                        <th style={{ width: '40%' }}>What to look for and how?</th>
                        <th style={{ width: '8%', textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {formItems.map((item, index) => {
                        const clauseCount = formItems.filter(i => i.clause_id === item.clause_id).length
                        return (
                          <tr key={item.rowKey || `${item.clause_id}-${index}`}>
                            <td><strong>{item.clause_number}</strong></td>
                            <td>
                              <textarea
                                className="form-input"
                                rows={2}
                                style={{ fontSize: '12.5px', padding: '6px 8px', resize: 'vertical' }}
                                placeholder="Enter specific audit requirement details..."
                                value={item.requirement}
                                onChange={e => {
                                  const newItems = [...formItems]
                                  newItems[index] = { ...newItems[index], requirement: e.target.value }
                                  setFormItems(newItems)
                                }}
                                required
                              />
                            </td>
                            <td>
                              <textarea
                                className="form-input"
                                rows={2}
                                style={{ fontSize: '12.5px', padding: '6px 8px', resize: 'vertical' }}
                                placeholder="Instructions on what to look for and verify..."
                                value={item.what_to_look_for}
                                onChange={e => {
                                  const newItems = [...formItems]
                                  newItems[index] = { ...newItems[index], what_to_look_for: e.target.value }
                                  setFormItems(newItems)
                                }}
                                required
                              />
                            </td>
                            <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                              <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  title="Add another requirement for this clause"
                                  onClick={() => handleAddRequirementRow(index)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    width: '28px',
                                    height: '28px',
                                    borderRadius: '6px',
                                    border: '1px solid rgba(8, 145, 178, 0.35)',
                                    background: 'rgba(8, 145, 178, 0.08)',
                                    color: '#0891b2',
                                    cursor: 'pointer'
                                  }}
                                >
                                  <Plus size={14} />
                                </button>
                                {clauseCount > 1 && (
                                  <button
                                    type="button"
                                    title="Remove this requirement"
                                    onClick={() => handleRemoveRequirementRow(index)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '28px',
                                      height: '28px',
                                      borderRadius: '6px',
                                      border: '1px solid rgba(239, 68, 68, 0.35)',
                                      background: 'rgba(239, 68, 68, 0.08)',
                                      color: '#dc2626',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="iso-actions-row">
              <button type="submit" className="btn-primary" disabled={saving || formItems.length === 0}>
                {saving ? 'Saving...' : 'Save Template'}
              </button>
              <button type="button" className="sidebar-button" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div className="tab-content" style={isInsideSettings ? { marginTop: '20px' } : {}}>
      <div className="settings-container--profile" style={{ minHeight: 'auto', padding: '24px', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h3 className="settings-section-title" style={{ marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BookOpen size={20} className="icon-cyan" />
              Checklist Templates
            </h3>
            <p style={{ color: '#64748b', fontSize: '13.5px', margin: 0, lineHeight: '1.4' }}>
              Create reusable clause-based checklists. Auto-populate from ISO standards and customize audit guidelines.
            </p>
          </div>
          <button onClick={handleOpenCreate} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={16} />
            Create Template
          </button>
        </div>

        {error && (
          <div className="iso-inline-message iso-inline-message--error" style={{ width: '100%', marginBottom: '8px' }}>
            {error}
          </div>
        )}

        {templatesLoading ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b' }}>
            <LoaderCircle size={24} className="iso-spinner" style={{ margin: '0 auto 8px' }} />
            Loading templates...
          </div>
        ) : templates.length === 0 ? (
          <div style={{ width: '100%', padding: '32px 0', textAlign: 'center', color: '#64748b', border: '1px dashed #cbd5e1', borderRadius: '8px' }}>
            No checklist templates found. Create your first template to get started!
          </div>
        ) : (
          <div className="iso-table-wrap" style={{ width: '100%' }}>
            <table className="iso-table">
              <thead>
                <tr>
                  <th style={{ width: '25%' }}>Template Title</th>
                  <th style={{ width: '35%' }}>Description</th>
                  <th style={{ width: '20%' }}>ISO Standard</th>
                  <th style={{ width: '10%' }} className="text-center">Items</th>
                  <th style={{ width: '10%' }} className="text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {templates.map(temp => (
                  <tr key={temp.id}>
                    <td><strong>{temp.title}</strong></td>
                    <td style={{ fontSize: '13px', color: '#64748b' }}>{temp.description || 'No description'}</td>
                    <td>{temp.iso_standards ? `${temp.iso_standards.name} (${temp.iso_standards.version})` : 'None'}</td>
                    <td className="text-center">
                      <span style={{ fontSize: '12px', background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '4px' }}>
                        {temp.audit_checklist_items?.length || 0}
                      </span>
                    </td>
                    <td className="text-center">
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '6px 10px', fontSize: '12px' }}
                          onClick={() => handleOpenEdit(temp)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="sidebar-button"
                          style={{ padding: '6px 10px', fontSize: '12px', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.2)' }}
                          onClick={() => handleDelete(temp.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <ConfirmDialog {...confirmDeleteTemplateDialogProps} />
      </div>
    </div>
  )
}

