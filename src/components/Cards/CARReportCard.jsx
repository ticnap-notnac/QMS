import React, { useState } from 'react'
import {
  SquarePen,
  Trash2,
  CheckCircle2,
  Camera,
  Package,
  Tag,
  Hash,
  Layers,
  AlertCircle,
  Calendar,
  ArrowRight,
  FileText,
  ChevronRight
} from 'lucide-react'
import { formatDate, getStatusStyle } from '@/utils/themeHelpers'
import { REPORT_STATUS } from '../../../shared/constants'
import StarRatingAction from '../UI/StarRatingAction.jsx'
import ImageLightboxModal from '../Modals/ImageLightboxModal.jsx'

function CARReportCard({ car, canEdit, onSelectCar, onEditCar, onDeleteCar, onRateCar, isNewlySubmitted }) {
  const [lightboxIndex, setLightboxIndex] = useState(null)
  const requestor = car.requestor?.trim() || 'Requestor'
  const recipient = car.recipient?.trim() || 'Recipient'
  const reqDept = car.requesting_department?.trim() || 'Requesting Dept'
  const respDept = car.responsible_department?.trim() || 'Responsible Dept'
  const requestorInitial = requestor.charAt(0).toUpperCase() || 'U'
  
  const statusClean = String(car.status || '').trim().toLowerCase()
  const isClosed = statusClean === 'closed'
  const isUnderVerification = statusClean === 'under_verification'

  const issueTypeStr = car.type_of_nonconformance || car.others || '—'

  let statusBg = '#fef2f2'
  let statusColor = '#991b1b'
  let statusBorder = '1px solid #fecaca'
  let statusDot = '#ef4444'
  let statusText = 'OPEN'

  if (isClosed) {
    statusBg = '#f0fdf4'
    statusColor = '#166534'
    statusBorder = '1px solid #bbf7d0'
    statusDot = '#16a34a'
    statusText = 'CLOSED'
  } else if (isUnderVerification) {
    statusBg = '#eff6ff'
    statusColor = '#1e40af'
    statusBorder = '1px solid #bfdbfe'
    statusDot = '#2563eb'
    statusText = 'UNDER VERIFICATION'
  }

  const unifiedBadgeStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    minWidth: '90px',
    height: '28px',
    padding: '0 12px',
    borderRadius: '999px',
    fontSize: '11px',
    fontWeight: '700',
    letterSpacing: '0.4px',
    textAlign: 'center',
    boxSizing: 'border-box',
    whiteSpace: 'nowrap'
  }

  const metaTileStyle = {
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    padding: '10px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0
  }

  const metaLabelStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    fontSize: '10.5px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    color: '#64748b'
  }

  const metaValueStyle = {
    fontSize: '13.5px',
    fontWeight: 600,
    color: '#0f172a',
    lineHeight: 1.35,
    wordBreak: 'break-word'
  }

  return (
    <div
      className={`reports-card ${isNewlySubmitted ? 'newly-submitted' : ''}`}
      id={`car-report-card-${car.id}`}
      onClick={() => onSelectCar && onSelectCar(car)}
      style={{
        cursor: onSelectCar ? 'pointer' : 'default',
        borderLeft: `4px solid ${statusDot}`,
        borderRadius: '14px',
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease'
      }}
    >
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div
        className="reports-card-header"
        style={{
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid #f1f5f9',
          alignItems: 'flex-start'
        }}
      >
        <div className="reports-user-block" style={{ gap: '12px', alignItems: 'flex-start' }}>
          <div
            className="reports-avatar"
            style={{
              background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
              color: '#0369a1',
              fontWeight: 700,
              fontSize: '15px',
              border: '1px solid #bae6fd',
              flexShrink: 0
            }}
          >
            {requestorInitial}
          </div>
          <div className="reports-user-text" style={{ gap: '5px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '2px 9px',
                  borderRadius: '6px',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  letterSpacing: '0.4px'
                }}
              >
                {car.reference_no?.trim() || `CAR-${car.id}`}
              </span>
              <span style={{ fontSize: '14.5px', fontWeight: 700, color: '#0f172a' }}>
                {requestor}
              </span>
              {issueTypeStr && issueTypeStr !== '—' && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '2px 9px',
                    borderRadius: '999px',
                    background: '#fffbeb',
                    color: '#b45309',
                    border: '1px solid #fde68a',
                    fontSize: '11px',
                    fontWeight: 600
                  }}
                >
                  <AlertCircle size={11} />
                  {issueTypeStr}
                </span>
              )}
            </div>
            <div
              className="reports-user-meta"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flexWrap: 'wrap',
                fontSize: '12.5px',
                color: '#64748b'
              }}
            >
              <span style={{ fontWeight: 500, color: '#334155' }}>{reqDept}</span>
              <ArrowRight size={12} style={{ color: '#94a3b8' }} />
              <span>
                <strong style={{ color: '#334155', fontWeight: 600 }}>{respDept}</strong> ({recipient})
              </span>
              <span style={{ color: '#cbd5e1' }}>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={12} style={{ color: '#94a3b8' }} />
                {car.request_date ? new Date(car.request_date).toLocaleDateString() : '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="badges-row" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
          {isNewlySubmitted && (
            <span className="newly-submitted-badge">
              <CheckCircle2 size={13} style={{ marginRight: '4px' }} /> Just Submitted
            </span>
          )}
          {/* Status Badge */}
          <span style={{ ...unifiedBadgeStyle, background: statusBg, color: statusColor, border: statusBorder }}>
            <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: statusDot }} />
            {statusText}
          </span>
        </div>
      </div>

      {/* ── Structured Metadata Strip ──────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '10px',
          marginBottom: '14px'
        }}
      >
        <div style={metaTileStyle}>
          <div style={metaLabelStyle}><Package size={12} color="#0284c7" /> Product / Material</div>
          <div style={metaValueStyle}>{car.product_material_name?.trim() || '—'}</div>
        </div>
        <div style={metaTileStyle}>
          <div style={metaLabelStyle}><Tag size={12} color="#0284c7" /> Model / Type</div>
          <div style={metaValueStyle}>{car.model_type?.trim() || '—'}</div>
        </div>
        <div style={metaTileStyle}>
          <div style={metaLabelStyle}><Hash size={12} color="#0284c7" /> Control No.</div>
          <div style={metaValueStyle}>{car.control_no?.trim() || '—'}</div>
        </div>
        <div style={metaTileStyle}>
          <div style={metaLabelStyle}><Layers size={12} color="#0284c7" /> Affected Qty</div>
          <div style={metaValueStyle}>{String(car.affected_quantity ?? '').trim() || '—'}</div>
        </div>
      </div>

      {/* ── Nonconformance Details Callout ─────────────────────────────── */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderLeft: '3px solid #0284c7',
          borderRadius: '10px',
          padding: '12px 14px'
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            fontSize: '10.5px',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            color: '#475569',
            marginBottom: '6px'
          }}
        >
          <FileText size={12} color="#0284c7" /> Nonconformance Details
        </div>
        <div
          className="reports-workspace-text"
          style={{
            display: 'block',
            fontSize: '13.5px',
            lineHeight: 1.55,
            color: '#1e293b',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word'
          }}
        >
          {car.details_of_nonconformance || 'No details provided.'}
        </div>
      </div>

      {/* Evidence / Attachments */}
      {Array.isArray(car.evidence_urls) && car.evidence_urls.length > 0 && (
        <div style={{ marginTop: '14px', marginBottom: '14px' }}>
          <div className="reports-section-label" style={{ marginBottom: '8px' }}>
            <div className="reports-label-small" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Camera size={14} color="#0891b2" /> Evidence / Attachments ({car.evidence_urls.length})
            </div>
          </div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: car.evidence_urls.length === 1 
              ? 'minmax(0, 600px)' 
              : 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '12px'
          }}>
            {car.evidence_urls.map((url, idx) => {
              const lower = String(url || '').toLowerCase()
              const isImg = /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(lower) || lower.startsWith('data:image/')
              const label = url.startsWith('data:')
                ? `Evidence Photo ${idx + 1}`
                : decodeURIComponent(url.split('/').pop()?.split('?')[0] || `Attachment ${idx + 1}`)

              return isImg ? (
                <div
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation()
                    setLightboxIndex(idx)
                  }}
                  title="Click to expand image"
                  style={{
                    position: 'relative',
                    height: car.evidence_urls.length === 1 ? '360px' : '260px',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'scale(1.015)'
                    e.currentTarget.style.boxShadow = '0 6px 16px rgba(0,0,0,0.12)'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'scale(1)'
                    e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.06)'
                  }}
                >
                  <img
                    src={url}
                    alt={label}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      display: 'block'
                    }}
                  />
                  <div style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    padding: '8px 12px',
                    background: 'linear-gradient(transparent, rgba(15, 23, 42, 0.75))',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    pointerEvents: 'none'
                  }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {label}
                    </span>
                    <span style={{ fontSize: '11px', opacity: 0.9, flexShrink: 0, marginLeft: '8px' }}>
                      🔍 Click to expand
                    </span>
                  </div>
                </div>
              ) : (
                <a
                  key={idx}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#0891b2',
                    fontSize: '13px',
                    fontWeight: 600,
                    textDecoration: 'none'
                  }}
                >
                  📄 {label}
                </a>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Action row ──────────────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginTop: '14px',
          paddingTop: '12px',
          borderTop: '1px solid #f1f5f9',
          flexWrap: 'wrap'
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '12px',
            fontWeight: 600,
            color: '#0284c7'
          }}
        >
          View full report &amp; CAPA <ChevronRight size={14} />
        </span>

        {isClosed ? (
          <div className="action-btn-row" style={{ marginTop: 0 }} onClick={(e) => e.stopPropagation()}>
            <StarRatingAction
              myRating={car.my_rating}
              averageRating={car.average_rating}
              ratingsCount={car.ratings_count}
              onRate={onRateCar ? (rating) => onRateCar(car.id, rating) : null}
            />
          </div>
        ) : canEdit ? (
          <div className="action-btn-row" style={{ marginTop: 0 }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="btn-action-icon"
              onClick={() => onEditCar && onEditCar(car)}
              title="Edit report"
            >
              <SquarePen size={16} />
            </button>
            <button
              type="button"
              className="btn-action-icon-danger"
              onClick={() => onDeleteCar && onDeleteCar(car.id)}
              title="Delete report"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ) : null}
      </div>

      {/* Lightbox Modal */}
      <ImageLightboxModal
        isOpen={lightboxIndex !== null}
        onClose={() => setLightboxIndex(null)}
        images={car.evidence_urls}
        initialIndex={lightboxIndex ?? 0}
        title={car.car_number || `CAR-${car.id}`}
      />
    </div>
  )
}

export default CARReportCard
