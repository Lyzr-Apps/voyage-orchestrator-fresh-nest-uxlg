'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import { useScheduler, cronToHuman, getScheduleLogs, pauseSchedule, resumeSchedule, triggerScheduleNow } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import { RiDashboardLine, RiShipLine, RiAlertLine, RiFileListLine, RiTimeLine, RiRefreshLine, RiSearchLine, RiArrowRightSLine, RiCheckLine, RiCloseLine, RiErrorWarningLine, RiInformationLine, RiPlayLine, RiPauseLine, RiArrowDownSLine, RiArrowUpSLine, RiNotification3Line, RiUserLine, RiAnchorLine, RiShieldCheckLine, RiMenuLine } from 'react-icons/ri'

// ─── Constants ───────────────────────────────────────────────────────────────
const LIFECYCLE_ORCHESTRATOR_ID = '699f09d05629bdc046edf1bf'
const ALERT_ESCALATION_ID = '699f09ee8330198bb4d9233e'
const EXCEPTION_RESOLUTION_ID = '699f09efc61c0a345682d8a6'

const LIFECYCLE_STAGES = [
  'Pre-Fixture', 'Fixture Confirmed', 'Subjects Lifted', 'Charter Party Signed',
  'Vessel Nominated', 'Laycan Window', 'Cargo Operations', 'Hire Commenced',
  'On-Hire', 'Voyage Tracking', 'Discharge', 'Off-Hire', 'Settlement', 'Closed'
]

type NavScreen = 'command' | 'fleet' | 'alerts' | 'audit' | 'schedules'

// ─── Types ───────────────────────────────────────────────────────────────────
interface VesselAffected {
  vessel_id: string
  vessel_name: string
  stage_transition: string
  confidence_score: number
  tasks_updated: number
  requires_review: boolean
}

interface ExceptionItem {
  vessel_id: string
  vessel_name: string
  exception_type: string
  description: string
  severity: string
}

interface OrchestratorResult {
  processing_id: string
  timestamp: string
  signals_summary: {
    total_signals: number
    sources: string[]
  }
  inference_summary: {
    total_processed: number
    auto_approved: number
    flagged_for_review: number
    average_confidence: number
  }
  updates_summary: {
    total_updates: number
    successful: number
    failed: number
  }
  vessels_affected: VesselAffected[]
  exceptions: ExceptionItem[]
}

interface AlertItem {
  alert_id: string
  severity: string
  vessel_id: string
  vessel_name: string
  task_name: string
  alert_type: string
  description: string
  deadline: string
  time_remaining: string
  value_at_risk: string
  recommended_action: string
}

interface AlertResult {
  scan_timestamp: string
  total_vessels_scanned: number
  alerts: AlertItem[]
  summary: {
    critical_count: number
    warning_count: number
    info_count: number
    total_value_at_risk: string
  }
}

interface ExceptionContext {
  current_state: string
  conflicting_data: string
  timeline: string
  affected_tasks: string[]
}

interface RecommendedAction {
  action_id: string
  action: string
  rationale: string
  impact: string
  confidence: number
}

interface ExceptionResolution {
  exception_id: string
  vessel_id: string
  vessel_name: string
  exception_type: string
  context: ExceptionContext
  recommended_actions: RecommendedAction[]
  resolution_summary: string
}

interface AuditEntry {
  id: string
  timestamp: string
  vessel: string
  task: string
  action: string
  agent: string
  confidence: number
  source: string
}

// ─── Sample Data ─────────────────────────────────────────────────────────────
const SAMPLE_ORCHESTRATOR: OrchestratorResult = {
  processing_id: 'PROC-2026-0225-001',
  timestamp: '2026-02-25T14:30:00Z',
  signals_summary: { total_signals: 47, sources: ['Email', 'ERP-SAP', 'Port Authority', 'AIS Feed'] },
  inference_summary: { total_processed: 47, auto_approved: 39, flagged_for_review: 8, average_confidence: 0.87 },
  updates_summary: { total_updates: 39, successful: 37, failed: 2 },
  vessels_affected: [
    { vessel_id: 'V-001', vessel_name: 'MV Nordic Star', stage_transition: 'Fixture Confirmed -> Subjects Lifted', confidence_score: 0.94, tasks_updated: 5, requires_review: false },
    { vessel_id: 'V-002', vessel_name: 'MV Pacific Horizon', stage_transition: 'Laycan Window -> Cargo Operations', confidence_score: 0.72, tasks_updated: 3, requires_review: true },
    { vessel_id: 'V-003', vessel_name: 'MV Atlantic Voyager', stage_transition: 'On-Hire -> Voyage Tracking', confidence_score: 0.91, tasks_updated: 4, requires_review: false },
    { vessel_id: 'V-004', vessel_name: 'MV Baltic Carrier', stage_transition: 'Charter Party Signed -> Vessel Nominated', confidence_score: 0.68, tasks_updated: 2, requires_review: true },
    { vessel_id: 'V-005', vessel_name: 'MV Indian Ocean', stage_transition: 'Discharge -> Off-Hire', confidence_score: 0.96, tasks_updated: 6, requires_review: false },
  ],
  exceptions: [
    { vessel_id: 'V-002', vessel_name: 'MV Pacific Horizon', exception_type: 'Conflicting Signal', description: 'ERP shows cargo loaded but port authority reports vessel still at anchorage', severity: 'warning' },
    { vessel_id: 'V-004', vessel_name: 'MV Baltic Carrier', exception_type: 'Missing Documentation', description: 'Charter party document not found in system despite stage transition signal', severity: 'critical' },
  ]
}

const SAMPLE_ALERTS: AlertResult = {
  scan_timestamp: '2026-02-25T14:35:00Z',
  total_vessels_scanned: 12,
  alerts: [
    { alert_id: 'ALR-001', severity: 'critical', vessel_id: 'V-004', vessel_name: 'MV Baltic Carrier', task_name: 'Charter Party Upload', alert_type: 'overdue_milestone', description: 'Charter party documentation overdue by 48 hours', deadline: '2026-02-23T00:00:00Z', time_remaining: '-48h', value_at_risk: '$125,000', recommended_action: 'Escalate to operations manager and legal team immediately' },
    { alert_id: 'ALR-002', severity: 'critical', vessel_id: 'V-006', vessel_name: 'MV Red Sea Trader', task_name: 'Laycan Confirmation', alert_type: 'deadline_proximity', description: 'Laycan window opens in 6 hours, no confirmation received', deadline: '2026-02-25T20:00:00Z', time_remaining: '6h', value_at_risk: '$340,000', recommended_action: 'Contact charterer broker for immediate confirmation' },
    { alert_id: 'ALR-003', severity: 'warning', vessel_id: 'V-002', vessel_name: 'MV Pacific Horizon', task_name: 'Cargo Manifest Reconciliation', alert_type: 'stalled_task', description: 'Cargo manifest has not been updated for 72 hours', deadline: '2026-02-26T12:00:00Z', time_remaining: '22h', value_at_risk: '$85,000', recommended_action: 'Follow up with vessel agent for updated manifest' },
    { alert_id: 'ALR-004', severity: 'warning', vessel_id: 'V-007', vessel_name: 'MV Cape Fortune', task_name: 'Insurance Certificate', alert_type: 'deadline_proximity', description: 'Insurance certificate renewal due in 3 days', deadline: '2026-02-28T00:00:00Z', time_remaining: '3d', value_at_risk: '$50,000', recommended_action: 'Contact P&I club for certificate renewal' },
    { alert_id: 'ALR-005', severity: 'info', vessel_id: 'V-005', vessel_name: 'MV Indian Ocean', task_name: 'Off-Hire Survey', alert_type: 'upcoming_milestone', description: 'Off-hire survey scheduled in 5 days', deadline: '2026-03-02T08:00:00Z', time_remaining: '5d', value_at_risk: '$15,000', recommended_action: 'Confirm surveyor appointment and notify vessel master' },
  ],
  summary: { critical_count: 2, warning_count: 2, info_count: 1, total_value_at_risk: '$615,000' }
}

const SAMPLE_AUDIT: AuditEntry[] = [
  { id: 'AUD-001', timestamp: '2026-02-25T14:30:12Z', vessel: 'MV Nordic Star', task: 'Subjects Lifted', action: 'Auto-completed', agent: 'Lifecycle Orchestrator', confidence: 0.94, source: 'Email' },
  { id: 'AUD-002', timestamp: '2026-02-25T14:30:15Z', vessel: 'MV Atlantic Voyager', task: 'Voyage Tracking', action: 'Auto-completed', agent: 'Lifecycle Orchestrator', confidence: 0.91, source: 'AIS Feed' },
  { id: 'AUD-003', timestamp: '2026-02-25T14:30:18Z', vessel: 'MV Pacific Horizon', task: 'Cargo Operations', action: 'Flagged for review', agent: 'Stage Inference', confidence: 0.72, source: 'ERP-SAP' },
  { id: 'AUD-004', timestamp: '2026-02-25T14:30:22Z', vessel: 'MV Baltic Carrier', task: 'Vessel Nominated', action: 'Flagged for review', agent: 'Stage Inference', confidence: 0.68, source: 'Email' },
  { id: 'AUD-005', timestamp: '2026-02-25T14:30:25Z', vessel: 'MV Indian Ocean', task: 'Off-Hire', action: 'Auto-completed', agent: 'Lifecycle Orchestrator', confidence: 0.96, source: 'Port Authority' },
]

// ─── Helpers ─────────────────────────────────────────────────────────────────
function parseAgentResponse(result: AIAgentResponse) {
  if (!result.success) return null
  let data = result?.response?.result as any
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { /* keep as-is */ }
  }
  if (data?.result && typeof data.result === 'object') {
    data = data.result
  }
  return data
}

function formatTimestamp(ts: string | undefined | null): string {
  if (!ts) return '--'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  } catch { return String(ts) }
}

function severityColor(severity: string | undefined): string {
  const s = (severity ?? '').toLowerCase()
  if (s === 'critical') return 'bg-red-500/20 text-red-400 border-red-500/30'
  if (s === 'warning') return 'bg-amber-500/20 text-amber-400 border-amber-500/30'
  if (s === 'info') return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
  return 'bg-blue-500/20 text-blue-400 border-blue-500/30'
}

function severityDot(severity: string | undefined): string {
  const s = (severity ?? '').toLowerCase()
  if (s === 'critical') return 'bg-red-500'
  if (s === 'warning') return 'bg-amber-500'
  if (s === 'info') return 'bg-emerald-500'
  return 'bg-blue-500'
}

function confidenceBarColor(score: number): string {
  if (score >= 0.9) return 'bg-emerald-500'
  if (score >= 0.75) return 'bg-blue-500'
  if (score >= 0.6) return 'bg-amber-500'
  return 'bg-red-500'
}

function stageIndex(transition: string): number {
  const parts = transition.split('->')
  const target = (parts[parts.length - 1] ?? '').trim()
  const idx = LIFECYCLE_STAGES.findIndex(s => s.toLowerCase() === target.toLowerCase())
  return idx >= 0 ? idx : 0
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-xs mt-2 mb-0.5">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-sm mt-2 mb-0.5">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-3 list-disc text-xs">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-3 list-decimal text-xs">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-0.5" />
        return <p key={i} className="text-xs">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part)
}

// ─── ErrorBoundary ───────────────────────────────────────────────────────────
class PageErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground rounded-sm text-sm">Try again</button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="animate-spin">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="31.4 31.4" strokeLinecap="round" />
    </svg>
  )
}

function MetricCard({ label, value, icon, accent }: { label: string; value: string | number; icon: React.ReactNode; accent?: string }) {
  return (
    <div className="bg-card border border-border rounded-sm p-3 flex items-center gap-3">
      <div className={`w-9 h-9 rounded-sm flex items-center justify-center text-sm ${accent ?? 'bg-primary/15 text-primary'}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-lg font-semibold tracking-tight leading-none">{value}</div>
        <div className="text-[11px] text-muted-foreground tracking-tight mt-0.5">{label}</div>
      </div>
    </div>
  )
}

function SeverityBadge({ severity }: { severity: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-semibold uppercase tracking-wider border ${severityColor(severity)}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${severityDot(severity)}`} />
      {severity}
    </span>
  )
}

function ToggleSwitch({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button onClick={onChange} disabled={disabled} className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${checked ? 'bg-emerald-500' : 'bg-muted'} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
    </button>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────
export default function Page() {
  const [activeScreen, setActiveScreen] = useState<NavScreen>('command')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [showSample, setShowSample] = useState(false)

  // Orchestrator
  const [orchResults, setOrchResults] = useState<OrchestratorResult[]>([])
  const [orchLoading, setOrchLoading] = useState(false)
  const [orchError, setOrchError] = useState<string | null>(null)

  // Alerts
  const [alertResults, setAlertResults] = useState<AlertResult[]>([])
  const [alertLoading, setAlertLoading] = useState(false)
  const [alertError, setAlertError] = useState<string | null>(null)

  // Exception
  const [exceptionResult, setExceptionResult] = useState<ExceptionResolution | null>(null)
  const [exceptionLoading, setExceptionLoading] = useState(false)
  const [exceptionError, setExceptionError] = useState<string | null>(null)

  // Audit
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([])

  // Active Agent
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Fleet
  const [fleetSearch, setFleetSearch] = useState('')
  const [fleetStageFilter, setFleetStageFilter] = useState('all')
  const [fleetRiskFilter, setFleetRiskFilter] = useState('all')
  const [expandedVessel, setExpandedVessel] = useState<string | null>(null)

  // Alert Filters
  const [alertSeverityFilter, setAlertSeverityFilter] = useState('all')

  // Audit Filters
  const [auditSearch, setAuditSearch] = useState('')
  const [auditActionFilter, setAuditActionFilter] = useState('all')

  // Schedules
  const { schedules, loading: schedLoading, error: schedError, fetchSchedules, toggleSchedule } = useScheduler()
  const [schedLogs, setSchedLogs] = useState<Record<string, ExecutionLog[]>>({})
  const [schedLogsLoading, setSchedLogsLoading] = useState<Record<string, boolean>>({})
  const [expandedSchedule, setExpandedSchedule] = useState<string | null>(null)
  const [schedActionLoading, setSchedActionLoading] = useState<string | null>(null)

  // Init
  const initRef = useRef(false)
  useEffect(() => {
    if (!initRef.current) {
      initRef.current = true
      fetchSchedules()
    }
  }, [fetchSchedules])

  // ── Derived data ──
  const currentOrch = showSample ? SAMPLE_ORCHESTRATOR : (orchResults.length > 0 ? orchResults[orchResults.length - 1] : null)
  const currentAlerts = showSample ? SAMPLE_ALERTS : (alertResults.length > 0 ? alertResults[alertResults.length - 1] : null)
  const currentAudit = showSample ? SAMPLE_AUDIT : auditLog

  const allVessels: VesselAffected[] = showSample
    ? SAMPLE_ORCHESTRATOR.vessels_affected
    : orchResults.reduce<VesselAffected[]>((acc, r) => {
        const vessels = Array.isArray(r?.vessels_affected) ? r.vessels_affected : []
        vessels.forEach(v => {
          const idx = acc.findIndex(a => a.vessel_id === v.vessel_id)
          if (idx >= 0) { acc[idx] = v } else { acc.push(v) }
        })
        return acc
      }, [])

  const allAlerts: AlertItem[] = showSample
    ? SAMPLE_ALERTS.alerts
    : alertResults.reduce<AlertItem[]>((acc, r) => {
        const alerts = Array.isArray(r?.alerts) ? r.alerts : []
        alerts.forEach(a => {
          if (!acc.find(x => x.alert_id === a.alert_id)) acc.push(a)
        })
        return acc
      }, [])

  const activeVesselCount = allVessels.length
  const autoCompletedToday = currentOrch?.inference_summary?.auto_approved ?? 0
  const pendingConfirmations = currentOrch?.inference_summary?.flagged_for_review ?? 0
  const criticalAlerts = currentAlerts?.summary?.critical_count ?? 0

  const filteredVessels = allVessels.filter(v => {
    const matchSearch = !fleetSearch || (v.vessel_name ?? '').toLowerCase().includes(fleetSearch.toLowerCase()) || (v.vessel_id ?? '').toLowerCase().includes(fleetSearch.toLowerCase())
    const matchStage = fleetStageFilter === 'all' || (v.stage_transition ?? '').toLowerCase().includes(fleetStageFilter.toLowerCase())
    const matchRisk = fleetRiskFilter === 'all' || (fleetRiskFilter === 'review' && v.requires_review) || (fleetRiskFilter === 'ok' && !v.requires_review)
    return matchSearch && matchStage && matchRisk
  })

  const filteredAlerts = allAlerts.filter(a => {
    if (alertSeverityFilter === 'all') return true
    return (a.severity ?? '').toLowerCase() === alertSeverityFilter
  })

  const filteredAudit = currentAudit.filter(e => {
    const matchSearch = !auditSearch || (e.vessel ?? '').toLowerCase().includes(auditSearch.toLowerCase()) || (e.task ?? '').toLowerCase().includes(auditSearch.toLowerCase())
    const matchAction = auditActionFilter === 'all' || (e.action ?? '').toLowerCase().includes(auditActionFilter.toLowerCase())
    return matchSearch && matchAction
  })

  // ── Agent Calls ──
  const handleProcessSignals = useCallback(async () => {
    setOrchLoading(true)
    setOrchError(null)
    setActiveAgentId(LIFECYCLE_ORCHESTRATOR_ID)
    try {
      const result = await callAIAgent(
        'Process all incoming vessel signals from email and ERP feeds. Ingest, infer stage transitions, and formulate status updates for all active vessels.',
        LIFECYCLE_ORCHESTRATOR_ID
      )
      setActiveAgentId(null)
      const data = parseAgentResponse(result)
      if (data) {
        const parsed = data as OrchestratorResult
        setOrchResults(prev => [...prev, parsed])
        const vessels = Array.isArray(parsed?.vessels_affected) ? parsed.vessels_affected : []
        const newEntries: AuditEntry[] = vessels.map((v, i) => ({
          id: `AUD-${Date.now()}-${i}`,
          timestamp: parsed?.timestamp ?? new Date().toISOString(),
          vessel: v.vessel_name ?? 'Unknown',
          task: (v.stage_transition ?? '').split('->').pop()?.trim() ?? 'Unknown',
          action: v.requires_review ? 'Flagged for review' : 'Auto-completed',
          agent: 'Lifecycle Orchestrator',
          confidence: v.confidence_score ?? 0,
          source: Array.isArray(parsed?.signals_summary?.sources) ? (parsed.signals_summary.sources[0] ?? 'System') : 'System',
        }))
        setAuditLog(prev => [...newEntries, ...prev])
      } else {
        setOrchError(result?.error ?? 'Failed to parse orchestrator response')
      }
    } catch (err) {
      setOrchError(err instanceof Error ? err.message : 'Network error')
      setActiveAgentId(null)
    }
    setOrchLoading(false)
  }, [])

  const handleScanAlerts = useCallback(async () => {
    setAlertLoading(true)
    setAlertError(null)
    setActiveAgentId(ALERT_ESCALATION_ID)
    try {
      const result = await callAIAgent(
        'Scan all active vessels for deadline proximity, stalled tasks, overdue milestones, and financial risk. Generate prioritized alert queue with severity levels and value-at-risk metrics.',
        ALERT_ESCALATION_ID
      )
      setActiveAgentId(null)
      const data = parseAgentResponse(result)
      if (data) {
        const parsed = data as AlertResult
        setAlertResults(prev => [...prev, parsed])
        const alerts = Array.isArray(parsed?.alerts) ? parsed.alerts : []
        const newEntries: AuditEntry[] = alerts.slice(0, 5).map((a, i) => ({
          id: `AUD-ALR-${Date.now()}-${i}`,
          timestamp: parsed?.scan_timestamp ?? new Date().toISOString(),
          vessel: a.vessel_name ?? 'Unknown',
          task: a.task_name ?? 'Unknown',
          action: `Alert: ${a.severity ?? 'unknown'}`,
          agent: 'Alert & Escalation',
          confidence: 1,
          source: 'Alert Scan',
        }))
        setAuditLog(prev => [...newEntries, ...prev])
      } else {
        setAlertError(result?.error ?? 'Failed to parse alert response')
      }
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Network error')
      setActiveAgentId(null)
    }
    setAlertLoading(false)
  }, [])

  const handleResolveException = useCallback(async (exception: ExceptionItem) => {
    setExceptionLoading(true)
    setExceptionError(null)
    setActiveAgentId(EXCEPTION_RESOLUTION_ID)
    try {
      const result = await callAIAgent(
        `Resolve exception for vessel ${exception.vessel_name ?? 'Unknown'} (${exception.vessel_id ?? ''}): ${exception.exception_type ?? 'Unknown'} - ${exception.description ?? ''}. Analyze the conflict, determine root cause, and provide recommended resolution actions.`,
        EXCEPTION_RESOLUTION_ID
      )
      setActiveAgentId(null)
      const data = parseAgentResponse(result)
      if (data) {
        setExceptionResult(data as ExceptionResolution)
        setAuditLog(prev => [{
          id: `AUD-EXC-${Date.now()}`,
          timestamp: new Date().toISOString(),
          vessel: exception.vessel_name ?? 'Unknown',
          task: exception.exception_type ?? 'Exception',
          action: 'Exception resolved',
          agent: 'Exception Resolution',
          confidence: 1,
          source: 'Manual',
        }, ...prev])
      } else {
        setExceptionError(result?.error ?? 'Failed to parse exception response')
      }
    } catch (err) {
      setExceptionError(err instanceof Error ? err.message : 'Network error')
      setActiveAgentId(null)
    }
    setExceptionLoading(false)
  }, [])

  // ── Schedule Helpers ──
  const loadScheduleLogs = useCallback(async (scheduleId: string) => {
    setSchedLogsLoading(prev => ({ ...prev, [scheduleId]: true }))
    const result = await getScheduleLogs(scheduleId, { limit: 10 })
    if (result.success) {
      setSchedLogs(prev => ({ ...prev, [scheduleId]: result.executions }))
    }
    setSchedLogsLoading(prev => ({ ...prev, [scheduleId]: false }))
  }, [])

  const handleToggleSchedule = useCallback(async (schedule: Schedule) => {
    setSchedActionLoading(schedule.id)
    if (schedule.is_active) {
      await pauseSchedule(schedule.id)
    } else {
      await resumeSchedule(schedule.id)
    }
    await fetchSchedules()
    setSchedActionLoading(null)
  }, [fetchSchedules])

  const handleTriggerSchedule = useCallback(async (scheduleId: string) => {
    setSchedActionLoading(scheduleId)
    await triggerScheduleNow(scheduleId)
    await fetchSchedules()
    setSchedActionLoading(null)
  }, [fetchSchedules])

  // Nav items
  const navItems: { id: NavScreen; label: string; icon: React.ReactNode }[] = [
    { id: 'command', label: 'Command Center', icon: <RiDashboardLine size={18} /> },
    { id: 'fleet', label: 'Vessel Fleet', icon: <RiShipLine size={18} /> },
    { id: 'alerts', label: 'Alerts', icon: <RiAlertLine size={18} /> },
    { id: 'audit', label: 'Audit Log', icon: <RiFileListLine size={18} /> },
    { id: 'schedules', label: 'Schedules', icon: <RiTimeLine size={18} /> },
  ]

  const agents = [
    { id: LIFECYCLE_ORCHESTRATOR_ID, name: 'Lifecycle Orchestrator', desc: 'Signal ingestion, stage inference, status updates' },
    { id: ALERT_ESCALATION_ID, name: 'Alert & Escalation', desc: 'Deadline monitoring, risk alerts' },
    { id: EXCEPTION_RESOLUTION_ID, name: 'Exception Resolution', desc: 'Conflict analysis, resolution actions' },
  ]

  return (
    <PageErrorBoundary>
      <div className="min-h-screen bg-background text-foreground font-sans flex">
        {/* ── Sidebar ── */}
        <aside className={`${sidebarOpen ? 'w-52' : 'w-0'} flex-shrink-0 bg-[hsl(220,24%,8%)] border-r border-[hsl(220,18%,15%)] flex flex-col transition-all duration-200 overflow-hidden`}>
          <div className="h-12 flex items-center px-4 border-b border-[hsl(220,18%,15%)] flex-shrink-0">
            <RiAnchorLine size={20} className="text-primary mr-2 flex-shrink-0" />
            <span className="text-sm font-semibold tracking-tight whitespace-nowrap">VLM</span>
          </div>
          <nav className="flex-1 py-2 overflow-y-auto">
            {navItems.map(item => (
              <button key={item.id} onClick={() => setActiveScreen(item.id)} className={`w-full flex items-center gap-2.5 px-4 py-2 text-xs tracking-tight transition-colors whitespace-nowrap ${activeScreen === item.id ? 'bg-[hsl(220,15%,15%)] text-foreground font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-[hsl(220,15%,12%)]'}`}>
                {item.icon}
                {item.label}
                {item.id === 'alerts' && criticalAlerts > 0 && (
                  <span className="ml-auto bg-red-500/20 text-red-400 text-[10px] font-semibold px-1.5 py-0.5 rounded-sm">{criticalAlerts}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="px-3 py-3 border-t border-[hsl(220,18%,15%)] flex-shrink-0">
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2 font-medium whitespace-nowrap">Agents</div>
            {agents.map(a => (
              <div key={a.id} className="flex items-center gap-2 mb-1.5 last:mb-0">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${activeAgentId === a.id ? 'bg-emerald-400 animate-pulse' : 'bg-muted-foreground/40'}`} />
                <div className="min-w-0">
                  <div className="text-[10px] font-medium truncate">{a.name}</div>
                  <div className="text-[9px] text-muted-foreground truncate">{a.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* ── Main ── */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Header */}
          <header className="h-12 flex items-center justify-between px-4 border-b border-border bg-card flex-shrink-0">
            <div className="flex items-center gap-3">
              <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-muted-foreground hover:text-foreground transition-colors">
                <RiMenuLine size={18} />
              </button>
              <h1 className="text-sm font-semibold tracking-tight">Vessel Lifecycle Manager</h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground">Sample Data</span>
                <ToggleSwitch checked={showSample} onChange={() => setShowSample(!showSample)} />
              </div>
              <button className="text-muted-foreground hover:text-foreground relative transition-colors">
                <RiNotification3Line size={18} />
                {criticalAlerts > 0 && <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full" />}
              </button>
              <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center">
                <RiUserLine size={14} className="text-muted-foreground" />
              </div>
            </div>
          </header>

          {/* Content */}
          <main className="flex-1 overflow-y-auto p-4">

            {/* ════════ COMMAND CENTER ════════ */}
            {activeScreen === 'command' && (
              <div className="space-y-4">
                {/* Metrics */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <MetricCard label="Active Vessels" value={activeVesselCount} icon={<RiShipLine size={18} />} accent="bg-blue-500/15 text-blue-400" />
                  <MetricCard label="Auto-Completed Today" value={autoCompletedToday} icon={<RiCheckLine size={18} />} accent="bg-emerald-500/15 text-emerald-400" />
                  <MetricCard label="Pending Confirmations" value={pendingConfirmations} icon={<RiErrorWarningLine size={18} />} accent="bg-amber-500/15 text-amber-400" />
                  <MetricCard label="Critical Alerts" value={criticalAlerts} icon={<RiAlertLine size={18} />} accent="bg-red-500/15 text-red-400" />
                </div>

                {/* Two-Column */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Activity Feed */}
                  <div className="bg-card border border-border rounded-sm">
                    <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                      <span className="text-xs font-semibold tracking-tight">Activity Feed</span>
                      {orchLoading && <Spinner size={14} />}
                    </div>
                    <div className="max-h-[380px] overflow-y-auto">
                      {orchError && <div className="px-3 py-2 text-xs text-red-400 bg-red-500/5">{orchError}</div>}
                      {currentOrch ? (
                        <div className="p-3 space-y-3">
                          {/* Processing Summary */}
                          <div className="bg-secondary/50 rounded-sm p-2">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-medium text-muted-foreground">Processing ID</span>
                              <span className="text-[10px] text-muted-foreground">{formatTimestamp(currentOrch.timestamp)}</span>
                            </div>
                            <div className="text-xs font-medium">{currentOrch.processing_id ?? '--'}</div>
                            <div className="flex gap-3 mt-1.5 text-[10px] text-muted-foreground flex-wrap">
                              <span>{currentOrch.signals_summary?.total_signals ?? 0} signals</span>
                              <span>{currentOrch.inference_summary?.auto_approved ?? 0} auto</span>
                              <span>{currentOrch.inference_summary?.flagged_for_review ?? 0} flagged</span>
                              <span>Avg conf: {((currentOrch.inference_summary?.average_confidence ?? 0) * 100).toFixed(0)}%</span>
                            </div>
                            {Array.isArray(currentOrch.signals_summary?.sources) && currentOrch.signals_summary.sources.length > 0 && (
                              <div className="flex gap-1 mt-1.5 flex-wrap">
                                {currentOrch.signals_summary.sources.map((s, i) => (
                                  <span key={i} className="text-[9px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-sm">{s}</span>
                                ))}
                              </div>
                            )}
                            <div className="flex gap-3 mt-1.5 text-[10px]">
                              <span className="text-emerald-400">{currentOrch.updates_summary?.successful ?? 0} updated</span>
                              {(currentOrch.updates_summary?.failed ?? 0) > 0 && <span className="text-red-400">{currentOrch.updates_summary.failed} failed</span>}
                            </div>
                          </div>
                          {/* Vessels */}
                          {Array.isArray(currentOrch.vessels_affected) && currentOrch.vessels_affected.map((v, i) => (
                            <div key={v.vessel_id ?? i} className={`border rounded-sm p-2 ${v.requires_review ? 'border-amber-500/30 bg-amber-500/5' : 'border-border'}`}>
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium">{v.vessel_name ?? 'Unknown'}</span>
                                {v.requires_review && <span className="text-[10px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded-sm font-medium">Review</span>}
                              </div>
                              <div className="text-[10px] text-muted-foreground mt-0.5">{v.stage_transition ?? '--'}</div>
                              <div className="flex items-center gap-3 mt-1.5">
                                <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${confidenceBarColor(v.confidence_score ?? 0)}`} style={{ width: `${(v.confidence_score ?? 0) * 100}%` }} />
                                </div>
                                <span className="text-[10px] text-muted-foreground w-8 text-right">{((v.confidence_score ?? 0) * 100).toFixed(0)}%</span>
                                <span className="text-[10px] text-muted-foreground">{v.tasks_updated ?? 0} tasks</span>
                              </div>
                            </div>
                          ))}
                          {/* Exceptions */}
                          {Array.isArray(currentOrch.exceptions) && currentOrch.exceptions.length > 0 && (
                            <div className="space-y-2">
                              <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Exceptions</div>
                              {currentOrch.exceptions.map((ex, i) => (
                                <div key={i} className="border border-red-500/20 bg-red-500/5 rounded-sm p-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium">{ex.vessel_name ?? 'Unknown'}</span>
                                    <SeverityBadge severity={ex.severity ?? 'warning'} />
                                  </div>
                                  <div className="text-[10px] text-muted-foreground mt-0.5">{ex.exception_type ?? '--'}</div>
                                  <div className="text-[10px] text-muted-foreground mt-0.5">{ex.description ?? '--'}</div>
                                  <button onClick={() => handleResolveException(ex)} disabled={exceptionLoading} className="mt-1.5 text-[10px] text-primary hover:underline disabled:opacity-50">
                                    {exceptionLoading ? 'Resolving...' : 'Resolve Exception'}
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="p-6 text-center text-muted-foreground">
                          <RiShipLine size={28} className="mx-auto mb-2 opacity-40" />
                          <div className="text-xs">No activity data yet</div>
                          <div className="text-[10px] mt-1">Click &quot;Process Signals&quot; to ingest vessel data</div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Alert Queue */}
                  <div className="bg-card border border-border rounded-sm">
                    <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                      <span className="text-xs font-semibold tracking-tight">Alert Queue</span>
                      {alertLoading && <Spinner size={14} />}
                    </div>
                    <div className="max-h-[380px] overflow-y-auto">
                      {alertError && <div className="px-3 py-2 text-xs text-red-400 bg-red-500/5">{alertError}</div>}
                      {currentAlerts ? (
                        <div className="p-3 space-y-2">
                          <div className="flex gap-3 text-[10px] mb-2 flex-wrap">
                            <span className="text-red-400">{currentAlerts.summary?.critical_count ?? 0} Critical</span>
                            <span className="text-amber-400">{currentAlerts.summary?.warning_count ?? 0} Warning</span>
                            <span className="text-emerald-400">{currentAlerts.summary?.info_count ?? 0} Info</span>
                            <span className="ml-auto text-muted-foreground">Risk: {currentAlerts.summary?.total_value_at_risk ?? '--'}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground mb-1">{currentAlerts.total_vessels_scanned ?? 0} vessels scanned at {formatTimestamp(currentAlerts.scan_timestamp)}</div>
                          {Array.isArray(currentAlerts.alerts) && currentAlerts.alerts.slice(0, 10).map((a, i) => (
                            <div key={a.alert_id ?? i} className="border border-border rounded-sm p-2">
                              <div className="flex items-center justify-between mb-0.5">
                                <SeverityBadge severity={a.severity ?? 'info'} />
                                <span className="text-[10px] text-muted-foreground">{a.time_remaining ?? '--'}</span>
                              </div>
                              <div className="text-xs font-medium">{a.vessel_name ?? 'Unknown'}</div>
                              <div className="text-[10px] text-muted-foreground">{a.task_name ?? '--'}</div>
                              <div className="text-[10px] text-muted-foreground mt-0.5">{a.description ?? '--'}</div>
                              <div className="flex items-center justify-between mt-1.5 text-[10px]">
                                <span className="text-amber-400">{a.value_at_risk ?? '--'}</span>
                                <span className="text-muted-foreground">{a.alert_type ?? '--'}</span>
                              </div>
                              {a.recommended_action && (
                                <div className="text-[10px] text-primary mt-1 bg-primary/5 rounded-sm px-1.5 py-1">{a.recommended_action}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-6 text-center text-muted-foreground">
                          <RiAlertLine size={28} className="mx-auto mb-2 opacity-40" />
                          <div className="text-xs">No alerts scanned yet</div>
                          <div className="text-[10px] mt-1">Click &quot;Scan Now&quot; to check for alerts</div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Exception Resolution Panel */}
                {(exceptionResult || exceptionError) && (
                  <div className="bg-card border border-border rounded-sm p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold tracking-tight">Exception Resolution</span>
                      <button onClick={() => { setExceptionResult(null); setExceptionError(null) }} className="text-muted-foreground hover:text-foreground transition-colors"><RiCloseLine size={16} /></button>
                    </div>
                    {exceptionError && <div className="text-xs text-red-400 mb-2 bg-red-500/5 rounded-sm px-2 py-1">{exceptionError}</div>}
                    {exceptionResult && (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <div className="text-[10px] text-muted-foreground mb-0.5">Vessel</div>
                            <div className="text-xs font-medium">{exceptionResult.vessel_name ?? '--'} ({exceptionResult.vessel_id ?? '--'})</div>
                            <div className="text-[10px] text-muted-foreground mt-1 mb-0.5">Type</div>
                            <div className="text-xs">{exceptionResult.exception_type ?? '--'}</div>
                            <div className="text-[10px] text-muted-foreground mt-1 mb-0.5">Exception ID</div>
                            <div className="text-xs font-mono text-muted-foreground">{exceptionResult.exception_id ?? '--'}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-muted-foreground mb-0.5">Context</div>
                            <div className="text-xs"><span className="text-muted-foreground">State: </span>{exceptionResult.context?.current_state ?? '--'}</div>
                            <div className="text-xs mt-0.5"><span className="text-muted-foreground">Conflict: </span>{exceptionResult.context?.conflicting_data ?? '--'}</div>
                            <div className="text-xs mt-0.5"><span className="text-muted-foreground">Timeline: </span>{exceptionResult.context?.timeline ?? '--'}</div>
                            {Array.isArray(exceptionResult.context?.affected_tasks) && exceptionResult.context.affected_tasks.length > 0 && (
                              <div className="flex gap-1 mt-1.5 flex-wrap">
                                {exceptionResult.context.affected_tasks.map((t, i) => (
                                  <span key={i} className="text-[9px] bg-amber-500/10 text-amber-400 px-1.5 py-0.5 rounded-sm">{t}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        {Array.isArray(exceptionResult.recommended_actions) && exceptionResult.recommended_actions.length > 0 && (
                          <div className="mt-3 space-y-2">
                            <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Recommended Actions</div>
                            {exceptionResult.recommended_actions.map((act, i) => (
                              <div key={act.action_id ?? i} className="border border-border rounded-sm p-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium">{act.action ?? '--'}</span>
                                  <span className="text-[10px] text-muted-foreground">{((act.confidence ?? 0) * 100).toFixed(0)}% conf</span>
                                </div>
                                <div className="text-[10px] text-muted-foreground mt-0.5">{act.rationale ?? '--'}</div>
                                <div className="text-[10px] text-muted-foreground mt-0.5"><span className="text-foreground">Impact: </span>{act.impact ?? '--'}</div>
                              </div>
                            ))}
                          </div>
                        )}
                        {exceptionResult.resolution_summary && (
                          <div className="mt-3 bg-secondary/50 rounded-sm p-2">
                            <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium mb-1">Resolution Summary</div>
                            {renderMarkdown(exceptionResult.resolution_summary)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex gap-3">
                  <button onClick={handleProcessSignals} disabled={orchLoading} className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-sm text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50">
                    {orchLoading ? <Spinner size={14} /> : <RiRefreshLine size={14} />}
                    Process Signals
                  </button>
                  <button onClick={handleScanAlerts} disabled={alertLoading} className="flex items-center gap-2 bg-secondary text-secondary-foreground px-4 py-2 rounded-sm text-xs font-medium hover:bg-secondary/80 transition-colors disabled:opacity-50">
                    {alertLoading ? <Spinner size={14} /> : <RiShieldCheckLine size={14} />}
                    Scan Now
                  </button>
                </div>
              </div>
            )}

            {/* ════════ VESSEL FLEET ════════ */}
            {activeScreen === 'fleet' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold tracking-tight">Vessel Fleet</h2>
                  <span className="text-[10px] text-muted-foreground">{filteredVessels.length} vessel(s)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <RiSearchLine size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input type="text" placeholder="Search vessels..." value={fleetSearch} onChange={e => setFleetSearch(e.target.value)} className="w-full bg-input border border-border rounded-sm pl-7 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                  <select value={fleetStageFilter} onChange={e => setFleetStageFilter(e.target.value)} className="bg-input border border-border rounded-sm px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                    <option value="all">All Stages</option>
                    {LIFECYCLE_STAGES.map(s => <option key={s} value={s.toLowerCase()}>{s}</option>)}
                  </select>
                  <select value={fleetRiskFilter} onChange={e => setFleetRiskFilter(e.target.value)} className="bg-input border border-border rounded-sm px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                    <option value="all">All Risk</option>
                    <option value="review">Needs Review</option>
                    <option value="ok">OK</option>
                  </select>
                </div>

                {filteredVessels.length > 0 ? (
                  <div className="bg-card border border-border rounded-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30">
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Vessel</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground hidden sm:table-cell">ID</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Stage</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Completion</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Confidence</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Status</th>
                            <th className="px-3 py-2 w-6"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredVessels.map((v, idx) => {
                            const sIdx = stageIndex(v.stage_transition ?? '')
                            const completion = Math.round(((sIdx + 1) / LIFECYCLE_STAGES.length) * 100)
                            const isExpanded = expandedVessel === v.vessel_id
                            return (
                              <React.Fragment key={v.vessel_id ?? idx}>
                                <tr className={`border-b border-border hover:bg-secondary/20 cursor-pointer transition-colors ${v.requires_review ? 'bg-amber-500/5' : ''}`} onClick={() => setExpandedVessel(isExpanded ? null : v.vessel_id)}>
                                  <td className="px-3 py-2 font-medium">{v.vessel_name ?? '--'}</td>
                                  <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">{v.vessel_id ?? '--'}</td>
                                  <td className="px-3 py-2">
                                    <span className="text-[10px]">{(v.stage_transition ?? '').split('->').pop()?.trim() ?? '--'}</span>
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-2">
                                      <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                                        <div className="h-full bg-primary rounded-full" style={{ width: `${completion}%` }} />
                                      </div>
                                      <span className="text-[10px] text-muted-foreground w-7">{completion}%</span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2">
                                    <span className={`text-[10px] font-medium ${(v.confidence_score ?? 0) >= 0.85 ? 'text-emerald-400' : (v.confidence_score ?? 0) >= 0.7 ? 'text-amber-400' : 'text-red-400'}`}>
                                      {((v.confidence_score ?? 0) * 100).toFixed(0)}%
                                    </span>
                                  </td>
                                  <td className="px-3 py-2">
                                    {v.requires_review ? (
                                      <span className="text-[10px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded-sm font-medium">Review</span>
                                    ) : (
                                      <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded-sm font-medium">OK</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-muted-foreground">
                                    {isExpanded ? <RiArrowUpSLine size={14} /> : <RiArrowDownSLine size={14} />}
                                  </td>
                                </tr>
                                {isExpanded && (
                                  <tr>
                                    <td colSpan={7} className="p-0">
                                      <div className="bg-secondary/20 px-4 py-3 border-b border-border">
                                        <div className="flex items-center justify-between mb-3">
                                          <div>
                                            <div className="text-xs font-semibold">{v.vessel_name ?? '--'}</div>
                                            <div className="text-[10px] text-muted-foreground">Transition: {v.stage_transition ?? '--'} | Tasks Updated: {v.tasks_updated ?? 0}</div>
                                          </div>
                                          <div className="text-xs">
                                            <span className="text-muted-foreground mr-1">Confidence:</span>
                                            <span className="font-semibold">{((v.confidence_score ?? 0) * 100).toFixed(0)}%</span>
                                          </div>
                                        </div>
                                        <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2 font-medium">Lifecycle Stages</div>
                                        <div className="grid grid-cols-7 gap-1">
                                          {LIFECYCLE_STAGES.map((stage, si) => {
                                            const active = si <= sIdx
                                            const current = si === sIdx
                                            return (
                                              <div key={stage} className={`text-center rounded-sm py-1 px-0.5 border ${current ? 'border-primary bg-primary/10 text-primary' : active ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400' : 'border-border bg-muted/30 text-muted-foreground'}`}>
                                                <div className="text-[8px] leading-tight font-medium truncate">{stage}</div>
                                                {active && <RiCheckLine size={10} className="mx-auto mt-0.5" />}
                                              </div>
                                            )
                                          })}
                                        </div>
                                        {v.requires_review && (
                                          <div className="flex gap-2 mt-3">
                                            <button className="text-[10px] bg-emerald-500/20 text-emerald-400 px-2 py-1 rounded-sm font-medium hover:bg-emerald-500/30 transition-colors" onClick={(e) => { e.stopPropagation() }}>
                                              <RiCheckLine size={12} className="inline mr-1" />Confirm
                                            </button>
                                            <button className="text-[10px] bg-amber-500/20 text-amber-400 px-2 py-1 rounded-sm font-medium hover:bg-amber-500/30 transition-colors" onClick={(e) => { e.stopPropagation() }}>
                                              Override
                                            </button>
                                            <button className="text-[10px] bg-red-500/20 text-red-400 px-2 py-1 rounded-sm font-medium hover:bg-red-500/30 transition-colors" onClick={(e) => {
                                              e.stopPropagation()
                                              const exceptions = Array.isArray(currentOrch?.exceptions) ? currentOrch.exceptions : []
                                              const exc = exceptions.find(ex => ex.vessel_id === v.vessel_id)
                                              if (exc) handleResolveException(exc)
                                            }}>
                                              Resolve Exception
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-card border border-border rounded-sm p-8 text-center text-muted-foreground">
                    <RiShipLine size={32} className="mx-auto mb-2 opacity-40" />
                    <div className="text-xs">No vessels in fleet</div>
                    <div className="text-[10px] mt-1">Process signals from the Command Center to populate vessel data</div>
                  </div>
                )}
              </div>
            )}

            {/* ════════ ALERTS ════════ */}
            {activeScreen === 'alerts' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold tracking-tight">Alert Dashboard</h2>
                  <button onClick={handleScanAlerts} disabled={alertLoading} className="flex items-center gap-1.5 bg-primary text-primary-foreground px-3 py-1.5 rounded-sm text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50">
                    {alertLoading ? <Spinner size={12} /> : <RiRefreshLine size={12} />}
                    Scan Now
                  </button>
                </div>

                {currentAlerts && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <MetricCard label="Critical" value={currentAlerts.summary?.critical_count ?? 0} icon={<RiAlertLine size={16} />} accent="bg-red-500/15 text-red-400" />
                    <MetricCard label="Warning" value={currentAlerts.summary?.warning_count ?? 0} icon={<RiErrorWarningLine size={16} />} accent="bg-amber-500/15 text-amber-400" />
                    <MetricCard label="Info" value={currentAlerts.summary?.info_count ?? 0} icon={<RiInformationLine size={16} />} accent="bg-emerald-500/15 text-emerald-400" />
                    <MetricCard label="Value at Risk" value={currentAlerts.summary?.total_value_at_risk ?? '--'} icon={<RiShieldCheckLine size={16} />} accent="bg-blue-500/15 text-blue-400" />
                  </div>
                )}

                <div className="flex gap-2">
                  {['all', 'critical', 'warning', 'info'].map(sev => (
                    <button key={sev} onClick={() => setAlertSeverityFilter(sev)} className={`text-[10px] px-2.5 py-1 rounded-sm font-medium transition-colors ${alertSeverityFilter === sev ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'}`}>
                      {sev === 'all' ? 'All' : sev.charAt(0).toUpperCase() + sev.slice(1)}
                    </button>
                  ))}
                </div>

                {alertError && <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-sm px-3 py-2">{alertError}</div>}

                {filteredAlerts.length > 0 ? (
                  <div className="space-y-2">
                    {filteredAlerts.map((a, i) => (
                      <div key={a.alert_id ?? i} className="bg-card border border-border rounded-sm p-3">
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <SeverityBadge severity={a.severity ?? 'info'} />
                            <span className="text-xs font-medium">{a.vessel_name ?? 'Unknown'}</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">{a.time_remaining ?? '--'} remaining</span>
                        </div>
                        <div className="text-xs text-foreground mt-1">{a.task_name ?? '--'}</div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">{a.description ?? '--'}</div>
                        <div className="grid grid-cols-3 gap-2 mt-2 text-[10px]">
                          <div><span className="text-muted-foreground">Type: </span>{a.alert_type ?? '--'}</div>
                          <div><span className="text-muted-foreground">Deadline: </span>{formatTimestamp(a.deadline)}</div>
                          <div><span className="text-muted-foreground">Risk: </span><span className="text-amber-400">{a.value_at_risk ?? '--'}</span></div>
                        </div>
                        {a.recommended_action && (
                          <div className="mt-2 bg-primary/5 border border-primary/10 rounded-sm px-2 py-1.5">
                            <div className="text-[10px] text-primary font-medium mb-0.5">Recommended Action</div>
                            <div className="text-[10px] text-foreground">{a.recommended_action}</div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-card border border-border rounded-sm p-8 text-center text-muted-foreground">
                    <RiAlertLine size={32} className="mx-auto mb-2 opacity-40" />
                    <div className="text-xs">No alerts found</div>
                    <div className="text-[10px] mt-1">Run an alert scan to check vessel deadlines and risks</div>
                  </div>
                )}
              </div>
            )}

            {/* ════════ AUDIT LOG ════════ */}
            {activeScreen === 'audit' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold tracking-tight">Audit Log</h2>
                  <span className="text-[10px] text-muted-foreground">{filteredAudit.length} entries</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <RiSearchLine size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input type="text" placeholder="Search vessel, task..." value={auditSearch} onChange={e => setAuditSearch(e.target.value)} className="w-full bg-input border border-border rounded-sm pl-7 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                  <select value={auditActionFilter} onChange={e => setAuditActionFilter(e.target.value)} className="bg-input border border-border rounded-sm px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                    <option value="all">All Actions</option>
                    <option value="auto-completed">Auto-completed</option>
                    <option value="flagged">Flagged for review</option>
                    <option value="alert">Alert</option>
                    <option value="exception">Exception resolved</option>
                  </select>
                </div>

                {filteredAudit.length > 0 ? (
                  <div className="bg-card border border-border rounded-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30">
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Timestamp</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Vessel</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Task</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Action</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Agent</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Confidence</th>
                            <th className="text-left px-3 py-2 font-medium text-muted-foreground">Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredAudit.map((entry, i) => (
                            <tr key={entry.id ?? i} className="border-b border-border hover:bg-secondary/10 transition-colors">
                              <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{formatTimestamp(entry.timestamp)}</td>
                              <td className="px-3 py-2 font-medium">{entry.vessel ?? '--'}</td>
                              <td className="px-3 py-2">{entry.task ?? '--'}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex items-center px-1.5 py-0.5 rounded-sm text-[10px] font-medium ${(entry.action ?? '').toLowerCase().includes('auto') ? 'bg-emerald-500/20 text-emerald-400' : (entry.action ?? '').toLowerCase().includes('flag') ? 'bg-amber-500/20 text-amber-400' : (entry.action ?? '').toLowerCase().includes('alert') ? 'bg-red-500/20 text-red-400' : 'bg-blue-500/20 text-blue-400'}`}>
                                  {entry.action ?? '--'}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-muted-foreground">{entry.agent ?? '--'}</td>
                              <td className="px-3 py-2">
                                <span className={`font-medium ${(entry.confidence ?? 0) >= 0.85 ? 'text-emerald-400' : (entry.confidence ?? 0) >= 0.7 ? 'text-amber-400' : 'text-red-400'}`}>
                                  {((entry.confidence ?? 0) * 100).toFixed(0)}%
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-sm">{entry.source ?? '--'}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-card border border-border rounded-sm p-8 text-center text-muted-foreground">
                    <RiFileListLine size={32} className="mx-auto mb-2 opacity-40" />
                    <div className="text-xs">No audit entries yet</div>
                    <div className="text-[10px] mt-1">Agent interactions will appear here automatically</div>
                  </div>
                )}
              </div>
            )}

            {/* ════════ SCHEDULES ════════ */}
            {activeScreen === 'schedules' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold tracking-tight">Schedule Management</h2>
                  <button onClick={() => fetchSchedules()} disabled={schedLoading} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50">
                    {schedLoading ? <Spinner size={12} /> : <RiRefreshLine size={12} />}
                    Refresh
                  </button>
                </div>

                {schedError && <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-sm px-3 py-2">{schedError}</div>}

                <div className="space-y-3">
                  {Array.isArray(schedules) && schedules.length > 0 ? schedules.map(sched => {
                    const isExpanded = expandedSchedule === sched.id
                    const logs = schedLogs[sched.id]
                    const logsLoading = schedLogsLoading[sched.id]
                    const isActionLoading = schedActionLoading === sched.id
                    const isOrchestrator = sched.agent_id === LIFECYCLE_ORCHESTRATOR_ID
                    const isAlert = sched.agent_id === ALERT_ESCALATION_ID
                    const agentLabel = isOrchestrator ? 'Lifecycle Orchestrator Manager' : isAlert ? 'Alert & Escalation Agent' : `Agent ${sched.agent_id ?? '--'}`

                    return (
                      <div key={sched.id} className="bg-card border border-border rounded-sm">
                        <div className="px-3 py-3">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${sched.is_active ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} />
                              <span className="text-xs font-semibold">{agentLabel}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <ToggleSwitch checked={sched.is_active} onChange={() => handleToggleSchedule(sched)} disabled={isActionLoading} />
                              <span className={`text-[10px] font-medium w-12 ${sched.is_active ? 'text-emerald-400' : 'text-muted-foreground'}`}>
                                {sched.is_active ? 'Active' : 'Paused'}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[10px]">
                            <div>
                              <div className="text-muted-foreground mb-0.5">Schedule</div>
                              <div className="font-medium">{sched.cron_expression ? cronToHuman(sched.cron_expression) : '--'}</div>
                              <div className="text-muted-foreground font-mono">{sched.cron_expression ?? '--'}</div>
                            </div>
                            <div>
                              <div className="text-muted-foreground mb-0.5">Timezone</div>
                              <div className="font-medium">{sched.timezone ?? 'UTC'}</div>
                            </div>
                            <div>
                              <div className="text-muted-foreground mb-0.5">Next Run</div>
                              <div className="font-medium">{sched.next_run_time ? formatTimestamp(sched.next_run_time) : 'Not scheduled'}</div>
                            </div>
                            <div>
                              <div className="text-muted-foreground mb-0.5">Last Run</div>
                              <div className="font-medium">{sched.last_run_at ? formatTimestamp(sched.last_run_at) : 'Never'}</div>
                              {sched.last_run_success !== null && sched.last_run_success !== undefined && (
                                <div className={`${sched.last_run_success ? 'text-emerald-400' : 'text-red-400'}`}>
                                  {sched.last_run_success ? 'Success' : 'Failed'}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-2 mt-3">
                            <button onClick={() => handleTriggerSchedule(sched.id)} disabled={isActionLoading} className="flex items-center gap-1 text-[10px] bg-primary/15 text-primary px-2.5 py-1 rounded-sm font-medium hover:bg-primary/25 transition-colors disabled:opacity-50">
                              {isActionLoading ? <Spinner size={10} /> : <RiPlayLine size={10} />}
                              Trigger Now
                            </button>
                            <button onClick={() => {
                              setExpandedSchedule(isExpanded ? null : sched.id)
                              if (!isExpanded && !logs) loadScheduleLogs(sched.id)
                            }} className="flex items-center gap-1 text-[10px] bg-secondary text-secondary-foreground px-2.5 py-1 rounded-sm font-medium hover:bg-secondary/80 transition-colors">
                              <RiFileListLine size={10} />
                              {isExpanded ? 'Hide Logs' : 'View Logs'}
                              {isExpanded ? <RiArrowUpSLine size={10} /> : <RiArrowDownSLine size={10} />}
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="border-t border-border px-3 py-2">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Execution Logs</span>
                              <button onClick={() => loadScheduleLogs(sched.id)} disabled={logsLoading} className="text-muted-foreground hover:text-foreground transition-colors">
                                {logsLoading ? <Spinner size={10} /> : <RiRefreshLine size={10} />}
                              </button>
                            </div>
                            {logsLoading ? (
                              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                                <Spinner size={12} /> Loading logs...
                              </div>
                            ) : Array.isArray(logs) && logs.length > 0 ? (
                              <div className="space-y-1 max-h-[200px] overflow-y-auto">
                                {logs.map((log, li) => (
                                  <div key={log.id ?? li} className="flex items-center gap-2 text-[10px] py-1 border-b border-border/50 last:border-0">
                                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${log.success ? 'bg-emerald-500' : 'bg-red-500'}`} />
                                    <span className="text-muted-foreground w-28 flex-shrink-0">{formatTimestamp(log.executed_at)}</span>
                                    <span className={`flex-shrink-0 ${log.success ? 'text-emerald-400' : 'text-red-400'}`}>{log.success ? 'Success' : 'Failed'}</span>
                                    <span className="text-muted-foreground flex-shrink-0">Attempt {log.attempt ?? 1}/{log.max_attempts ?? 1}</span>
                                    {log.error_message && <span className="text-red-400 truncate">{log.error_message}</span>}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-xs text-muted-foreground py-2">No execution logs yet</div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  }) : (
                    <div className="bg-card border border-border rounded-sm p-6 text-center">
                      {schedLoading ? (
                        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                          <Spinner size={14} /> Loading schedules...
                        </div>
                      ) : (
                        <>
                          <RiTimeLine size={32} className="mx-auto mb-2 text-muted-foreground opacity-40" />
                          <div className="text-xs text-muted-foreground">No schedules found</div>
                          <div className="text-[10px] text-muted-foreground mt-1">Schedules will appear once configured</div>
                        </>
                      )}
                    </div>
                  )}

                  <div className="bg-secondary/30 border border-border rounded-sm px-3 py-2">
                    <div className="text-[10px] text-muted-foreground">
                      <span className="font-medium text-foreground">Schedule Info: </span>
                      Lifecycle Orchestrator runs every 30 minutes. Alert and Escalation scans every 15 minutes. Schedules are created paused by default -- activate them to enable automated processing.
                    </div>
                  </div>
                </div>
              </div>
            )}

          </main>
        </div>
      </div>
    </PageErrorBoundary>
  )
}
