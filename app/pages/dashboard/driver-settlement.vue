<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit2,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Truck,
  Wallet,
  X
} from 'lucide-vue-next'
import SearchCombobox, { type ComboboxOption } from '~/components/ui/SearchCombobox.vue'
import TripSheetModal from '~/components/dashboard/TripSheetModal.vue'
import { useSnackbar } from '~/composables/useSnackbar'
import { useRealtimeSync } from '~/composables/useRealtimeSync'

definePageMeta({ layout: 'dashboard' })

const { showSnackbar } = useSnackbar()
const { notifyChange, onOrderSync } = useRealtimeSync()
const isSidebarCollapsed = useState('sidebarCollapsed', () => false)

const isLoading = ref(false)
const drivers = ref<Array<{ id: string; name: string; phone: string | null; tripCount: number }>>([])
const trips = ref<any[]>([])
const settlements = ref<any[]>([])
const selectedDriverId = ref('')
const settlementSearch = ref('')
const expandedSettlementIds = ref<Set<string>>(new Set())
const toggleSettlementExpand = (id: string) => {
  const next = new Set(expandedSettlementIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedSettlementIds.value = next
}
const activeTab = ref<'PENDING_APPROVAL' | 'READY_TO_SETTLE' | 'SETTLED'>('PENDING_APPROVAL')

const formatDateDMY = (dateInput?: string | Date | null): string => {
  if (!dateInput) return '—'
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '—'
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}-${month}-${year}`
}

const formatINR = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return '—'
  return `₹ ${Number(val).toLocaleString('en-IN')}`
}

const loadReport = async () => {
  isLoading.value = true
  try {
    const res = await $fetch<any>('/api/reports/driver-settlement')
    drivers.value = Array.isArray(res?.drivers) ? res.drivers : []
    trips.value = Array.isArray(res?.trips) ? res.trips : []
    settlements.value = Array.isArray(res?.settlements) ? res.settlements : []
  } catch (err: any) {
    showSnackbar(err?.data?.statusMessage || 'Failed to load driver settlement data', 'error')
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  loadReport()
})

let rtSyncTimer: any = null
onOrderSync((event) => {
  const t = event?.type
  if (
    t === 'TRIP_CHANGE' ||
    t === 'DB_TRIP_CHANGE' ||
    t === 'DB_TRIP_STOP_CHANGE' ||
    t === 'DB_SETTLEMENT_CHANGE' ||
    t === 'WAKEUP_SYNC'
  ) {
    if (rtSyncTimer) clearTimeout(rtSyncTimer)
    rtSyncTimer = setTimeout(() => {
      if (!isLoading.value && !isSavingApproval.value && !isBatchSettling.value && !isSavingSettlementEdit.value) {
        loadReport()
      }
    }, 250)
  }
})

const driverOptions = computed<ComboboxOption[]>(() => {
  const opts: ComboboxOption[] = drivers.value.map((d) => ({
    value: d.id,
    label: d.name,
    subtitle: `${d.tripCount} ${d.tripCount === 1 ? 'trip' : 'trips'}${d.phone ? ` • ${d.phone}` : ''}`
  }))
  return [
    { value: '', label: 'All Drivers', subtitle: `Show all (${trips.value.length} trips)` },
    ...opts
  ]
})

const driverFilteredTrips = computed(() => {
  if (!selectedDriverId.value) return trips.value
  return trips.value.filter((t) => t.driverId === selectedDriverId.value)
})

const pendingApprovalTrips = computed(() =>
  driverFilteredTrips.value.filter((t) => !t.isApprovedForSettlement && !t.isSettled)
)

const readyToSettleTrips = computed(() =>
  driverFilteredTrips.value.filter((t) => Boolean(t.isApprovedForSettlement) && !t.isSettled)
)

const filteredSettlements = computed(() => {
  let list = settlements.value
  if (selectedDriverId.value) {
    list = list.filter((s) =>
      Array.isArray(s.trips) && s.trips.some((t: any) => t.driverId === selectedDriverId.value)
    )
  }
  const q = settlementSearch.value.trim().toLowerCase()
  if (q) {
    list = list.filter((s) => {
      if (String(s.settlementNumber || '').toLowerCase().includes(q)) return true
      if (String(s.driverName || '').toLowerCase().includes(q)) return true
      if (String(s.notes || '').toLowerCase().includes(q)) return true
      if (Array.isArray(s.trips) && s.trips.some((t: any) => String(t.tripNumber || '').toLowerCase().includes(q))) {
        return true
      }
      return false
    })
  }
  return list
})

const legacySettledTrips = computed(() =>
  driverFilteredTrips.value.filter((t) => Boolean(t.isSettled) && !t.settlementId)
)

const visibleTrips = computed(() => {
  if (activeTab.value === 'PENDING_APPROVAL') return pendingApprovalTrips.value
  if (activeTab.value === 'READY_TO_SETTLE') return readyToSettleTrips.value
  return []
})

const summaryTotals = computed(() => {
  let estimated = 0
  let actual = 0
  if (activeTab.value === 'SETTLED') {
    for (const s of filteredSettlements.value) {
      actual += Number(s.totalHireCharges || 0)
    }
    for (const t of legacySettledTrips.value) {
      if (t.estimatedHireCharges !== null && t.estimatedHireCharges !== undefined) estimated += Number(t.estimatedHireCharges)
      if (t.totalHireCharges !== null && t.totalHireCharges !== undefined) actual += Number(t.totalHireCharges)
    }
    return { count: filteredSettlements.value.length, estimated, actual }
  }
  for (const t of visibleTrips.value) {
    if (t.estimatedHireCharges !== null && t.estimatedHireCharges !== undefined) {
      estimated += Number(t.estimatedHireCharges)
    }
    if (t.totalHireCharges !== null && t.totalHireCharges !== undefined) {
      actual += Number(t.totalHireCharges)
    }
  }
  return { count: visibleTrips.value.length, estimated, actual }
})

// Multi-select state for Tab 2 (Ready to Settle)
const selectedReadyIds = ref<string[]>([])
const isBatchSettling = ref(false)
const isReviewSettleOpen = ref(false)
const batchSettlementNotes = ref('')

const selectedReadyTrips = computed(() =>
  trips.value.filter((t) => selectedReadyIds.value.includes(t.id))
)

const selectedReadyDriverId = computed(() => {
  const first = selectedReadyTrips.value[0]
  return first?.driverId || ''
})

const isTripLockedForBatch = (trip: any) =>
  Boolean(selectedReadyDriverId.value && trip?.driverId !== selectedReadyDriverId.value)

const selectableReadyTrips = computed(() => {
  const targetDriver = selectedDriverId.value || selectedReadyDriverId.value
  if (targetDriver) {
    return readyToSettleTrips.value.filter((t) => t.driverId === targetDriver)
  }
  const uniqueDrivers = new Set(readyToSettleTrips.value.map((t) => t.driverId).filter(Boolean))
  return uniqueDrivers.size <= 1 ? readyToSettleTrips.value : []
})

const allReadySelected = computed(() => {
  if (selectableReadyTrips.value.length === 0) return false
  return selectableReadyTrips.value.every((t) => selectedReadyIds.value.includes(t.id))
})

const toggleSelectAllReady = () => {
  if (allReadySelected.value) {
    selectedReadyIds.value = []
    return
  }
  if (selectableReadyTrips.value.length === 0 && readyToSettleTrips.value.length > 0) {
    showSnackbar('Select a driver or tick one trip first — one settlement is per driver', 'info')
    return
  }
  selectedReadyIds.value = selectableReadyTrips.value.map((t) => t.id)
}

const toggleReadyTrip = (tripId: string) => {
  const trip = trips.value.find((t) => t.id === tripId)
  if (trip && isTripLockedForBatch(trip)) {
    showSnackbar('Only trips for the same driver can be settled together', 'error')
    return
  }
  const idx = selectedReadyIds.value.indexOf(tripId)
  if (idx === -1) {
    selectedReadyIds.value.push(tripId)
  } else {
    selectedReadyIds.value.splice(idx, 1)
  }
}

const selectedReadySummary = computed(() => {
  const selected = selectedReadyTrips.value
  const totalHire = selected.reduce((sum, t) => sum + Number(t.totalHireCharges || 0), 0)
  const totalCompany = selected.reduce((sum, t) => sum + Number(t.paidByCompany || 0), 0)
  const totalParty = selected.reduce((sum, t) => sum + Number(t.paidByParty || 0), 0)
  const modes = Array.from(
    new Set(
      selected
        .map((t) => String(t.paidByCompanyMode || t.paidByPartyMode || '').trim().toUpperCase())
        .filter(Boolean)
    )
  )
  return { count: selected.length, totalHire, totalCompany, totalParty, modeLabel: modes.join(' / ') || '—' }
})

const openReviewSettleModal = () => {
  if (selectedReadyIds.value.length === 0) return
  batchSettlementNotes.value = ''
  isReviewSettleOpen.value = true
}

const closeReviewSettleModal = () => {
  if (isBatchSettling.value) return
  isReviewSettleOpen.value = false
}

const settleSelectedTrips = async () => {
  if (selectedReadyIds.value.length === 0 || isBatchSettling.value) return
  isBatchSettling.value = true
  try {
    const res = await $fetch<any>('/api/reports/driver-settlement/batch', {
      method: 'POST',
      body: {
        tripIds: selectedReadyIds.value,
        notes: batchSettlementNotes.value.trim() || null
      }
    })
    const num = res?.settlement?.settlementNumber || 'Settlement'
    const count = selectedReadyIds.value.length
    isReviewSettleOpen.value = false
    batchSettlementNotes.value = ''
    selectedReadyIds.value = []
    showSnackbar(`${num} created and ${count} trip(s) settled`, 'success')
    notifyChange({ type: 'TRIP_CHANGE', action: 'BATCH_SETTLED' })
    await loadReport()
    activeTab.value = 'SETTLED'
  } catch (err: any) {
    showSnackbar(err?.data?.statusMessage || 'Failed to settle selected trips', 'error')
  } finally {
    isBatchSettling.value = false
  }
}

// Approval Modal State (Tab 1 & Editing Ready-to-Settle trips)
const settlingTrip = ref<any | null>(null)
const isSavingApproval = ref(false)
const modalForm = ref({
  totalHireCharges: '' as string | number,
  paidByCompany: '' as string | number,
  paidByCompanyMode: null as 'CASH' | 'UPI' | 'BANK' | null,
  paidByPartyChoice: '' as string,
  customPartyName: '',
  paidByParty: '' as string | number,
  paidByPartyMode: null as 'CASH' | 'UPI' | 'BANK' | null,
  settlementNotes: ''
})

const modalParties = computed<string[]>(() => {
  return Array.isArray(settlingTrip.value?.parties) ? settlingTrip.value.parties : []
})

const settlementBalance = computed(() => {
  const hasTotal = modalForm.value.totalHireCharges !== '' && modalForm.value.totalHireCharges !== null
  const total = hasTotal ? Number(modalForm.value.totalHireCharges) : 0
  const company = modalForm.value.paidByCompany === '' || modalForm.value.paidByCompany === null ? 0 : Number(modalForm.value.paidByCompany)
  const party = modalForm.value.paidByParty === '' || modalForm.value.paidByParty === null ? 0 : Number(modalForm.value.paidByParty)

  const validNums = Number.isFinite(total) && total >= 0 && Number.isFinite(company) && company >= 0 && Number.isFinite(party) && party >= 0
  const splitSum = Math.round((company + party) * 100) / 100
  const diff = Math.round((total - splitSum) * 100) / 100
  const isBalanced = hasTotal && validNums && Math.abs(diff) <= 0.01
  const missingCompanyMode = company > 0 && !modalForm.value.paidByCompanyMode
  const missingPartyMode = party > 0 && !modalForm.value.paidByPartyMode
  const canApprove = isBalanced && !missingCompanyMode && !missingPartyMode

  return { hasTotal, total, company, party, splitSum, diff, isBalanced, missingCompanyMode, missingPartyMode, canApprove }
})

const openApproveModal = (trip: any) => {
  settlingTrip.value = trip
  const existingParty = String(trip?.paidByPartyName || '').trim()
  const parties = Array.isArray(trip?.parties) ? trip.parties : []
  let choice = ''
  let custom = ''
  if (existingParty) {
    if (parties.includes(existingParty)) {
      choice = existingParty
    } else {
      choice = '__CUSTOM__'
      custom = existingParty
    }
  }

  modalForm.value = {
    totalHireCharges:
      trip?.totalHireCharges !== null && trip?.totalHireCharges !== undefined
        ? trip.totalHireCharges
        : (trip?.estimatedHireCharges ?? ''),
    paidByCompany:
      trip?.paidByCompany !== null && trip?.paidByCompany !== undefined ? trip.paidByCompany : '',
    paidByCompanyMode: trip?.paidByCompanyMode || null,
    paidByPartyChoice: choice,
    customPartyName: custom,
    paidByParty:
      trip?.paidByParty !== null && trip?.paidByParty !== undefined ? trip.paidByParty : '',
    paidByPartyMode: trip?.paidByPartyMode || null,
    settlementNotes: trip?.settlementNotes || ''
  }
}

const closeApproveModal = () => {
  if (isSavingApproval.value) return
  settlingTrip.value = null
}

const submitApproval = async (approve: boolean) => {
  if (!settlingTrip.value) return

  if (!approve) {
    isSavingApproval.value = true
    try {
      const res = await $fetch<any>(`/api/reports/driver-settlement/${settlingTrip.value.id}`, {
        method: 'PATCH',
        body: { action: 'REOPEN' }
      })
      const idx = trips.value.findIndex(t => t.id === settlingTrip.value?.id)
      if (idx !== -1 && res?.trip) {
        trips.value[idx] = { ...trips.value[idx], ...res.trip }
      }
      selectedReadyIds.value = selectedReadyIds.value.filter(id => id !== settlingTrip.value?.id)
      settlingTrip.value = null
      showSnackbar('Trip moved back to Pending Approval', 'success')
      notifyChange({ type: 'TRIP_CHANGE', action: 'SETTLEMENT_REOPENED' })
      await loadReport()
    } catch (err: any) {
      showSnackbar(err?.data?.statusMessage || 'Failed to reopen trip', 'error')
    } finally {
      isSavingApproval.value = false
    }
    return
  }

  const hireVal =
    modalForm.value.totalHireCharges === '' || modalForm.value.totalHireCharges === null
      ? null
      : Number(modalForm.value.totalHireCharges)

  if (hireVal === null || !Number.isFinite(hireVal) || hireVal < 0) {
    showSnackbar('Please enter valid final hire charges', 'error')
    return
  }

  const companyVal =
    modalForm.value.paidByCompany === '' || modalForm.value.paidByCompany === null
      ? 0
      : Number(modalForm.value.paidByCompany)
  const partyVal =
    modalForm.value.paidByParty === '' || modalForm.value.paidByParty === null
      ? 0
      : Number(modalForm.value.paidByParty)

  if (Math.abs((companyVal + partyVal) - hireVal) > 0.01) {
    showSnackbar('Paid by Company + Paid by Party must equal Total Hire Charges', 'error')
    return
  }

  if (companyVal > 0 && !modalForm.value.paidByCompanyMode) {
    showSnackbar('Please select payment mode (CASH / UPI / BANK) for Payable by Company', 'error')
    return
  }

  if (partyVal > 0 && !modalForm.value.paidByPartyMode) {
    showSnackbar('Please select payment mode (CASH / UPI / BANK) for Paid by Party', 'error')
    return
  }

  const paidByPartyName =
    modalForm.value.paidByPartyChoice === '__CUSTOM__'
      ? modalForm.value.customPartyName.trim() || null
      : modalForm.value.paidByPartyChoice.trim() || null

  isSavingApproval.value = true
  try {
    const res = await $fetch<any>(`/api/reports/driver-settlement/${settlingTrip.value.id}`, {
      method: 'PATCH',
      body: {
        action: 'APPROVE',
        totalHireCharges: hireVal,
        paidByCompany:
          modalForm.value.paidByCompany === '' ? null : Number(modalForm.value.paidByCompany),
        paidByCompanyMode: modalForm.value.paidByCompanyMode,
        paidByPartyName,
        paidByParty:
          modalForm.value.paidByParty === '' ? null : Number(modalForm.value.paidByParty),
        paidByPartyMode: modalForm.value.paidByPartyMode,
        settlementNotes: modalForm.value.settlementNotes
      }
    })

    const idx = trips.value.findIndex(t => t.id === settlingTrip.value?.id)
    if (idx !== -1 && res?.trip) {
      trips.value[idx] = { ...trips.value[idx], ...res.trip }
    }
    settlingTrip.value = null
    showSnackbar('Payout approved — moved to Ready to Settle', 'success')
    notifyChange({ type: 'TRIP_CHANGE', action: 'SETTLEMENT_APPROVED' })
    await loadReport()
  } catch (err: any) {
    showSnackbar(err?.data?.statusMessage || 'Failed to approve payout', 'error')
  } finally {
    isSavingApproval.value = false
  }
}

// Edit Batch Settlement Modal (Tab 3)
const editingSettlement = ref<any | null>(null)
const editSettlementTripIds = ref<string[]>([])
const editSettlementTripModes = ref<Record<string, 'CASH' | 'UPI' | 'BANK'>>({})
const editSettlementNotes = ref('')
const isSavingSettlementEdit = ref(false)

const openEditSettlementModal = (s: any) => {
  editingSettlement.value = s
  const tripList = Array.isArray(s.trips) ? s.trips : []
  editSettlementTripIds.value = tripList.map((t: any) => t.id)
  const modesMap: Record<string, 'CASH' | 'UPI' | 'BANK'> = {}
  for (const t of tripList) {
    const m = String(t.paidByCompanyMode || t.paidByPartyMode || '').trim().toUpperCase()
    if (m === 'CASH' || m === 'UPI' || m === 'BANK') {
      modesMap[t.id] = m
    }
  }
  editSettlementTripModes.value = modesMap
  editSettlementNotes.value = s.notes || ''
}

const closeEditSettlementModal = () => {
  if (isSavingSettlementEdit.value) return
  editingSettlement.value = null
}

const editSettlementCandidateTrips = computed(() => {
  if (!editingSettlement.value) return []
  const currentTrips = Array.isArray(editingSettlement.value.trips) ? editingSettlement.value.trips : []
  const readyTrips = trips.value.filter((t) => Boolean(t.isApprovedForSettlement) && !t.isSettled)
  return [...currentTrips, ...readyTrips]
})

const editSettlementIncludedTrips = computed(() =>
  editSettlementCandidateTrips.value.filter((t: any) => editSettlementTripIds.value.includes(t.id))
)

const editSettlementAvailableTrips = computed(() => {
  const activeDriverId =
    editSettlementIncludedTrips.value[0]?.driverId || editingSettlement.value?.driverId || ''
  return editSettlementCandidateTrips.value.filter((t: any) => {
    if (editSettlementTripIds.value.includes(t.id)) return false
    if (activeDriverId && t.driverId !== activeDriverId) return false
    return true
  })
})

const addTripToEditSettlement = (tripId: string) => {
  if (!editSettlementTripIds.value.includes(tripId)) {
    editSettlementTripIds.value.push(tripId)
    const t = editSettlementCandidateTrips.value.find((item: any) => item.id === tripId)
    const m = String(t?.paidByCompanyMode || t?.paidByPartyMode || '').trim().toUpperCase()
    if (m === 'CASH' || m === 'UPI' || m === 'BANK') {
      editSettlementTripModes.value[tripId] = m
    }
  }
}

const removeTripFromEditSettlement = (tripId: string) => {
  if (editSettlementTripIds.value.length <= 1) {
    showSnackbar('A settlement must include at least 1 trip', 'error')
    return
  }
  editSettlementTripIds.value = editSettlementTripIds.value.filter(id => id !== tripId)
}

const editSettlementTotals = computed(() => {
  const selected = editSettlementCandidateTrips.value.filter((t: any) =>
    editSettlementTripIds.value.includes(t.id)
  )
  return {
    count: selected.length,
    totalHire: selected.reduce((sum: number, t: any) => sum + Number(t.totalHireCharges || 0), 0),
    totalCompany: selected.reduce((sum: number, t: any) => sum + Number(t.paidByCompany || 0), 0),
    totalParty: selected.reduce((sum: number, t: any) => sum + Number(t.paidByParty || 0), 0)
  }
})

const saveEditedSettlement = async () => {
  if (!editingSettlement.value || editSettlementTripIds.value.length === 0) return
  isSavingSettlementEdit.value = true
  try {
    await $fetch(`/api/reports/driver-settlement/batch/${editingSettlement.value.id}`, {
      method: 'PATCH',
      body: {
        tripIds: editSettlementTripIds.value,
        tripModes: editSettlementTripModes.value,
        notes: editSettlementNotes.value
      }
    })
    showSnackbar(`${editingSettlement.value.settlementNumber} updated`, 'success')
    editingSettlement.value = null
    notifyChange({ type: 'TRIP_CHANGE', action: 'BATCH_SETTLEMENT_EDITED' })
    await loadReport()
  } catch (err: any) {
    showSnackbar(err?.data?.statusMessage || 'Failed to update settlement', 'error')
  } finally {
    isSavingSettlementEdit.value = false
  }
}

// A4 Professional Settlement Voucher Print
const printSettlementA4 = (s: any) => {
  if (!import.meta.client) return
  const escHtml = (val: unknown) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')

  const fmtAmt = (n: number | null | undefined) =>
    `₹ ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const tripList = Array.isArray(s.trips) ? s.trips : []
  const extractVehicleNo = (v: unknown) =>
    String(v || '').trim().replace(/\s*\([^)]*\)\s*$/, '').trim()
  const vehicleNumbers = Array.from(
    new Set(tripList.map((t: any) => extractVehicleNo(t.vehicleNumber)).filter(Boolean))
  )
  const vehicleLabel = vehicleNumbers.length > 0 ? vehicleNumbers.join(', ') : '—'

  const rowsHtml = tripList
    .map((t: any, idx: number) => {
      const parties = Array.from(
        new Set(
          (t.stops || [])
            .map((st: any) => st?.order?.customer?.company || st?.order?.customer?.name || st?.customerName)
            .filter(Boolean)
        )
      ).join(', ')
      const modeLabel = t.paidByCompanyMode || t.paidByPartyMode || '—'
      return `
        <tr>
          <td style="text-align:center;color:#64748b;">${idx + 1}</td>
          <td><strong>${escHtml(t.tripNumber)}</strong></td>
          <td style="white-space:nowrap;">${escHtml(formatDateDMY(t.createdAt))}</td>
          <td>${escHtml(parties || '—')}${t.settlementNotes ? `<br><span style="color:#64748b;font-size:9.5px;">Note: ${escHtml(t.settlementNotes)}</span>` : ''}</td>
          <td class="num">${fmtAmt(t.paidByCompany)}</td>
          <td style="text-align:center;"><span class="mode-pill">${escHtml(modeLabel)}</span></td>
        </tr>
      `
    })
    .join('')

  const tripCount = tripList.length

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Driver Settlement - ${escHtml(s.settlementNumber)}</title>
  <style>
    @page { size: A4 portrait; margin: 13mm; }
    * { box-sizing: border-box; }
    body { font-family: Inter, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11.5px; line-height: 1.4; }
    .page-wrap { min-height: 271mm; display: flex; flex-direction: column; justify-content: space-between; }
    .header-card { border: 1px solid #94a3b8; border-top: 4px solid #1b3b5f; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; background: #ffffff; }
    .title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .title-row h1 { margin: 0; font-size: 20px; font-weight: 700; color: #0f172a; letter-spacing: -0.2px; }
    .num-pill { border: 1.4px solid #1b3b5f; color: #1b3b5f; padding: 2px 9px; border-radius: 5px; font-size: 11.5px; font-weight: 600; }
    .settled-pill { background: #ecfdf5; border: 1.2px solid #10b981; color: #047857; padding: 2px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700; }
    .subtitle { margin-top: 4px; font-size: 10.5px; font-weight: 500; color: #64748b; }
    .date-box { text-align: right; }
    .date-box .lbl { font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; }
    .date-box .val { font-size: 12.5px; font-weight: 600; color: #0f172a; margin-top: 2px; }
    .meta-card { border: 1px solid #94a3b8; display: grid; grid-template-columns: 1.1fr 1.4fr 0.9fr 0.7fr; margin-bottom: 12px; background: #ffffff; }
    .meta-cell { padding: 10px 12px; border-right: 1px solid #cbd5e1; }
    .meta-cell:last-child { border-right: none; }
    .meta-cell label { display: block; font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; }
    .meta-cell span { display: block; font-size: 12px; font-weight: 600; color: #0f172a; margin-top: 2px; word-break: break-word; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; border: 1px solid #94a3b8; }
    th { background: #f8fafc; color: #1b3b5f; font-size: 9.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; padding: 8px 8px; text-align: left; border-bottom: 1.5px solid #94a3b8; border-right: 1px solid #cbd5e1; }
    th:last-child { border-right: none; }
    td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; vertical-align: top; font-size: 10.5px; }
    td strong { font-weight: 600; }
    td:last-child { border-right: none; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .mode-pill { display: inline-block; padding: 1px 6px; border-radius: 4px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 9.5px; font-weight: 600; color: #1b3b5f; }
    .totals-row td { background: #f8fafc; font-weight: 700; font-size: 11px; border-top: 1.5px solid #94a3b8; border-bottom: none; color: #0f172a; }
    .notes-box { width: 100%; border: 1px solid #94a3b8; padding: 10px 14px; background: #ffffff; }
    .notes-box label { font-size: 9.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; display: block; margin-bottom: 4px; }
    .signatures { display: flex; justify-content: space-between; align-items: flex-end; gap: 40px; padding-top: 16px; }
    .sig-line { width: 190px; border-top: 1px solid #475569; padding-top: 6px; text-align: center; font-size: 10.5px; font-weight: 600; color: #334155; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="page-wrap">
    <div>
      <div class="header-card">
        <div>
          <div class="title-row">
            <h1>Driver Settlement</h1>
            <span class="num-pill">${escHtml(s.settlementNumber)}</span>
            <span class="settled-pill">✓ SETTLED</span>
          </div>
          <div class="subtitle">Silicon Marketing &nbsp;•&nbsp; Original Copy</div>
        </div>
        <div class="date-box">
          <div class="lbl">Settled On</div>
          <div class="val">${escHtml(formatDateDMY(s.settledAt))}</div>
        </div>
      </div>

      <div class="meta-card">
        <div class="meta-cell">
          <label>Driver's Name</label>
          <span>${escHtml(s.driverName || '—')}</span>
        </div>
        <div class="meta-cell">
          <label>Vehicle Number</label>
          <span>${escHtml(vehicleLabel)}</span>
        </div>
        <div class="meta-cell">
          <label>Payment Mode</label>
          <span>${escHtml(s.paymentMode || 'As per trip')}</span>
        </div>
        <div class="meta-cell">
          <label>Total Trips</label>
          <span>${tripCount} ${tripCount === 1 ? 'Trip' : 'Trips'}</span>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:32px;text-align:center;">#</th>
            <th style="width:105px;">Trip #</th>
            <th style="width:85px;">Date</th>
            <th>Stops &amp; Parties</th>
            <th class="num" style="width:115px;">Payable Amount</th>
            <th style="width:72px;text-align:center;">Mode</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="totals-row">
            <td colspan="4" style="text-align:right;">TOTAL (${tripCount} ${tripCount === 1 ? 'Trip' : 'Trips'})</td>
            <td class="num">${fmtAmt(s.totalPaidByCompany)}</td>
            <td></td>
          </tr>
        </tbody>
      </table>

      <div class="notes-box">
        <label>Remarks / Notes</label>
        <div>${escHtml(s.notes || 'No remarks')}</div>
      </div>
    </div>

    <div class="signatures">
      <div class="sig-line">Approved By</div>
      <div class="sig-line">Driver Signature</div>
    </div>
  </div>
</body>
</html>`

  const win = window.open('', '_blank', 'width=900,height=700')
  if (!win) {
    showSnackbar('Please allow popups to print the A4 settlement voucher', 'error')
    return
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
  setTimeout(() => {
    win.focus()
    win.print()
  }, 250)
}

// Trip Sheet Modal
const isTripSheetOpen = ref(false)
const selectedSheetTrip = ref<any | null>(null)

const openTripSheet = (trip: any) => {
  selectedSheetTrip.value = trip
  isTripSheetOpen.value = true
}

const onTripSheetSaved = (updatedTrip: any) => {
  const idx = trips.value.findIndex((t) => t.id === updatedTrip.id)
  if (idx !== -1) {
    trips.value[idx] = { ...trips.value[idx], ...updatedTrip }
  }
  if (selectedSheetTrip.value?.id === updatedTrip.id) {
    selectedSheetTrip.value = { ...selectedSheetTrip.value, ...updatedTrip }
  }
}

const paymentModes: Array<'CASH' | 'UPI' | 'BANK'> = ['CASH', 'UPI', 'BANK']
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 space-y-5">
    <!-- Top Header -->
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-xl sm:text-2xl font-black text-gray-950 tracking-tight">
          Driver Settlement
        </h1>
        <p class="text-xs text-gray-500 mt-0.5">
          Approve trip payout amounts, group &amp; settle trips in batches, and print A4 settlement vouchers.
        </p>
      </div>

      <button
        type="button"
        @click="loadReport"
        :disabled="isLoading"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': isLoading }" />
        <span>Refresh</span>
      </button>
    </div>

    <!-- Search + Summary + Tabs Card -->
    <div class="bg-white rounded-xl border border-[#e5e2dc] shadow-xs p-4 space-y-3.5">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <!-- Driver Search Dropdown -->
        <div class="w-full lg:max-w-md">
          <label class="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
            Search Driver
          </label>
          <SearchCombobox
            v-model="selectedDriverId"
            :options="driverOptions"
            placeholder="All Drivers — Search driver by name..."
            class="w-full"
          />
        </div>

        <!-- Summary Count -->
        <div class="flex items-center gap-2 flex-wrap text-xs">
          <div class="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
            <span class="text-gray-500">{{ activeTab === 'SETTLED' ? 'Settlements:' : 'Trips:' }}</span>
            <strong class="text-gray-900 ml-1 tabular-nums">{{ summaryTotals.count }}</strong>
          </div>
        </div>
      </div>

      <!-- 3-Stage Tabs -->
      <div class="flex items-center gap-2 border-t border-gray-100 pt-3 flex-wrap">
        <button
          type="button"
          @click="activeTab = 'PENDING_APPROVAL'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'PENDING_APPROVAL'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'"
        >
          Pending Approval
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'PENDING_APPROVAL' ? 'bg-white/20 text-white' : 'bg-amber-200/80 text-amber-950'">
            {{ pendingApprovalTrips.length }}
          </span>
        </button>

        <button
          type="button"
          @click="activeTab = 'READY_TO_SETTLE'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'READY_TO_SETTLE'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-sky-50 text-sky-900 border border-sky-200 hover:bg-sky-100'"
        >
          Ready to Settle
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'READY_TO_SETTLE' ? 'bg-white/20 text-white' : 'bg-sky-200/80 text-sky-950'">
            {{ readyToSettleTrips.length }}
          </span>
        </button>

        <button
          type="button"
          @click="activeTab = 'SETTLED'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'SETTLED'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'"
        >
          Settled
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'SETTLED' ? 'bg-white/20 text-white' : 'bg-emerald-200/80 text-emerald-950'">
            {{ filteredSettlements.length }}
          </span>
        </button>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="isLoading && trips.length === 0" class="py-16 flex flex-col items-center justify-center text-gray-500 gap-2 bg-white rounded-xl border border-[#e5e2dc]">
      <Loader2 class="w-6 h-6 animate-spin text-[#1b3b5f]" />
      <span class="text-xs font-medium">Loading driver trips...</span>
    </div>

    <!-- TAB 1 & TAB 2: Trips Table -->
    <template v-else-if="activeTab !== 'SETTLED'">
      <div v-if="visibleTrips.length === 0" class="py-16 text-center bg-white rounded-xl border border-[#e5e2dc]">
        <Truck class="w-8 h-8 text-gray-300 mx-auto mb-2" />
        <p class="text-sm font-bold text-gray-800">
          {{ activeTab === 'PENDING_APPROVAL' ? 'No trips pending approval' : 'No trips ready to settle' }}
        </p>
        <p class="text-xs text-gray-500 mt-1">Try selecting another driver or switching tabs.</p>
      </div>

      <div v-else class="bg-white rounded-xl border border-[#e5e2dc] shadow-xs overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-50 border-b border-gray-200 text-[10px] font-bold uppercase tracking-wider text-gray-600">
              <th v-if="activeTab === 'READY_TO_SETTLE'" class="pl-3 pr-1 py-2.5 w-9 text-center">
                <input
                  type="checkbox"
                  :checked="allReadySelected"
                  @change="toggleSelectAllReady"
                  class="w-4 h-4 rounded border-gray-300 text-[#1b3b5f] focus:ring-[#1b3b5f] cursor-pointer"
                  title="Select all ready trips"
                />
              </th>
              <th class="px-3 py-2.5 whitespace-nowrap">Trip # &amp; Date</th>
              <th class="px-3 py-2.5 whitespace-nowrap">Driver &amp; Vehicle</th>
              <th class="px-3 py-2.5">Stops &amp; Parties</th>
              <th class="px-2.5 py-2.5 text-right whitespace-nowrap">Estimated</th>
              <th class="px-2.5 py-2.5 text-right whitespace-nowrap">{{ activeTab === 'READY_TO_SETTLE' ? 'Approved Pay' : 'Actual Paid' }}</th>
              <th class="px-2.5 py-2.5 text-center whitespace-nowrap">Status</th>
              <th class="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 text-xs">
            <tr
              v-for="t in visibleTrips"
              :key="t.id"
              @click="activeTab === 'READY_TO_SETTLE' && !isTripLockedForBatch(t) ? toggleReadyTrip(t.id) : undefined"
              class="hover:bg-slate-50/70 transition-colors align-top"
              :class="{
                'bg-sky-50/60': activeTab === 'READY_TO_SETTLE' && selectedReadyIds.includes(t.id),
                'opacity-45': activeTab === 'READY_TO_SETTLE' && isTripLockedForBatch(t),
                'cursor-pointer': activeTab === 'READY_TO_SETTLE' && !isTripLockedForBatch(t)
              }"
            >
              <td v-if="activeTab === 'READY_TO_SETTLE'" class="pl-3 pr-1 py-2.5 text-center" @click.stop>
                <input
                  type="checkbox"
                  :checked="selectedReadyIds.includes(t.id)"
                  :disabled="isTripLockedForBatch(t)"
                  @change="toggleReadyTrip(t.id)"
                  :title="isTripLockedForBatch(t) ? 'Only trips for the selected driver can be settled together' : 'Select trip'"
                  class="w-4 h-4 rounded border-gray-300 text-[#1b3b5f] focus:ring-[#1b3b5f] cursor-pointer disabled:cursor-not-allowed"
                />
              </td>

              <td class="px-3 py-2.5 whitespace-nowrap">
                <div class="font-bold text-gray-900">{{ t.tripNumber }}</div>
                <div class="text-[10.5px] text-gray-500 font-medium tabular-nums mt-0.5">
                  {{ formatDateDMY(t.createdAt) }}
                </div>
                <span
                  class="mt-1 inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase border"
                  :class="t.status === 'COMPLETED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : t.status === 'IN_TRANSIT'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'"
                >
                  {{ t.status.replace('_', ' ') }}
                </span>
              </td>

              <td class="px-3 py-2.5 whitespace-nowrap">
                <div class="font-bold text-[#1b3b5f]">{{ t.driverName }}</div>
                <div class="text-[11px] text-gray-500 mt-0.5">{{ t.vehicleNumber || 'No vehicle #' }}</div>
              </td>

              <td class="px-3 py-2.5 text-gray-800 min-w-[140px]">
                <div v-if="t.parties?.length" class="font-medium leading-snug break-words">
                  {{ t.parties.join(', ') }}
                </div>
                <div v-else class="text-gray-400 italic">No stops</div>
                <div class="text-[10.5px] text-gray-500 mt-0.5">
                  {{ t.stops?.length || 0 }} {{ (t.stops?.length || 0) === 1 ? 'stop' : 'stops' }}
                </div>
                <div v-if="t.settlementNotes" class="text-[10px] text-amber-800 italic mt-0.5">
                  Note: {{ t.settlementNotes }}
                </div>
              </td>

              <td class="px-2.5 py-2.5 text-right font-semibold text-gray-700 tabular-nums whitespace-nowrap">
                {{ formatINR(t.estimatedHireCharges) }}
              </td>

              <td class="px-2.5 py-2.5 text-right whitespace-nowrap">
                <div class="font-bold text-gray-950 tabular-nums">
                  {{ formatINR(t.totalHireCharges) }}
                </div>
                <div v-if="t.paidByCompany !== null && t.paidByCompany !== undefined" class="text-[10px] text-gray-500 tabular-nums mt-0.5">
                  Co: {{ formatINR(t.paidByCompany) }}<span v-if="t.paidByCompanyMode"> ({{ t.paidByCompanyMode }})</span>
                </div>
                <div
                  v-if="t.totalHireCharges !== null && t.totalHireCharges !== undefined && t.estimatedHireCharges !== null && t.estimatedHireCharges !== undefined && Number(t.totalHireCharges) !== Number(t.estimatedHireCharges)"
                  class="text-[10px] font-bold tabular-nums mt-0.5"
                  :class="Number(t.totalHireCharges) > Number(t.estimatedHireCharges) ? 'text-rose-600' : 'text-emerald-600'"
                >
                  {{ Number(t.totalHireCharges) > Number(t.estimatedHireCharges) ? '+' : '' }}{{ (Number(t.totalHireCharges) - Number(t.estimatedHireCharges)).toLocaleString('en-IN') }} vs est.
                </div>
              </td>

              <td class="px-2.5 py-2.5 text-center whitespace-nowrap">
                <div v-if="activeTab === 'READY_TO_SETTLE'" class="inline-flex flex-col items-center">
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                    <CheckCircle2 class="w-3 h-3" />
                    <span>Approved</span>
                  </span>
                  <span v-if="t.approvedAt" class="text-[9.5px] text-gray-500 mt-0.5 tabular-nums">
                    {{ formatDateDMY(t.approvedAt) }}
                  </span>
                </div>
                <span
                  v-else
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                >
                  <Clock class="w-3 h-3" />
                  <span>Pending</span>
                </span>
              </td>

              <td class="px-3 py-2.5 whitespace-nowrap text-right" @click.stop>
                <div
                  class="inline-flex gap-1.5"
                  :class="isSidebarCollapsed ? 'flex-row items-center' : 'flex-col items-stretch w-[88px]'"
                >
                  <button
                    type="button"
                    @click="openTripSheet(t)"
                    class="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#1b3b5f] bg-white hover:bg-[#eff6ff] border border-gray-200 hover:border-[#1b3b5f]/40 transition cursor-pointer"
                    title="View / Print Trip Sheet"
                  >
                    <FileText class="w-3.5 h-3.5" />
                    <span>Sheet</span>
                  </button>
                  <button
                    type="button"
                    @click="openApproveModal(t)"
                    class="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer"
                    :class="activeTab === 'READY_TO_SETTLE'
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                      : 'bg-[#1b3b5f] hover:bg-[#132c49] text-white shadow-2xs'"
                  >
                    <Edit2 v-if="activeTab === 'READY_TO_SETTLE'" class="w-3.5 h-3.5" />
                    <Wallet v-else class="w-3.5 h-3.5" />
                    <span>{{ activeTab === 'READY_TO_SETTLE' ? 'Edit' : 'Approve' }}</span>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- TAB 3: Settled Batches -->
    <template v-else>
      <!-- Search Bar by Settlement # / Trip # -->
      <div class="bg-white rounded-xl border border-[#e5e2dc] shadow-xs p-3 flex items-center justify-between gap-3">
        <div class="relative w-full sm:max-w-sm">
          <Search class="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <input
            v-model="settlementSearch"
            type="text"
            placeholder="Search by Settlement # (e.g. SET-2612-0001) or Trip #..."
            class="w-full pl-9 pr-8 py-1.5 border border-gray-300 rounded-lg text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f]"
          />
          <button
            v-if="settlementSearch"
            type="button"
            @click="settlementSearch = ''"
            class="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 cursor-pointer"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
        <div class="text-xs text-gray-500 whitespace-nowrap tabular-nums hidden sm:block">
          Showing <strong class="text-gray-900">{{ filteredSettlements.length }}</strong>
        </div>
      </div>

      <div v-if="filteredSettlements.length === 0 && legacySettledTrips.length === 0" class="py-16 text-center bg-white rounded-xl border border-[#e5e2dc]">
        <Wallet class="w-8 h-8 text-gray-300 mx-auto mb-2" />
        <p class="text-sm font-bold text-gray-800">
          {{ settlementSearch ? 'No settlements match your search' : 'No settlement entries yet' }}
        </p>
        <p class="text-xs text-gray-500 mt-1">
          {{ settlementSearch ? 'Try another Settlement # or clear the search box.' : 'Approve trips first, then select and settle them from Ready to Settle.' }}
        </p>
      </div>

      <div v-else class="space-y-4">
        <div
          v-for="s in filteredSettlements"
          :key="s.id"
          class="bg-white rounded-xl border border-[#e5e2dc] shadow-xs overflow-hidden"
        >
          <!-- Settlement Batch Header (Click to expand/collapse trips) -->
          <div
            @click="toggleSettlementExpand(s.id)"
            class="px-4 py-3.5 bg-slate-50/80 hover:bg-slate-100/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors"
            :class="{ 'border-b border-gray-200': expandedSettlementIds.has(s.id) }"
          >
            <div class="space-y-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2.5 py-0.5 rounded-md bg-[#1b3b5f] text-white text-xs font-extrabold tracking-wide">
                  {{ s.settlementNumber }}
                </span>
                <span class="text-xs font-bold text-gray-900">{{ s.driverName || 'Driver' }}</span>
                <span v-if="s.paymentMode" class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                  {{ s.paymentMode }}
                </span>
                <span class="text-[11px] text-gray-500 tabular-nums">
                  Settled {{ formatDateDMY(s.settledAt) }} • {{ s.trips?.length || 0 }} {{ (s.trips?.length || 0) === 1 ? 'trip' : 'trips' }}
                </span>
              </div>
              <p v-if="s.notes" class="text-[11px] text-amber-800 italic">Note: {{ s.notes }}</p>
            </div>

            <div class="flex items-center gap-2 flex-wrap">
              <div class="text-right mr-2">
                <div class="text-[10px] uppercase font-bold text-gray-400">Company Paid</div>
                <div class="text-sm font-black text-emerald-700 tabular-nums">{{ formatINR(s.totalPaidByCompany) }}</div>
              </div>
              <button
                type="button"
                @click.stop="openEditSettlementModal(s)"
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-gray-700 bg-white hover:bg-gray-100 border border-gray-300 transition cursor-pointer"
              >
                <Edit2 class="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                @click.stop="printSettlementA4(s)"
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] transition cursor-pointer shadow-2xs"
              >
                <Printer class="w-3.5 h-3.5" />
                <span>Print A4</span>
              </button>
              <button
                type="button"
                @click.stop="toggleSettlementExpand(s.id)"
                class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#1b3b5f] bg-white hover:bg-slate-100 border border-gray-300 transition cursor-pointer"
              >
                <span>View</span>
                <ChevronDown
                  class="w-3.5 h-3.5 transition-transform duration-200"
                  :class="{ 'rotate-180': expandedSettlementIds.has(s.id) }"
                />
              </button>
            </div>
          </div>

          <!-- Trips inside Settlement (Collapsible Dropdown) -->
          <div v-if="expandedSettlementIds.has(s.id)" class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="bg-white border-b border-gray-100 text-[10px] font-bold uppercase text-gray-400">
                  <th class="px-4 py-2">Trip #</th>
                  <th class="px-3 py-2">Date</th>
                  <th class="px-3 py-2">Driver / Vehicle</th>
                  <th class="px-3 py-2">Parties</th>
                  <th class="px-3 py-2 text-right">Total Hire</th>
                  <th class="px-3 py-2 text-right">Company Paid</th>
                  <th class="px-4 py-2 text-center">Mode</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                <tr v-for="t in s.trips" :key="t.id" class="hover:bg-slate-50/50">
                  <td class="px-4 py-2 font-bold text-gray-900 whitespace-nowrap">{{ t.tripNumber }}</td>
                  <td class="px-3 py-2 text-gray-500 tabular-nums whitespace-nowrap">{{ formatDateDMY(t.createdAt) }}</td>
                  <td class="px-3 py-2 text-gray-700 whitespace-nowrap">
                    {{ t.driverName }} <span class="text-gray-400">• {{ t.vehicleNumber || '—' }}</span>
                  </td>
                  <td class="px-3 py-2 text-gray-700">
                    {{
                      Array.from(
                        new Set((t.stops || []).map((st: any) => st?.order?.customer?.company || st?.order?.customer?.name || st?.customerName).filter(Boolean))
                      ).join(', ') || '—'
                    }}
                  </td>
                  <td class="px-3 py-2 text-right font-semibold text-gray-700 tabular-nums whitespace-nowrap">{{ formatINR(t.totalHireCharges) }}</td>
                  <td class="px-3 py-2 text-right font-bold text-gray-950 tabular-nums whitespace-nowrap">{{ formatINR(t.paidByCompany) }}</td>
                  <td class="px-4 py-2 text-center whitespace-nowrap">
                    <span
                      v-if="t.paidByCompanyMode || t.paidByPartyMode"
                      class="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                    >
                      {{ t.paidByCompanyMode || t.paidByPartyMode }}
                    </span>
                    <span v-else class="text-gray-400">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Legacy Settled Trips (before batch system) -->
        <div v-if="legacySettledTrips.length > 0" class="bg-white rounded-xl border border-gray-200 p-4 space-y-2">
          <div class="text-xs font-bold text-gray-600 uppercase tracking-wider">Earlier Individual Settled Trips ({{ legacySettledTrips.length }})</div>
          <div class="divide-y divide-gray-100 text-xs">
            <div v-for="t in legacySettledTrips" :key="t.id" class="py-2 flex items-center justify-between gap-2">
              <div>
                <span class="font-bold text-gray-900">{{ t.tripNumber }}</span>
                <span class="text-gray-500 ml-2">{{ t.driverName }} • {{ formatDateDMY(t.settledAt || t.createdAt) }}</span>
              </div>
              <div class="font-bold text-emerald-700 tabular-nums">{{ formatINR(t.totalHireCharges) }}</div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Floating Bottom Pill for Multi-Select in Ready to Settle -->
    <Teleport to="body">
      <div
        v-if="activeTab === 'READY_TO_SETTLE' && selectedReadyIds.length > 0"
        class="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-[120] w-[94%] max-w-2xl bg-[#1b3b5f] text-white rounded-2xl shadow-2xl border border-white/15 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div class="flex items-center gap-3 flex-wrap">
          <div class="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-extrabold tabular-nums">
            {{ selectedReadySummary.count }} {{ selectedReadySummary.count === 1 ? 'trip' : 'trips' }} selected
          </div>
          <div class="text-xs">
            <span class="text-sky-200">Total to Pay:</span>
            <strong class="text-base font-black ml-1.5 tabular-nums">{{ formatINR(selectedReadySummary.totalCompany) }}</strong>
            <span v-if="selectedReadySummary.totalParty > 0" class="text-[11px] text-sky-200 ml-1.5 tabular-nums">
              (+ {{ formatINR(selectedReadySummary.totalParty) }} by party)
            </span>
          </div>
        </div>

        <div class="flex items-center gap-2 justify-end flex-wrap">
          <button
            type="button"
            @click="selectedReadyIds = []"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-sky-100 hover:bg-white/10 transition cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            @click="openReviewSettleModal"
            :disabled="isBatchSettling"
            class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-white shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 class="w-3.5 h-3.5" />
            <span>Review &amp; Settle</span>
          </button>
        </div>
      </div>
    </Teleport>

    <!-- Review & Settle Confirmation Modal (Tab 2) -->
    <Teleport to="body">
      <div
        v-if="isReviewSettleOpen && selectedReadyTrips.length > 0"
        class="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
        @click.self="closeReviewSettleModal"
      >
        <div class="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-[#e5e2dc] overflow-hidden flex flex-col max-h-[88vh]">
          <div class="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-sm sm:text-base font-bold text-gray-900">Review &amp; Settle Trips</h2>
                <span class="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[#1b3b5f] text-[11px] font-bold tabular-nums">
                  {{ selectedReadySummary.count }} {{ selectedReadySummary.count === 1 ? 'Trip' : 'Trips' }}
                </span>
              </div>
              <p class="text-[11px] text-gray-500 mt-0.5">
                Confirm the trips and totals below to create a settlement voucher.
              </p>
            </div>
            <button
              type="button"
              @click="closeReviewSettleModal"
              class="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-5 overflow-y-auto space-y-4 text-xs">
            <div class="grid grid-cols-3 gap-2.5">
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div class="text-[10px] font-bold uppercase text-gray-500">Payable by Company</div>
                <div class="text-sm font-black text-[#1b3b5f] tabular-nums mt-0.5">{{ formatINR(selectedReadySummary.totalCompany) }}</div>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div class="text-[10px] font-bold uppercase text-gray-500">Total Hire</div>
                <div class="text-sm font-bold text-gray-900 tabular-nums mt-0.5">{{ formatINR(selectedReadySummary.totalHire) }}</div>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div class="text-[10px] font-bold uppercase text-gray-500">Payment Mode</div>
                <div class="text-sm font-bold text-emerald-700 mt-0.5">{{ selectedReadySummary.modeLabel }}</div>
              </div>
            </div>

            <div class="border border-gray-200 rounded-xl overflow-hidden">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-slate-50 border-b border-gray-200 text-[10px] font-bold uppercase text-gray-500">
                    <th class="px-3 py-2">Trip #</th>
                    <th class="px-3 py-2">Date</th>
                    <th class="px-3 py-2">Driver</th>
                    <th class="px-3 py-2 text-center">Mode</th>
                    <th class="px-3 py-2 text-right">Payable Co.</th>
                    <th class="px-3 py-2 text-right">Total Hire</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100 tabular-nums">
                  <tr v-for="t in selectedReadyTrips" :key="t.id">
                    <td class="px-3 py-2 font-bold text-gray-900 whitespace-nowrap">{{ t.tripNumber }}</td>
                    <td class="px-3 py-2 text-gray-500 whitespace-nowrap">{{ formatDateDMY(t.createdAt) }}</td>
                    <td class="px-3 py-2 text-gray-800 whitespace-nowrap">{{ t.driverName }}</td>
                    <td class="px-3 py-2 text-center whitespace-nowrap">
                      <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                        {{ t.paidByCompanyMode || t.paidByPartyMode || '—' }}
                      </span>
                    </td>
                    <td class="px-3 py-2 text-right font-bold text-gray-900 whitespace-nowrap">{{ formatINR(t.paidByCompany) }}</td>
                    <td class="px-3 py-2 text-right text-gray-600 whitespace-nowrap">{{ formatINR(t.totalHireCharges) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <label class="block text-[11px] font-semibold text-gray-600 mb-1">Settlement Notes / Remarks (Optional)</label>
              <textarea
                v-model="batchSettlementNotes"
                rows="2"
                placeholder="Optional note for this settlement voucher..."
                class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f] resize-none"
              ></textarea>
            </div>
          </div>

          <div class="px-5 py-3.5 bg-slate-50 border-t border-gray-200 flex items-center justify-between gap-3">
            <div class="text-xs text-gray-600">
              Total Payable: <strong class="text-emerald-700 tabular-nums">{{ formatINR(selectedReadySummary.totalCompany) }}</strong>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="closeReviewSettleModal"
                :disabled="isBatchSettling"
                class="px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-700 bg-white hover:bg-gray-100 border border-gray-300 transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                @click="settleSelectedTrips"
                :disabled="isBatchSettling"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                <Loader2 v-if="isBatchSettling" class="w-3.5 h-3.5 animate-spin" />
                <CheckCircle2 v-else class="w-3.5 h-3.5" />
                <span>Settle All</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Approve Payout Modal (Step 1: Pending Approval -> Ready to Settle) -->
    <Teleport to="body">
      <div
        v-if="settlingTrip"
        class="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
        @click.self="closeApproveModal"
      >
      <div class="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-[#e5e2dc] overflow-hidden">
        <!-- Modal Header -->
        <div class="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-sm sm:text-base font-bold text-gray-900">Approve Driver Trip Payout</h2>
              <span class="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[#1b3b5f] text-[11px] font-bold">
                {{ settlingTrip.tripNumber }}
              </span>
            </div>
            <p class="text-[11px] text-gray-500 mt-0.5">
              {{ settlingTrip.driverName }} • {{ formatDateDMY(settlingTrip.createdAt) }}
            </p>
          </div>
          <button
            type="button"
            @click="closeApproveModal"
            class="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Modal Body -->
        <div class="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <!-- Estimated Comparison Banner -->
          <div class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <div class="text-xs font-bold text-gray-800">Estimated Hire Charges</div>
              <div class="text-[10.5px] text-gray-500">
                Stops: {{ settlingTrip.parties?.join(', ') || '—' }}
              </div>
            </div>
            <div class="text-sm font-black text-[#1b3b5f] tabular-nums">
              {{ formatINR(settlingTrip.estimatedHireCharges) }}
            </div>
          </div>

          <!-- Final Total Hire Charges -->
          <div>
            <label class="block text-xs font-bold text-gray-800 mb-1">
              Final Approved Hire Charges (₹) <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="modalForm.totalHireCharges"
              type="number"
              min="0"
              step="1"
              placeholder="Enter final amount to be paid..."
              class="w-full px-3 py-2 text-sm font-bold text-gray-900 bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
            />
          </div>

          <!-- Paid by Company -->
          <div class="p-3.5 rounded-xl bg-slate-50/70 border border-gray-200 space-y-2.5">
            <div class="text-[11px] font-bold text-gray-700 uppercase tracking-wider">Payable by Company</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label class="block text-[11px] font-semibold text-gray-600 mb-1">Company Name</label>
                <div class="w-full px-2.5 py-1.5 text-xs font-bold text-gray-900 bg-white border border-gray-200 rounded-lg">
                  Sri Lakshmi Plywoods
                </div>
              </div>

              <div>
                <label class="block text-[11px] font-semibold text-gray-600 mb-1">Company Amount (₹)</label>
                <input
                  v-model="modalForm.paidByCompany"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  class="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                />
                <div class="flex items-center justify-between mt-1.5 mb-1">
                  <span class="text-[10px] font-semibold text-gray-500">
                    Mode <span v-if="settlementBalance.company > 0" class="text-rose-500">*</span>
                  </span>
                  <span v-if="settlementBalance.missingCompanyMode" class="text-[10px] font-bold text-rose-600">Select mode</span>
                </div>
                <div class="flex items-center gap-1">
                  <button
                    v-for="m in paymentModes"
                    :key="m"
                    type="button"
                    @click="modalForm.paidByCompanyMode = modalForm.paidByCompanyMode === m ? null : m"
                    class="flex-1 py-1 rounded text-[10px] font-bold border transition cursor-pointer"
                    :class="modalForm.paidByCompanyMode === m
                      ? 'bg-[#1b3b5f] text-white border-[#1b3b5f]'
                      : settlementBalance.missingCompanyMode
                        ? 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'"
                  >
                    {{ m }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Paid by Party -->
          <div class="p-3.5 rounded-xl bg-slate-50/70 border border-gray-200 space-y-2.5">
            <div class="text-[11px] font-bold text-gray-700 uppercase tracking-wider">Paid by Party (Optional)</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label class="block text-[11px] font-semibold text-gray-600 mb-1">Party Name</label>
                <select
                  v-model="modalForm.paidByPartyChoice"
                  class="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                >
                  <option value="">None</option>
                  <option v-for="p in modalParties" :key="p" :value="p">{{ p }}</option>
                  <option value="__CUSTOM__">Other / Custom...</option>
                </select>
                <input
                  v-if="modalForm.paidByPartyChoice === '__CUSTOM__'"
                  v-model="modalForm.customPartyName"
                  type="text"
                  placeholder="Enter party name..."
                  class="mt-1.5 w-full px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                />
              </div>

              <div>
                <label class="block text-[11px] font-semibold text-gray-600 mb-1">Party Amount (₹)</label>
                <input
                  v-model="modalForm.paidByParty"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  class="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                />
                <div class="flex items-center justify-between mt-1.5 mb-1">
                  <span class="text-[10px] font-semibold text-gray-500">
                    Mode <span v-if="settlementBalance.party > 0" class="text-rose-500">*</span>
                  </span>
                  <span v-if="settlementBalance.missingPartyMode" class="text-[10px] font-bold text-rose-600">Select mode</span>
                </div>
                <div class="flex items-center gap-1">
                  <button
                    v-for="m in paymentModes"
                    :key="m"
                    type="button"
                    @click="modalForm.paidByPartyMode = modalForm.paidByPartyMode === m ? null : m"
                    class="flex-1 py-1 rounded text-[10px] font-bold border transition cursor-pointer"
                    :class="modalForm.paidByPartyMode === m
                      ? 'bg-[#1b3b5f] text-white border-[#1b3b5f]'
                      : settlementBalance.missingPartyMode
                        ? 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'"
                  >
                    {{ m }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Split Balance Safeguard Indicator -->
          <div
            class="flex items-center justify-between px-3.5 py-2 rounded-xl border text-xs"
            :class="settlementBalance.isBalanced
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'"
          >
            <span class="font-semibold">
              Company (₹ {{ settlementBalance.company.toLocaleString('en-IN') }}) + Party (₹ {{ settlementBalance.party.toLocaleString('en-IN') }})
              = ₹ {{ settlementBalance.splitSum.toLocaleString('en-IN') }}
            </span>
            <span class="font-bold tabular-nums">
              <template v-if="settlementBalance.isBalanced">✓ Matches Total</template>
              <template v-else-if="!settlementBalance.hasTotal">Enter total</template>
              <template v-else-if="settlementBalance.diff > 0">Short by ₹ {{ settlementBalance.diff.toLocaleString('en-IN') }}</template>
              <template v-else>Exceeds by ₹ {{ Math.abs(settlementBalance.diff).toLocaleString('en-IN') }}</template>
            </span>
          </div>

          <!-- Settlement Notes -->
          <div>
            <label class="block text-[11px] font-semibold text-gray-600 mb-1">Notes / Remarks</label>
            <textarea
              v-model="modalForm.settlementNotes"
              rows="2"
              placeholder="Optional note (e.g. extra unloading charge approved)..."
              class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f] resize-none"
            ></textarea>
          </div>
        </div>

        <!-- Modal Footer -->
        <div class="px-5 py-3.5 bg-slate-50 border-t border-gray-200 flex items-center justify-between gap-2">
          <button
            v-if="settlingTrip.isApprovedForSettlement && !settlingTrip.isSettled"
            type="button"
            @click="submitApproval(false)"
            :disabled="isSavingApproval"
            class="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer disabled:opacity-50"
          >
            Move Back
          </button>
          <span v-else></span>

          <div class="flex items-center gap-2">
            <button
              type="button"
              @click="closeApproveModal"
              :disabled="isSavingApproval"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-700 bg-white hover:bg-gray-100 border border-gray-300 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="submitApproval(true)"
              :disabled="isSavingApproval || !settlementBalance.canApprove"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#1b3b5f] hover:bg-[#132c49] text-white shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Loader2 v-if="isSavingApproval" class="w-3.5 h-3.5 animate-spin" />
              <CheckCircle2 v-else class="w-3.5 h-3.5" />
              <span>{{ settlingTrip.isApprovedForSettlement ? 'Save Changes' : 'Approve Payout' }}</span>
            </button>
          </div>
        </div>
      </div>
      </div>
    </Teleport>

    <!-- Edit Settlement Batch Modal (Tab 3) -->
    <Teleport to="body">
      <div
        v-if="editingSettlement"
        class="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
        @click.self="closeEditSettlementModal"
      >
      <div class="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-[#e5e2dc] overflow-hidden flex flex-col max-h-[88vh]">
        <div class="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-sm sm:text-base font-bold text-gray-900">Edit Settlement Entry</h2>
              <span class="px-2 py-0.5 rounded bg-[#1b3b5f] text-white text-xs font-bold">
                {{ editingSettlement.settlementNumber }}
              </span>
            </div>
            <p class="text-[11px] text-gray-500 mt-0.5">
              Remove trips (returns them to Ready to Settle) or add approved trips from Ready to Settle.
            </p>
          </div>
          <button
            type="button"
            @click="closeEditSettlementModal"
            class="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4 text-xs">
          <!-- Section 1: Trips in this Settlement -->
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1.5">
              Trips in this Settlement ({{ editSettlementIncludedTrips.length }})
            </div>
            <div class="border border-gray-200 rounded-xl divide-y divide-gray-100 max-h-52 overflow-y-auto">
              <div
                v-for="t in editSettlementIncludedTrips"
                :key="t.id"
                class="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
              >
                <div class="min-w-0">
                  <div class="font-bold text-gray-900 flex items-center gap-1.5 flex-wrap">
                    <span>{{ t.tripNumber }}</span>
                    <span class="font-normal text-gray-500">• {{ t.driverName }}</span>
                  </div>
                  <div class="text-[10.5px] text-gray-500 tabular-nums">{{ formatDateDMY(t.createdAt) }}</div>
                </div>
                <div class="flex items-center gap-2.5 shrink-0 flex-wrap justify-end">
                  <div class="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                    <button
                      v-for="m in paymentModes"
                      :key="m"
                      type="button"
                      @click="editSettlementTripModes[t.id] = m"
                      class="px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer"
                      :class="editSettlementTripModes[t.id] === m
                        ? 'bg-[#1b3b5f] text-white shadow-2xs'
                        : 'text-gray-600 hover:bg-white'"
                    >
                      {{ m }}
                    </button>
                  </div>
                  <div class="text-right tabular-nums">
                    <div class="font-bold text-gray-900">{{ formatINR(t.paidByCompany) }}</div>
                    <div class="text-[10px] text-gray-400">Hire: {{ formatINR(t.totalHireCharges) }}</div>
                  </div>
                  <button
                    type="button"
                    @click="removeTripFromEditSettlement(t.id)"
                    :disabled="editSettlementIncludedTrips.length <= 1"
                    class="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    :title="editSettlementIncludedTrips.length <= 1 ? 'At least 1 trip is required' : 'Remove trip from settlement'"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Section 2: Add Trips from Ready to Settle -->
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-sky-800 mb-1.5">
              Add from Ready to Settle ({{ editSettlementAvailableTrips.length }})
            </div>
            <div v-if="editSettlementAvailableTrips.length === 0" class="p-3 text-center text-gray-400 border border-dashed border-gray-200 rounded-xl">
              No other approved trips available to add.
            </div>
            <div v-else class="border border-sky-200 rounded-xl divide-y divide-gray-100 max-h-44 overflow-y-auto">
              <div
                v-for="t in editSettlementAvailableTrips"
                :key="t.id"
                class="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-sky-50/30"
              >
                <div class="min-w-0">
                  <div class="font-bold text-gray-900 flex items-center gap-1.5 flex-wrap">
                    <span>{{ t.tripNumber }}</span>
                    <span class="font-normal text-gray-500">• {{ t.driverName }}</span>
                    <span
                      v-if="t.paidByCompanyMode || t.paidByPartyMode"
                      class="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[9.5px] font-bold"
                    >
                      {{ t.paidByCompanyMode || t.paidByPartyMode }}
                    </span>
                  </div>
                  <div class="text-[10.5px] text-gray-500 tabular-nums">{{ formatDateDMY(t.createdAt) }}</div>
                </div>
                <div class="flex items-center gap-3 shrink-0">
                  <div class="text-right tabular-nums">
                    <div class="font-bold text-gray-900">{{ formatINR(t.paidByCompany) }}</div>
                    <div class="text-[10px] text-gray-400">Hire: {{ formatINR(t.totalHireCharges) }}</div>
                  </div>
                  <button
                    type="button"
                    @click="addTripToEditSettlement(t.id)"
                    class="px-2.5 py-1 rounded-lg text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label class="block text-[11px] font-semibold text-gray-600 mb-1">Settlement Notes</label>
            <input
              v-model="editSettlementNotes"
              type="text"
              placeholder="Optional note..."
              class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
            />
          </div>
        </div>

        <div class="px-5 py-3.5 bg-slate-50 border-t border-gray-200 flex items-center justify-between gap-3">
          <div class="text-xs">
            <span class="text-gray-500">Selected:</span>
            <strong class="text-gray-900 ml-1 tabular-nums">{{ editSettlementTotals.count }} trips</strong>
            <span class="text-gray-400 mx-1.5">•</span>
            <span class="text-gray-500">Company Total:</span>
            <strong class="text-emerald-700 ml-1 tabular-nums">{{ formatINR(editSettlementTotals.totalCompany) }}</strong>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              @click="closeEditSettlementModal"
              :disabled="isSavingSettlementEdit"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-700 bg-white hover:bg-gray-100 border border-gray-300 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="saveEditedSettlement"
              :disabled="isSavingSettlementEdit || editSettlementTripIds.length === 0"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#1b3b5f] hover:bg-[#132c49] text-white transition cursor-pointer disabled:opacity-50"
            >
              <Loader2 v-if="isSavingSettlementEdit" class="w-3.5 h-3.5 animate-spin" />
              <CheckCircle2 v-else class="w-3.5 h-3.5" />
              <span>Save Changes</span>
            </button>
          </div>
        </div>
      </div>
      </div>
    </Teleport>

    <!-- Trip Sheet Preview Modal -->
    <TripSheetModal
      :isOpen="isTripSheetOpen"
      :trip="selectedSheetTrip"
      @close="isTripSheetOpen = false"
      @saved="onTripSheetSaved"
    />
  </div>
</template>
