import { useState } from 'react'
import { supabase } from '@/utils/supabase'

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function useAuditRunDetails() {
  const [selectedRunDetails, setSelectedRunDetails] = useState(null)
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false)
  const [loadingRunDetails, setLoadingRunDetails] = useState(false)
  const [runClauses, setRunClauses] = useState([])
  const [runResults, setRunResults] = useState([])

  const fetchRunDetails = async (run) => {
    setSelectedRunDetails(run)
    setLoadingRunDetails(true)
    setIsDetailsModalOpen(true)
    try {
      const { data: resultsData, error: resultsErr } = await supabase
        .from('audit_results')
        .select('*')
        .eq('run_id', run.id)

      if (resultsErr) throw resultsErr
      setRunResults(resultsData || [])

      const { data: scheduleData, error: schedError } = await supabase
        .from('audit_schedules')
        .select('standard_id')
        .eq('id', run.schedule_id)
        .single()

      if (schedError) throw schedError

      const { data: groups, error: groupErr } = await supabase
        .from('iso_clause_groups')
        .select('id')
        .eq('standard_id', scheduleData.standard_id)

      if (groupErr) throw groupErr

      let clausesList = []
      if (groups && groups.length > 0) {
        const groupIds = groups.map(g => g.id)
        const { data: clausesData, error: clauseErr } = await supabase
          .from('iso_clauses')
          .select('*')
          .in('group_id', groupIds)
          .eq('is_active', true)

        if (clauseErr) throw clauseErr

        clausesList = (clausesData || []).sort((a, b) =>
          String(a.clause_number || '').localeCompare(String(b.clause_number || ''), undefined, { numeric: true })
        )

        // Fetch linked CARs for these clauses to display in details
        const clauseIds = clausesList.map(c => c.id)
        if (clauseIds.length > 0) {
          const { data: linksData, error: linkErr } = await supabase
            .from('car_clause_links')
            .select('clause_id, car_reports(*)')
            .in('clause_id', clauseIds)

          if (!linkErr && linksData) {
            clausesList = clausesList.map(c => {
              const cars = linksData
                .filter(l => l.clause_id === c.id && l.car_reports)
                .map(l => l.car_reports)
              return { ...c, linked_cars: cars }
            })
          }
        }
      }
      setRunClauses(clausesList)
    } catch (err) {
      console.error('Error loading run details:', err)
    } finally {
      setLoadingRunDetails(false)
    }
  }

  const handlePrintReport = (run) => {
    const safeTitle = escapeHtml(run.title || 'Unnamed Audit')
    const safeTitleUpper = escapeHtml(String(run.title || 'Unnamed Audit').toUpperCase())
    const safeStandardName = escapeHtml(run.standard_name || 'Unknown Standard')
    const safeAuditorName = escapeHtml(run.auditor_name || 'Unknown Auditor')
    const safeStatusText = escapeHtml(run.statusText || 'Completed')
    const statusColor = run.statusText === 'Failed / Critical' ? '#ef4444' : '#10b981'

    const printWindow = window.open('', '_blank', 'width=800,height=600')
    if (!printWindow) {
      alert('Pop-up blocked. Please allow pop-ups for this site to print the audit report.')
      return
    }
    printWindow.document.write(`
      <html>
        <head>
          <title>Audit Report - ${safeTitle}</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #333; }
            h1 { font-size: 24px; border-bottom: 2px solid #22d3ee; padding-bottom: 10px; margin-bottom: 5px; color: #0f172a; }
            .meta-section { margin-bottom: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 15px; background: #f8fafc; padding: 15px; border-radius: 6px; }
            .meta-item { font-size: 14px; }
            .meta-item strong { color: #475569; }
            .score-badge { font-size: 24px; font-weight: bold; color: #0d9488; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #e2e8f0; padding: 12px; text-align: left; font-size: 14px; }
            th { background-color: #f1f5f9; color: #475569; }
            .status { font-weight: bold; text-transform: uppercase; font-size: 12px; padding: 3px 8px; border-radius: 4px; display: inline-block; }
            .status-compliant { background: #dcfce7; color: #15803d; }
            .status-ofi { background: #eff6ff; color: #2563eb; }
            .status-minor-nc { background: #fffbeb; color: #d97706; }
            .status-major-nc { background: #fef2f2; color: #b91c1c; }
            .status-na { background: #f1f5f9; color: #475569; }
          </style>
        </head>
        <body>
          <h1>AUDIT REPORT: ${safeTitleUpper}</h1>
          <div class="meta-section">
            <div class="meta-item"><strong>ISO Standard:</strong> ${safeStandardName}</div>
            <div class="meta-item"><strong>Lead Auditor:</strong> ${safeAuditorName}</div>
            <div class="meta-item"><strong>Completion Date:</strong> ${escapeHtml(new Date(run.completed_at).toLocaleDateString())}</div>
            <div class="meta-item"><strong>Status:</strong> <span class="score-badge" style="color: ${statusColor}">${safeStatusText}</span></div>
          </div>
          <h3>Checklist Results</h3>
          <p>Loading results...</p>
        </body>
      </html>
    `)
    printWindow.document.close()

    ;(async () => {
      try {
        const { data: results, error: resultsErr } = await supabase
          .from('audit_results')
          .select('clause_id, status, evidence, notes')
          .eq('run_id', run.id)
        if (resultsErr) throw resultsErr

        const { data: sched, error: schedErr } = await supabase
          .from('audit_schedules')
          .select('standard_id')
          .eq('id', run.schedule_id)
          .maybeSingle()
        if (schedErr || !sched?.standard_id) {
          throw new Error('Could not resolve ISO standard for this audit schedule.')
        }

        const { data: groups, error: groupErr } = await supabase
          .from('iso_clause_groups')
          .select('id')
          .eq('standard_id', sched.standard_id)
        if (groupErr) throw groupErr

        const groupIds = (groups || []).map(g => g.id)
        let sorted = []
        if (groupIds.length > 0) {
          const { data: clauses, error: clauseErr } = await supabase
            .from('iso_clauses')
            .select('id, clause_number, title')
            .in('group_id', groupIds)
            .eq('is_active', true)
          if (clauseErr) throw clauseErr

          sorted = (clauses || []).sort((a, b) =>
            String(a.clause_number || '').localeCompare(String(b.clause_number || ''), undefined, { numeric: true })
          )
        }

        let tableRows = ''
        const statusLabels = {
          compliant: 'Compliant',
          ofi: 'OFI',
          minor_nc: 'Minor NC',
          major_nc: 'Major NC',
          na: 'N/A'
        }

        sorted.forEach(c => {
          const matched = (results || []).filter(r => r.clause_id === c.id)
          const rows = matched.length > 0 ? matched : [{ status: 'na', evidence: '' }]
          rows.forEach((res, idx) => {
            const status = res?.status || 'na'
            const safeEvidence = escapeHtml(res?.evidence || res?.notes || 'No notes added.')
            const safeClauseNumber = escapeHtml(c.clause_number || '')
            const safeClauseTitle = escapeHtml(c.title || '')
            const statusLabel = statusLabels[status] || 'Unknown'
            const safeStatusClass = escapeHtml(String(status).replace('_', '-'))

            tableRows += `
              <tr>
                <td><strong>Clause ${safeClauseNumber}${rows.length > 1 ? ` (${idx + 1})` : ''}</strong></td>
                <td>${safeClauseTitle}</td>
                <td><span class="status status-${safeStatusClass}">${escapeHtml(statusLabel)}</span></td>
                <td>${safeEvidence}</td>
              </tr>
            `
          })
        })

        printWindow.document.body.innerHTML = `
          <h1>AUDIT REPORT: ${safeTitleUpper}</h1>
          <div class="meta-section">
            <div class="meta-item"><strong>ISO Standard:</strong> ${safeStandardName}</div>
            <div class="meta-item"><strong>Lead Auditor:</strong> ${safeAuditorName}</div>
            <div class="meta-item"><strong>Completion Date:</strong> ${escapeHtml(new Date(run.completed_at).toLocaleString())}</div>
            <div class="meta-item"><strong>Status:</strong> <span class="score-badge" style="color: ${statusColor}">${safeStatusText}</span></div>
          </div>
          <h3>Audit Findings Breakdown</h3>
          <div class="meta-section" style="grid-template-columns: repeat(5, 1fr); text-align: center;">
            <div><strong>Compliant</strong><br/>${Number(run.compliantClauses) || 0}</div>
            <div><strong>OFI</strong><br/>${Number(run.ofiClauses) || 0}</div>
            <div><strong>Minor NC</strong><br/>${Number(run.minorNcClauses) || 0}</div>
            <div><strong>Major NC</strong><br/>${Number(run.majorNcClauses) || 0}</div>
            <div><strong>N/A</strong><br/>${Number(run.naClauses) || 0}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width: 15%;">Clause</th>
                <th style="width: 35%;">Title</th>
                <th style="width: 15%;">Evaluation</th>
                <th style="width: 35%;">Evidence / Notes</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows || '<tr><td colspan="4" style="text-align:center;">No evaluated clauses found.</td></tr>'}
            </tbody>
          </table>
          <div style="margin-top: 40px; font-size: 12px; color: #94a3b8; text-align: center;">
            Report generated on ${escapeHtml(new Date().toLocaleString())} by ResQ System
          </div>
        `
        setTimeout(() => {
          printWindow.print()
        }, 500)
      } catch (printErr) {
        console.error('Error generating audit print report:', printErr)
        printWindow.document.body.innerHTML = `<p style="color:#ef4444;font-family:sans-serif;padding:20px;">Failed to load audit report details: ${escapeHtml(printErr?.message || 'Unknown error')}</p>`
      }
    })()
  }

  return {
    selectedRunDetails,
    setSelectedRunDetails,
    isDetailsModalOpen,
    setIsDetailsModalOpen,
    loadingRunDetails,
    runClauses,
    runResults,
    fetchRunDetails,
    handlePrintReport,
  }
}
