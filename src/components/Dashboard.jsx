import { useState, useEffect, useCallback } from 'react'
import { isAdminRole } from '@/utils/roleUtils.js'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/utils/supabase'
import { request } from '../lib/api'
import { Calendar, CheckCircle2, ClipboardCheck } from 'lucide-react'

import './Dashboard.css'
import OccurringIssuesSummary from './Dashboard/OccurringIssuesSummary'
import DashboardAnalyticsCharts from './Dashboard/DashboardAnalyticsCharts'
import { prefetchReportsInBackground } from '@/hooks/reports/useReportsLogic'

export default function Dashboard({ currentUserId, userRole, userPermissions, userDepartmentId }) {
  const navigate = useNavigate()
  const normalizedRole = String(userRole || '').toLowerCase()
  const pages = Array.isArray(userPermissions?.pages) ? userPermissions.pages : []
  const rights = Array.isArray(userPermissions?.rights) ? userPermissions.rights : []
  const canViewAuditAndCarWidgets =
    isAdminRole(userRole) ||
    normalizedRole === 'auditor' ||
    pages.includes('audit_tools') ||
    pages.includes('iso') ||
    rights.includes('manage_audit_schedules') ||
    rights.includes('view_car_reports')
  const [metrics, setMetrics] = useState(null)
  const [complianceStats, setComplianceStats] = useState([])
  const [trends, setTrends] = useState([])
  const [resolutionTrend, setResolutionTrend] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [upcomingAudits, setUpcomingAudits] = useState([])
  const [upcomingVerifications, setUpcomingVerifications] = useState([])
  const [activeCars, setActiveCars] = useState(null)
  const [activeQddrs, setActiveQddrs] = useState(null)

  const getRelativeTime = (dateStr) => {
    if (!dateStr) return ''
    const now = new Date()
    const diff = now - new Date(dateStr)
    const secs = Math.floor(diff / 1000)
    const mins = Math.floor(secs / 60)
    const hours = Math.floor(mins / 60)
    const days = Math.floor(hours / 24)

    if (days > 0) return `${days} day${days > 1 ? 's' : ''} ago`
    if (hours > 0) return `${hours} hour${hours > 1 ? 's' : ''} ago`
    if (mins > 0) return `${mins} min${mins > 1 ? 's' : ''} ago`
    return 'Just now'
  }

  const fetchDashboardData = useCallback(async () => {
    try {
      const carSummaryColumns =
        'id, reference_no, status, created_at, type_of_nonconformance, others, product_material_name, control_no, details_of_nonconformance, requesting_department, responsible_department, recipient'
      const qddrSummaryColumns =
        'id, reference_no, status, created_at, material_description, qty, reason_of_discrepancy, location, crushed_dented, holes_punctures, wet_leaked, open_carton, deformed_torn, opened_seal, no_label_broken_label'

      // Fire all network requests concurrently in a single wave (including OccurringIssuesSummary data)
      const [
        carRes,
        statsRes,
        trendDataRes,
        resolutionRes,
        analyticsRes,
        schedulesRes,
        carsRes,
        qddrRes
      ] = await Promise.all([
        request('/car?status=active&limit=100&summary=true'),
        request('/compliance'),
        request('/compliance/trends'),
        request('/dashboard/resolution-trends'),
        request('/dashboard/analytics').catch(() => null),
        supabase
          .from('audit_schedules')
          .select('id, title, scheduled_date, status, audit_checklist_templates(title), iso_standards(name)')
          .neq('status', 'completed')
          .gte('scheduled_date', new Date().toISOString().split('T')[0])
          .order('scheduled_date', { ascending: true })
          .limit(3),
        supabase
          .from('car_reports')
          .select('id, reference_no, status, target_verification_date, responsible_department, recipient, type_of_nonconformance, created_at')
          .neq('status', 'deleted')
          .not('status', 'ilike', 'closed')
          .or('status.eq.under_verification,target_verification_date.not.is.null')
          .order('target_verification_date', { ascending: true, nullsFirst: false })
          .limit(5),
        request('/qddr?status=active&limit=100&summary=true')
      ])

      const stats = statsRes || []
      setComplianceStats(stats)
      setTrends(trendDataRes || [])
      setResolutionTrend(resolutionRes || [])
      setAnalytics(analyticsRes || null)

      const carsList = (Array.isArray(carRes) ? carRes : []).filter(
        c => !['closed', 'deleted'].includes(String(c.status || '').trim().toLowerCase())
      )
      const qddrsList = (Array.isArray(qddrRes) ? qddrRes : []).filter(
        q => !['closed', 'deleted'].includes(String(q.status || '').trim().toLowerCase())
      )
      setActiveCars(carsList)
      setActiveQddrs(qddrsList)

      // Calculate average ISO compliance score
      let avgCompliance = 0
      if (stats.length > 0) {
        const total = stats.reduce((sum, s) => sum + (s.compliance || 0), 0)
        avgCompliance = Math.round(total / stats.length)
      }

      setMetrics({
        openComplaints: carsList.length,
        isoCompliance: avgCompliance,
        defectRate: qddrsList.length
      })

      // Handle upcoming audit schedules
      if (schedulesRes.data && schedulesRes.data.length > 0) {
        setUpcomingAudits(schedulesRes.data.map(s => ({
          id: s.id,
          title: s.title,
          date: new Date(s.scheduled_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          checklistName: s.audit_checklist_templates?.title || s.iso_standards?.name || 'General Checklist'
        })))
      } else {
        setUpcomingAudits([])
      }

      // Handle upcoming verification of effectiveness of CAR
      if (carsRes.data && carsRes.data.length > 0) {
        const today = new Date()
        today.setHours(0, 0, 0, 0)

        setUpcomingVerifications(carsRes.data.map((c) => {
          let dateBadge = 'Date pending'
          let dateTone = 'info'
          let iconTone = 'info'

          if (c.target_verification_date) {
            const target = new Date(c.target_verification_date)
            const targetZero = new Date(c.target_verification_date)
            targetZero.setHours(0, 0, 0, 0)
            const diffDays = Math.round((targetZero - today) / (1000 * 60 * 60 * 24))
            const formatted = target.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

            if (diffDays < 0) {
              const overdueDays = Math.abs(diffDays)
              dateBadge = `Overdue (${formatted})`
              dateTone = 'danger'
              iconTone = 'danger'
            } else if (diffDays === 0) {
              dateBadge = 'Due Today'
              dateTone = 'warning'
              iconTone = 'warning'
            } else if (diffDays === 1) {
              dateBadge = 'Due Tomorrow'
              dateTone = 'info'
              iconTone = 'info'
            } else {
              dateBadge = formatted
              dateTone = 'success'
              iconTone = 'success'
            }
          }

          const statusLabel = String(c.status || '').toUpperCase().replace(/_/g, ' ')
          const deptOrAssignee = c.responsible_department || (c.recipient ? c.recipient.split(/\s+[—–-]\s+/)[0] : '')

          return {
            id: c.id,
            referenceNo: c.reference_no,
            title: `Verification: ${c.reference_no}`,
            description: `Status: ${statusLabel}${deptOrAssignee ? ` | ${deptOrAssignee}` : ''}`,
            dateBadge,
            dateTone,
            iconTone
          }
        }))
      } else {
        setUpcomingVerifications([])
      }
      // Warm Reports tab cache in the background after Overview finishes rendering
      setTimeout(() => {
        prefetchReportsInBackground()
      }, 300)
    } catch (err) {
      console.error('Error fetching dashboard data:', err)
      setError('We could not load your dashboard. Please refresh the page to try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchDashboardData()
  }, [fetchDashboardData])

  if (loading) {
    return (
      <div className="flex-column justify-center align-center dashboard-loading-container">
        <div>Loading dashboard metrics...</div>
      </div>
    )
  }

  return (
    <div className="dashboard-content">
      {error && (
        <div className="iso-banner iso-banner--error" style={{ marginBottom: '12px' }}>
          <span>{error}</span>
        </div>
      )}

      {/* Occurring Issues Summary Section (NCR • CAR • QDDR) */}
      <OccurringIssuesSummary
        onRefresh={fetchDashboardData}
        initialCars={activeCars}
        initialQddrs={activeQddrs}
      />

      {/* Double Column Info Widgets Row */}
      {canViewAuditAndCarWidgets && (
        <section className="dashboard-widgets-grid">
        {/* Card 1: Upcoming Regulatory Audits */}
        <div className="dashboard-widget-card">
          <div className="widget-card-header">
            <h3 className="widget-card-title">Upcoming Regulatory Audits</h3>
          </div>
          
          <div className="widget-calendar-header">
            <span className="widget-calendar-header-inner"><Calendar size={13} /> Calendar</span>
          </div>

          <div className="widget-list">
            {Array.isArray(upcomingAudits) && upcomingAudits.length > 0 ? (
              upcomingAudits.map((audit) => (
                <div 
                  key={audit.id} 
                  className="dashboard-clickable-row audit-row"
                  onClick={() => navigate('/audit-tools?tab=Schedules')}
                >
                  <div className="row-left">
                    <div className="row-icon-audit">
                      <CheckCircle2 size={14} />
                    </div>
                    <div className="row-text-container">
                      <span className="row-title">{audit.title}</span>
                      <span className="row-subtitle">{audit.date}</span>
                    </div>
                  </div>
                  <span className="row-date-audit">{audit.checklistName}</span>
                </div>
              ))
            ) : (
              <div className="chart-empty flex-column align-center justify-center" style={{ padding: '24px', background: '#F8FAFC', borderRadius: '12px', border: '1px dashed #E2E8F0', color: '#64748B' }}>
                <Calendar size={24} style={{ opacity: 0.5, marginBottom: '8px' }} />
                <span>No upcoming audits scheduled.</span>
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Upcoming Verification of Effectiveness of CAR */}
        <div className="dashboard-widget-card">
          <div className="widget-card-header">
            <h3 className="widget-card-title">Upcoming Verification of Effectiveness of CAR</h3>
          </div>

          <div className="widget-list">
            {Array.isArray(upcomingVerifications) && upcomingVerifications.length > 0 ? (
              upcomingVerifications.map((item) => (
                <div 
                  key={item.id} 
                  className="dashboard-clickable-row car-row"
                  onClick={() => navigate(`/reports?tab=car&openCar=${item.id}`)}
                  title={`Click to view Verification of Effectiveness for ${item.referenceNo}`}
                >
                  <div className="row-left">
                    <div className={`row-icon-car car-${item.iconTone}`}>
                      <ClipboardCheck size={16} />
                    </div>
                    <div className="row-text-container">
                      <span className="row-title">
                        {item.title}
                      </span>
                      <span className="row-subtitle">
                        {item.description}
                      </span>
                    </div>
                  </div>
                  <span className={`row-date-car date-${item.dateTone}`}>{item.dateBadge}</span>
                </div>
              ))
            ) : (
              <div className="chart-empty flex-column align-center justify-center" style={{ padding: '24px', background: '#F8FAFC', borderRadius: '12px', border: '1px dashed #E2E8F0', color: '#64748B' }}>
                <ClipboardCheck size={24} style={{ opacity: 0.5, marginBottom: '8px' }} />
                <span>No upcoming verification of effectiveness scheduled.</span>
              </div>
            )}
          </div>
        </div>
      </section>
      )}

      {/* Visual Analytics Section */}
      <DashboardAnalyticsCharts
        complianceStats={complianceStats}
        trends={trends}
        resolutionTrend={resolutionTrend}
        analytics={analytics}
      />
    </div>
  )
}
