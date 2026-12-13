import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
  ComposedChart,
  ReferenceLine,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area
} from 'recharts'
import {
  TrendingUp,
  BarChart2,
  Clock,
  PieChart as PieChartIcon,
  ShieldCheck,
  Building2,
  Layers,
  Activity
} from 'lucide-react'

const CAR_STATUS_COLORS = {
  open: '#dc2626',
  under_verification: '#d97706',
  closed: '#16a34a'
}

const AUDIT_FINDING_COLORS = {
  compliant: '#16a34a',
  ofi: '#0284c7',
  minor_nc: '#d97706',
  major_nc: '#dc2626',
  na: '#94a3b8'
}

const ComplianceTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload
    return (
      <div className="custom-chart-tooltip">
        <p className="tooltip-title">{label || data.title}</p>
        <p className="tooltip-value">
          {payload[0].name}: {payload[0].value}%
        </p>
        {data.standard && (
          <p className="tooltip-standard">Standard: {data.standard}</p>
        )}
      </div>
    )
  }
  return null
}

const ResolutionTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="custom-chart-tooltip">
        <p className="tooltip-title">{label}</p>
        {payload.map((entry, idx) => (
          <p key={idx} className="tooltip-resolution" style={{ color: entry.color || '#1A435A' }}>
            {entry.name}: {entry.value !== null && entry.value !== undefined ? `${entry.value} hours` : '—'}
          </p>
        ))}
      </div>
    )
  }
  return null
}

const ParetoTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload
    return (
      <div className="custom-chart-tooltip">
        <p className="tooltip-title">{label}</p>
        <p className="tooltip-resolution" style={{ color: '#1A435A' }}>
          Occurrences: {data.count}
        </p>
        <p className="tooltip-standard" style={{ color: '#d97706', fontWeight: 600 }}>
          Cumulative Share: {data.cumulativePercent}%
        </p>
      </div>
    )
  }
  return null
}

const DonutTooltip = ({ active, payload, total }) => {
  if (active && payload && payload.length) {
    const item = payload[0]
    const pct = total > 0 ? Math.round((item.value / total) * 100) : 0
    return (
      <div className="custom-chart-tooltip">
        <p className="tooltip-title">{item.name}</p>
        <p className="tooltip-value" style={{ color: item.payload?.color || '#1A435A' }}>
          {item.value} ({pct}%)
        </p>
      </div>
    )
  }
  return null
}

const DepartmentTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const row = payload[0].payload
    return (
      <div className="custom-chart-tooltip">
        <p className="tooltip-title">{label}</p>
        <p className="tooltip-standard" style={{ fontWeight: 700, color: '#1A435A' }}>
          Total CARs: {row.total}
        </p>
        {payload.map((entry, idx) => (
          <p key={idx} className="tooltip-standard" style={{ color: entry.color }}>
            {entry.name}: {entry.value}
          </p>
        ))}
      </div>
    )
  }
  return null
}

const VolumeTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const row = payload[0].payload
    return (
      <div className="custom-chart-tooltip">
        <p className="tooltip-title">{label}</p>
        {payload.map((entry, idx) => (
          <p key={idx} className="tooltip-resolution" style={{ color: entry.color }}>
            {entry.name}: {entry.value}
          </p>
        ))}
        <p className="tooltip-standard" style={{ fontWeight: 600 }}>
          Total Submitted: {row.Total}
        </p>
      </div>
    )
  }
  return null
}

export default function DashboardAnalyticsCharts({
  complianceStats = [],
  trends = [],
  resolutionTrend = [],
  analytics = null
}) {
  const barChartData = (Array.isArray(complianceStats) ? complianceStats : []).map(s => ({
    name: s.name,
    Compliance: s.compliance
  }))

  const lineChartData = (Array.isArray(trends) ? trends : []).map(t => ({
    date: t.completed_at
      ? new Date(t.completed_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : '',
    Score: t.score,
    title: t.title,
    standard: t.standard_name
  }))

  const qddrDefectPareto = Array.isArray(analytics?.qddrDefectPareto) ? analytics.qddrDefectPareto : []

  const carStatusData = (Array.isArray(analytics?.carStatusDistribution) ? analytics.carStatusDistribution : [])
    .map(item => ({
      ...item,
      color: CAR_STATUS_COLORS[item.key] || '#1A435A'
    }))
  const carStatusTotal = carStatusData.reduce((sum, item) => sum + (item.value || 0), 0)

  const auditFindingsData = (Array.isArray(analytics?.auditFindingsBreakdown) ? analytics.auditFindingsBreakdown : [])
    .map(item => ({
      ...item,
      color: AUDIT_FINDING_COLORS[item.key] || '#64748b'
    }))
  const auditFindingsTotal = auditFindingsData.reduce((sum, item) => sum + (item.value || 0), 0)

  const carsByDepartment = Array.isArray(analytics?.carsByDepartment) ? analytics.carsByDepartment : []
  const monthlyIssueVolume = Array.isArray(analytics?.monthlyIssueVolume) ? analytics.monthlyIssueVolume : []

  return (
    <section className="charts-section">
      <div className="charts-section-header">
        <div>
          <h2 className="charts-section-title">Quality Analytics &amp; Compliance</h2>
          <p className="charts-section-subtitle">
            ISO 9001 performance indicators across defect Pareto analysis, CAPA lifecycle, department workload, and audit compliance.
          </p>
        </div>
      </div>

      <div className="charts-grid">
        {/* 1. QDDR Defect Pareto Chart (Full Width) */}
        <div
          className="chart-wrapper chart-wrapper--wide"
          title="Pareto diagram ranking QDDR physical defect categories by frequency alongside their cumulative percentage (80/20 rule)."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <Layers size={16} color="#1A435A" />
              <h4 className="chart-title">QDDR Defect Pareto Analysis</h4>
            </div>
            <span className="chart-badge">80/20 Quality Tool</span>
          </div>
          <div className="chart-container">
            {qddrDefectPareto.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={qddrDefectPareto} margin={{ top: 12, right: 16, left: -10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    unit="%"
                    stroke="#d97706"
                    fontSize={11}
                    tickLine={false}
                  />
                  <Tooltip content={<ParetoTooltip />} />
                  <Legend verticalAlign="top" height={32} iconType="circle" />
                  <ReferenceLine
                    yAxisId="right"
                    y={80}
                    stroke="#dc2626"
                    strokeDasharray="4 4"
                    label={{ value: '80% Cutoff', position: 'insideTopRight', fill: '#dc2626', fontSize: 11 }}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="count"
                    name="Defect Count"
                    fill="#1A435A"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={48}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulativePercent"
                    name="Cumulative %"
                    stroke="#d97706"
                    strokeWidth={2.5}
                    dot={{ fill: '#d97706', r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No QDDR defect discrepancies recorded yet.</div>
            )}
          </div>
        </div>

        {/* 2. CAR Lifecycle Status Distribution (Donut) */}
        <div
          className="chart-wrapper"
          title="Distribution of Corrective Action Requests across Open, Under Verification, and Closed stages."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <PieChartIcon size={16} color="#1A435A" />
              <h4 className="chart-title">CAR Lifecycle Status</h4>
            </div>
            <span className="chart-badge">CAPA Pipeline</span>
          </div>
          <div className="chart-container chart-container--donut">
            {carStatusData.length > 0 ? (
              <div className="donut-chart-layout">
                <div className="donut-chart-canvas">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={carStatusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="58%"
                        outerRadius="84%"
                        paddingAngle={3}
                      >
                        {carStatusData.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<DonutTooltip total={carStatusTotal} />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-center-label">
                    <span className="donut-center-value">{carStatusTotal}</span>
                    <span className="donut-center-caption">Total CARs</span>
                  </div>
                </div>
                <div className="donut-legend-list">
                  {carStatusData.map((item) => {
                    const pct = carStatusTotal > 0 ? Math.round((item.value / carStatusTotal) * 100) : 0
                    return (
                      <div key={item.key} className="donut-legend-item">
                        <span className="donut-legend-dot" style={{ backgroundColor: item.color }} />
                        <span className="donut-legend-name">{item.name}</span>
                        <span className="donut-legend-val">
                          {item.value} <small>({pct}%)</small>
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="chart-empty">No CAR reports available.</div>
            )}
          </div>
        </div>

        {/* 3. Audit Findings Severity Breakdown (Donut) */}
        <div
          className="chart-wrapper"
          title="Breakdown of completed ISO audit checklist results by compliance and nonconformity severity."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <ShieldCheck size={16} color="#1A435A" />
              <h4 className="chart-title">Audit Findings Severity</h4>
            </div>
            <span className="chart-badge">ISO Clauses</span>
          </div>
          <div className="chart-container chart-container--donut">
            {auditFindingsData.length > 0 ? (
              <div className="donut-chart-layout">
                <div className="donut-chart-canvas">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={auditFindingsData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="58%"
                        outerRadius="84%"
                        paddingAngle={3}
                      >
                        {auditFindingsData.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<DonutTooltip total={auditFindingsTotal} />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-center-label">
                    <span className="donut-center-value">{auditFindingsTotal}</span>
                    <span className="donut-center-caption">Findings</span>
                  </div>
                </div>
                <div className="donut-legend-list">
                  {auditFindingsData.map((item) => {
                    const pct = auditFindingsTotal > 0 ? Math.round((item.value / auditFindingsTotal) * 100) : 0
                    return (
                      <div key={item.key} className="donut-legend-item">
                        <span className="donut-legend-dot" style={{ backgroundColor: item.color }} />
                        <span className="donut-legend-name">{item.name}</span>
                        <span className="donut-legend-val">
                          {item.value} <small>({pct}%)</small>
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="chart-empty">No completed audit findings recorded.</div>
            )}
          </div>
        </div>

        {/* 4. CARs by Responsible Department (Horizontal Stacked Bar) */}
        <div
          className="chart-wrapper"
          title="Top responsible departments ranked by total Corrective Action Requests, segmented by lifecycle status."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <Building2 size={16} color="#1A435A" />
              <h4 className="chart-title">CARs by Responsible Department</h4>
            </div>
            <span className="chart-badge">Management Review</span>
          </div>
          <div className="chart-container">
            {carsByDepartment.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={carsByDepartment}
                  layout="vertical"
                  margin={{ top: 8, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="department"
                    width={110}
                    stroke="#475569"
                    fontSize={11}
                    tickLine={false}
                  />
                  <Tooltip content={<DepartmentTooltip />} cursor={{ fill: 'rgba(26, 67, 90, 0.04)' }} />
                  <Legend verticalAlign="top" height={32} iconType="circle" />
                  <Bar dataKey="open" name="Open" stackId="dept" fill="#dc2626" maxBarSize={24} />
                  <Bar dataKey="underVerification" name="Under Verification" stackId="dept" fill="#d97706" maxBarSize={24} />
                  <Bar
                    dataKey="closed"
                    name="Closed"
                    stackId="dept"
                    fill="#16a34a"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No department CAR data available.</div>
            )}
          </div>
        </div>

        {/* 5. Standard Compliance Breakdown (Existing Bar Chart) */}
        <div
          className="chart-wrapper"
          title="Latest compliance score percentages for each distinct ISO standard currently audited."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <BarChart2 size={16} color="#1A435A" />
              <h4 className="chart-title">Standard Compliance Breakdown</h4>
            </div>
            <span className="chart-badge">ISO Standards</span>
          </div>
          <div className="chart-container">
            {barChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip content={<ComplianceTooltip />} cursor={{ fill: 'rgba(0, 0, 0, 0.02)' }} />
                  <Bar dataKey="Compliance" fill="#1A435A" radius={[4, 4, 0, 0]} maxBarSize={45} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No compliance data available.</div>
            )}
          </div>
        </div>

        {/* 6. Monthly Issue Volume Trend — CAR vs. QDDR (Full Width Area Chart) */}
        <div
          className="chart-wrapper chart-wrapper--wide"
          title="Monthly volume of submitted CAR and QDDR reports over the past 6 to 12 months."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <Activity size={16} color="#1A435A" />
              <h4 className="chart-title">Monthly Issue Volume Trend (CAR vs. QDDR)</h4>
            </div>
            <span className="chart-badge">Volume Trend</span>
          </div>
          <div className="chart-container">
            {monthlyIssueVolume.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyIssueVolume} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="carVolumeGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1A435A" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#1A435A" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="qddrVolumeGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis dataKey="month" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip content={<VolumeTooltip />} />
                  <Legend verticalAlign="top" height={34} iconType="circle" />
                  <Area
                    type="monotone"
                    dataKey="CAR"
                    name="CAR Reports"
                    stroke="#1A435A"
                    strokeWidth={2.2}
                    fill="url(#carVolumeGradient)"
                    dot={{ fill: '#1A435A', r: 3.5 }}
                    activeDot={{ r: 5.5 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="QDDR"
                    name="QDDR Reports"
                    stroke="#0284c7"
                    strokeWidth={2.2}
                    fill="url(#qddrVolumeGradient)"
                    dot={{ fill: '#0284c7', r: 3.5 }}
                    activeDot={{ r: 5.5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No monthly CAR or QDDR volume recorded yet.</div>
            )}
          </div>
        </div>

        {/* 7. Audit Compliance Trend (Existing Line Chart) */}
        <div
          className="chart-wrapper"
          title="Chronological trend tracking overall audit compliance scores from oldest to newest."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <TrendingUp size={16} color="#1A435A" />
              <h4 className="chart-title">Audit Compliance Trend</h4>
            </div>
            <span className="chart-badge">Historical</span>
          </div>
          <div className="chart-container">
            {lineChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lineChartData} margin={{ top: 10, right: 15, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip content={<ComplianceTooltip />} />
                  <Line
                    type="monotone"
                    dataKey="Score"
                    stroke="#1A435A"
                    strokeWidth={2.2}
                    dot={{ fill: '#1A435A', r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No historical trend audits recorded.</div>
            )}
          </div>
        </div>

        {/* 8. Average Resolution Time Trend (Existing Line Chart) */}
        <div
          className="chart-wrapper"
          title="Monthly historical analysis monitoring the average number of hours taken to close CAR and QDDR records."
        >
          <div className="chart-header">
            <div className="chart-header-left">
              <Clock size={16} color="#1A435A" />
              <h4 className="chart-title">Average Resolution Time Trend (Hours)</h4>
            </div>
            <span className="chart-badge">Cycle Time</span>
          </div>
          <div className="chart-container">
            {Array.isArray(resolutionTrend) && resolutionTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={resolutionTrend} margin={{ top: 10, right: 15, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis dataKey="month" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip content={<ResolutionTooltip />} />
                  <Legend verticalAlign="top" height={34} iconType="circle" />
                  <Line
                    type="monotone"
                    name="CAR"
                    dataKey="CAR"
                    stroke="#1A435A"
                    strokeWidth={2.2}
                    dot={{ fill: '#1A435A', r: 4 }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    name="QDDR"
                    dataKey="QDDR"
                    stroke="#0284c7"
                    strokeWidth={2.2}
                    dot={{ fill: '#0284c7', r: 4 }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No closed reports data available.</div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
