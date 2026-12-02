import React, { useEffect, useState } from 'react'
import TableLoadingBar from '../../components/TableLoadingBar'
import { Play, RefreshCw } from 'lucide-react'
import { pocApi } from '../../api/client'
import { useToast } from '../../context/ToastContext'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import Table from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { formatDate, formatDateTime } from '../../utils/date'
import { formatCompactNumber } from '../../utils/format'

export default function PocDeliveryList() {
  const toast = useToast()
  const [roster, setRoster] = useState([])
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [confirmRun, setConfirmRun] = useState(false)
  const [savingId, setSavingId] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const [rosterRes, logsRes] = await Promise.all([pocApi.roster(), pocApi.logs()])
      setRoster(rosterRes.data || [])
      setLogs(logsRes.data || [])
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const changeFrequency = async (userId, frequency) => {
    setSavingId(userId)
    try {
      const res = await pocApi.setFrequency(userId, frequency)
      toast[res.applied ? 'success' : 'info'](res.message)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingId(null)
    }
  }

  const runNow = async () => {
    setConfirmRun(false)
    setRunning(true)
    try {
      const res = await pocApi.runNow()
      if (!res.ran) {
        toast.info(res.message)
      } else {
        const sent = res.results.filter((r) => r.sent).length
        const skipped = res.results.filter((r) => r.skipped).length
        toast.success(`Distribution run complete — ${sent} email(s) sent, ${skipped} skipped.`)
        if (res.note) toast.info(res.note)
      }
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRunning(false)
    }
  }

  const rosterColumns = [
    { key: 'name', header: 'POC Name', render: (r) => <span className="font-semibold text-ink-900 dark:text-white">{r.name}</span> },
    { key: 'email', header: 'Email ID', render: (r) => r.email },
    { key: 'dataCountPerUser', header: 'Count / Cycle', render: (r) => (
      <span title="Set on the POC role in Access Management">
        {formatCompactNumber(r.frequency === 'weekly' ? r.dataCountPerUser * 5 : r.dataCountPerUser)}
      </span>
    ) },
    { key: 'frequency', header: 'Data Frequency', render: (r) => (
      <div className="w-36">
        <Select
          size="sm"
          value={r.frequency}
          disabled={savingId === r.id}
          onChange={(e) => changeFrequency(r.id, e.target.value)}
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
        </Select>
      </div>
    ) },
    { key: 'pending', header: 'Pending Change', render: (r) => (
      r.pendingFrequency
        ? <Badge color="amber" dot={false}>→ {r.pendingFrequency} from {formatDate(r.pendingEffectiveDate)}</Badge>
        : <span className="text-ink-400">—</span>
    ) },
  ]

  const logColumns = [
    { key: 'run_date', header: 'Run Date', render: (l) => formatDate(l.run_date) },
    { key: 'poc_user_name', header: 'POC', render: (l) => l.poc_user_name },
    { key: 'poc_email', header: 'Email', render: (l) => l.poc_email },
    { key: 'frequency', header: 'Frequency', render: (l) => l.frequency },
    { key: 'company_count', header: 'Companies Sent', render: (l) => l.company_count },
    { key: 'status', header: 'Status', render: (l) => <Badge color={l.status === 'sent' ? 'green' : 'red'} dot={false}>{l.status === 'sent' ? 'Email sent' : 'Failed'}</Badge> },
    { key: 'error_message', header: 'Notes', render: (l) => l.error_message || '—' },
    { key: 'created_at', header: 'Timestamp', render: (l) => formatDateTime(l.created_at) },
  ]

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold uppercase tracking-[-0.02em] text-ink-900 dark:text-white">POC Roster</h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">
            POC roster is pulled live from Access Management. Each POC receives a unique, never-repeated set of companies — daily or weekly.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
          <Button icon={Play} loading={running} onClick={() => setConfirmRun(true)}>Run Distribution Now</Button>
        </div>
      </div>

      <Card>
        <CardHeader title={`POC Team (${roster.length})`} subtitle="Editing here changes only the delivery frequency — name/email come from Access Management." />
        <TableLoadingBar loading={loading} />
        <Table columns={rosterColumns} data={roster} keyField="id" emptyTitle="No active POC team members found" emptyDescription="Add users with team = POC in Access Management." fixedHeight visibleRows={10} />
      </Card>

      <Card className="mt-5">
        <CardHeader title="Delivery log" subtitle="Every distribution run, tracked with time, count, and email status." />
        <CardBody className="p-0">
          <Table columns={logColumns} data={logs} keyField="id" emptyTitle="No distribution runs yet" fixedHeight visibleRows={10} />
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirmRun}
        onClose={() => setConfirmRun(false)}
        onConfirm={runNow}
        title="Run distribution now?"
        description="This selects unique companies for every due POC user and emails them immediately. This action cannot be undone — companies sent are retired from the pool for good."
      />
    </div>
  )
}
