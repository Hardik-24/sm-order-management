<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { X, Printer, Download, Save, Loader2, FileText, CheckCircle2 } from 'lucide-vue-next'
import { useSnackbar } from '~/composables/useSnackbar'
import {
  DEFAULT_TRIP_START,
  buildTripSheetDataFromTrip,
  renderTripSheetCanvas,
  downloadTripSheetPng,
  printTripSheetA5,
  type PaymentMode
} from '~/utils/tripSheetImage'

const props = defineProps<{
  isOpen: boolean
  trip: any | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saved', updatedTrip: any): void
}>()

const { show: showSnackbar } = useSnackbar()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const isSaving = ref(false)
const isLoadingEstimate = ref(false)
const bwPreview = ref(false)
const isDirty = ref(false)

const estimatedHireCharges = ref<number | null>(null)
const matchedHistoryCount = ref(0)

const form = ref({
  startLocationName: DEFAULT_TRIP_START.party,
  startLocationAddress: DEFAULT_TRIP_START.address,
  remarks: '',
  totalHireCharges: '' as string | number,
  paidByCompany: '' as string | number,
  paidByCompanyMode: null as PaymentMode,
  paidByPartyChoice: '' as string, // '' | '__CUSTOM__' | party name
  customPartyName: '',
  paidByParty: '' as string | number,
  paidByPartyMode: null as PaymentMode
})

const tripParties = computed<string[]>(() => {
  const stops = Array.isArray(props.trip?.stops) ? props.trip.stops : []
  const seen = new Set<string>()
  const list: string[] = []
  for (const s of stops) {
    const name = String(
      s?.order?.customer?.company || s?.order?.customer?.name || s?.customerName || ''
    ).trim()
    if (name && !seen.has(name)) {
      seen.add(name)
      list.push(name)
    }
  }
  return list
})

const resolvedPaidByPartyName = computed<string | null>(() => {
  if (form.value.paidByPartyChoice === '__CUSTOM__') {
    const t = form.value.customPartyName.trim()
    return t.length ? t : null
  }
  const t = form.value.paidByPartyChoice.trim()
  return t.length ? t : null
})

function toOptionalNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null
  const n = Number(val)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function redrawCanvas() {
  if (!canvasRef.value || !props.trip) return
  const sheetData = buildTripSheetDataFromTrip(props.trip, {
    startLocationName: form.value.startLocationName,
    startLocationAddress: form.value.startLocationAddress,
    remarks: form.value.remarks,
    estimatedHireCharges: estimatedHireCharges.value,
    totalHireCharges: toOptionalNum(form.value.totalHireCharges),
    paidByCompany: toOptionalNum(form.value.paidByCompany),
    paidByCompanyMode: form.value.paidByCompanyMode,
    paidByPartyName: resolvedPaidByPartyName.value,
    paidByParty: toOptionalNum(form.value.paidByParty),
    paidByPartyMode: form.value.paidByPartyMode
  })
  renderTripSheetCanvas(canvasRef.value, sheetData)
}

async function fetchEstimatedHire(tripId: string) {
  isLoadingEstimate.value = true
  estimatedHireCharges.value = null
  matchedHistoryCount.value = 0
  try {
    const res = await $fetch<any>(`/api/trips/${tripId}/estimated-hire`)
    estimatedHireCharges.value = res?.estimatedHireCharges ?? null
    matchedHistoryCount.value = Number(res?.matchedTrips || 0)
  } catch (err) {
    console.error('Failed to fetch estimated hire charges:', err)
  } finally {
    isLoadingEstimate.value = false
    await nextTick()
    redrawCanvas()
  }
}

function initFromTrip() {
  if (!props.trip) return
  const existingPartyName = String(props.trip.paidByPartyName || '').trim()
  const isKnownParty = existingPartyName && tripParties.value.includes(existingPartyName)

  form.value = {
    startLocationName: props.trip.startLocationName || DEFAULT_TRIP_START.party,
    startLocationAddress: props.trip.startLocationAddress || DEFAULT_TRIP_START.address,
    remarks: props.trip.notes || '',
    totalHireCharges: props.trip.totalHireCharges ?? '',
    paidByCompany: props.trip.paidByCompany ?? '',
    paidByCompanyMode: (props.trip.paidByCompanyMode as PaymentMode) || null,
    paidByPartyChoice: existingPartyName ? (isKnownParty ? existingPartyName : '__CUSTOM__') : '',
    customPartyName: existingPartyName && !isKnownParty ? existingPartyName : '',
    paidByParty: props.trip.paidByParty ?? '',
    paidByPartyMode: (props.trip.paidByPartyMode as PaymentMode) || null
  }
  isDirty.value = false
  nextTick(() => redrawCanvas())
  fetchEstimatedHire(props.trip.id)
}

watch(
  () => [props.isOpen, props.trip?.id],
  ([open]) => {
    if (open && props.trip) {
      initFromTrip()
    }
  },
  { immediate: true }
)

watch(
  form,
  () => {
    isDirty.value = true
    nextTick(() => redrawCanvas())
  },
  { deep: true }
)

const toggleMode = (field: 'paidByCompanyMode' | 'paidByPartyMode', mode: Exclude<PaymentMode, null>) => {
  form.value[field] = form.value[field] === mode ? null : mode
}

const handleSave = async (silent = false): Promise<boolean> => {
  if (!props.trip) return false
  isSaving.value = true
  try {
    const res = await $fetch<any>(`/api/trips/${props.trip.id}/sheet`, {
      method: 'PATCH',
      body: {
        startLocationName: form.value.startLocationName,
        startLocationAddress: form.value.startLocationAddress,
        notes: form.value.remarks,
        totalHireCharges: toOptionalNum(form.value.totalHireCharges),
        paidByCompany: toOptionalNum(form.value.paidByCompany),
        paidByCompanyMode: form.value.paidByCompanyMode,
        paidByPartyName: resolvedPaidByPartyName.value,
        paidByParty: toOptionalNum(form.value.paidByParty),
        paidByPartyMode: form.value.paidByPartyMode
      }
    })
    isDirty.value = false
    emit('saved', res.trip)
    if (!silent) {
      showSnackbar('Trip Sheet details saved', 'success')
    }
    return true
  } catch (err: any) {
    showSnackbar(err?.data?.statusMessage || 'Failed to save Trip Sheet details', 'error')
    return false
  } finally {
    isSaving.value = false
  }
}

const handleDownload = async () => {
  if (!canvasRef.value || !props.trip) return
  if (isDirty.value) {
    await handleSave(true)
  }
  redrawCanvas()
  downloadTripSheetPng(canvasRef.value, props.trip.tripNumber)
}

const handlePrint = async () => {
  if (!canvasRef.value || !props.trip) return
  if (isDirty.value) {
    await handleSave(true)
  }
  redrawCanvas()
  printTripSheetA5(canvasRef.value, props.trip.tripNumber)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen && trip"
      class="fixed inset-0 z-[500] flex items-center justify-center bg-black/55 md:backdrop-blur-xs p-3 sm:p-5"
      @click.self="emit('close')"
    >
      <div class="bg-[#faf8f5] border border-[#e5e2dc] rounded-2xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        <!-- Modal Header -->
        <div class="px-5 py-3.5 bg-[#1b3b5f] text-white flex items-center justify-between gap-3 shrink-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <FileText class="w-4 h-4 text-white" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-sm sm:text-base font-bold tracking-tight">Trip Sheet</h2>
                <span class="px-2 py-0.5 rounded bg-white/15 border border-white/30 text-[11px] font-bold">
                  {{ trip.tripNumber }}
                </span>
                <span
                  v-if="trip.isSettled"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/60 text-emerald-100 text-[11px] font-extrabold uppercase tracking-wide"
                >
                  <CheckCircle2 class="w-3 h-3 text-emerald-300" />
                  <span>Settled</span>
                </span>
              </div>
              <p class="text-[11px] text-slate-200 truncate">
                Driver: {{ trip.driverName }} {{ trip.vehicleNumber ? `• ${trip.vehicleNumber}` : '' }}
              </p>
            </div>
          </div>

          <button
            type="button"
            @click="emit('close')"
            class="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white transition cursor-pointer"
            aria-label="Close"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Body: Left Form + Right Live A5 Preview -->
        <div class="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-5">
          <!-- Left: Editable Controls -->
          <div class="lg:col-span-5 space-y-4">
            <!-- Start Location -->
            <div class="bg-white rounded-xl border border-[#e5e2dc] p-4 space-y-2.5">
              <h3 class="text-xs font-bold text-[#1b3b5f] uppercase tracking-wider">Start Location</h3>
              <div>
                <label class="block text-[11px] font-semibold text-gray-600 mb-1">Start Party / Warehouse</label>
                <input
                  v-model="form.startLocationName"
                  type="text"
                  class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                  placeholder="SLP Warehouse 1"
                />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-gray-600 mb-1">Start Address</label>
                <textarea
                  v-model="form.startLocationAddress"
                  rows="2"
                  class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f] resize-none"
                ></textarea>
              </div>
            </div>

            <!-- Remarks / Notes -->
            <div class="bg-white rounded-xl border border-[#e5e2dc] p-4 space-y-2">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-bold text-[#1b3b5f] uppercase tracking-wider">Remarks / Notes</h3>
                <span class="text-[10px] text-gray-400">Leave blank for empty line</span>
              </div>
              <textarea
                v-model="form.remarks"
                rows="2"
                placeholder="Optional trip remarks or instructions..."
                class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f] resize-none"
              ></textarea>
            </div>

            <!-- Trip Hire Charges & Payment Details -->
            <div class="bg-white rounded-xl border border-[#e5e2dc] p-4 space-y-3.5">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-bold text-[#1b3b5f] uppercase tracking-wider">Hire Charges & Payment</h3>
                <span class="text-[10px] text-gray-400">Blank fields print as lines</span>
              </div>

              <!-- Estimated Hire Charges (DB History) -->
              <div class="flex items-center justify-between px-3 py-2 rounded-lg bg-[#f8fafc] border border-gray-200">
                <div>
                  <div class="text-xs font-semibold text-gray-700">Estimated Hire Charges</div>
                  <div class="text-[10px] text-gray-500">
                    <span v-if="isLoadingEstimate">Checking driver history…</span>
                    <span v-else-if="matchedHistoryCount > 0">
                      From {{ matchedHistoryCount }} past trip{{ matchedHistoryCount > 1 ? 's' : '' }} to same end location
                    </span>
                    <span v-else>No past trip history for this driver &amp; end location</span>
                  </div>
                </div>
                <div class="text-sm font-bold text-[#1b3b5f]">
                  {{ estimatedHireCharges !== null ? `₹ ${Number(estimatedHireCharges).toLocaleString('en-IN')}` : '—' }}
                </div>
              </div>

              <!-- Final Hire Charges -->
              <div>
                <label class="block text-[11px] font-semibold text-gray-700 mb-1">Final Hire Charges (₹)</label>
                <input
                  v-model="form.totalHireCharges"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Leave blank to fill by hand"
                  class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                />
              </div>

              <!-- Payable by Shri Lakshmi Plywoods -->
              <div class="pt-2 border-t border-gray-100 space-y-2">
                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] font-semibold text-gray-600">Payable by</span>
                  <span class="px-2 py-0.5 rounded bg-[#eff6ff] border border-[#1b3b5f] text-[#1b3b5f] text-[10.5px] font-bold">
                    Shri Lakshmi Plywoods
                  </span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <input
                    v-model="form.paidByCompany"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Amount (₹)"
                    class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                  />
                  <div class="flex items-center gap-1">
                    <button
                      v-for="m in (['CASH', 'UPI', 'BANK'] as const)"
                      :key="m"
                      type="button"
                      @click="toggleMode('paidByCompanyMode', m)"
                      class="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer"
                      :class="form.paidByCompanyMode === m
                        ? 'bg-[#1b3b5f] text-white border-[#1b3b5f]'
                        : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'"
                    >
                      {{ m === 'CASH' ? 'Cash' : m === 'UPI' ? 'UPI' : 'Bank' }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Partial Charges Paid by Party -->
              <div class="pt-2 border-t border-gray-100 space-y-2">
                <label class="block text-[11px] font-semibold text-gray-700">Partial Charges Paid by Party</label>
                <select
                  v-model="form.paidByPartyChoice"
                  class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f] cursor-pointer"
                >
                  <option value="">None (Show "Partial Charges Paid by Party")</option>
                  <option v-for="p in tripParties" :key="p" :value="p">{{ p }}</option>
                  <option value="__CUSTOM__">Custom Party Name…</option>
                </select>
                <input
                  v-if="form.paidByPartyChoice === '__CUSTOM__'"
                  v-model="form.customPartyName"
                  type="text"
                  placeholder="Enter party name for pill..."
                  class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                />
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <input
                    v-model="form.paidByParty"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Amount (₹)"
                    class="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/25 focus:border-[#1b3b5f]"
                  />
                  <div class="flex items-center gap-1">
                    <button
                      v-for="m in (['CASH', 'UPI', 'BANK'] as const)"
                      :key="m"
                      type="button"
                      @click="toggleMode('paidByPartyMode', m)"
                      class="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer"
                      :class="form.paidByPartyMode === m
                        ? 'bg-[#1b3b5f] text-white border-[#1b3b5f]'
                        : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'"
                    >
                      {{ m === 'CASH' ? 'Cash' : m === 'UPI' ? 'UPI' : 'Bank' }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right: Live A5 Portrait Preview -->
          <div class="lg:col-span-7 flex flex-col items-center">
            <div class="w-full max-w-[490px] flex items-center justify-between mb-2">
              <span class="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Live A5 Portrait Preview</span>
              <label class="inline-flex items-center gap-1.5 text-[11px] font-medium text-gray-700 cursor-pointer select-none">
                <input v-model="bwPreview" type="checkbox" class="accent-[#1b3b5f] cursor-pointer" />
                B&amp;W Print Sim
              </label>
            </div>
            <div class="w-full max-w-[490px] rounded-xl overflow-hidden shadow-lg border border-[#e5e2dc] bg-[#faf8f5]">
              <canvas
                ref="canvasRef"
                class="w-full h-auto block transition duration-150"
                :style="{ filter: bwPreview ? 'grayscale(100%) contrast(1.06)' : 'none' }"
              ></canvas>
            </div>
          </div>
        </div>

        <!-- Modal Footer -->
        <div class="px-5 py-3 bg-white border-t border-[#e5e2dc] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            @click="emit('close')"
            class="px-3.5 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 border border-gray-200 transition cursor-pointer"
          >
            Close
          </button>

          <div class="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              @click="handleSave(false)"
              :disabled="isSaving"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#1b3b5f] text-[#1b3b5f] hover:bg-[#eff6ff] transition cursor-pointer disabled:opacity-50"
            >
              <Loader2 v-if="isSaving" class="w-3.5 h-3.5 animate-spin" />
              <Save v-else class="w-3.5 h-3.5" />
              <span>{{ isDirty ? 'Save Details' : 'Saved' }}</span>
            </button>

            <button
              type="button"
              @click="handleDownload"
              :disabled="isSaving"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-gray-800 hover:bg-gray-900 text-white transition cursor-pointer disabled:opacity-50"
            >
              <Download class="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>

            <button
              type="button"
              @click="handlePrint"
              :disabled="isSaving"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#1b3b5f] hover:bg-[#132c49] text-white shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              <Printer class="w-3.5 h-3.5" />
              <span>Print A5</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
