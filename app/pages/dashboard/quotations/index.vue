<template>
  <div class="space-y-5 sm:space-y-6 md:space-y-8 max-w-7xl mx-auto pb-16">
    <!-- Top Header (Matching billing.vue:195-213) -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-gray-900 tracking-tight">Quotations & Pricing Estimates</h1>
        <p class="text-xs sm:text-sm text-gray-500 mt-1">
          Manage hardware price estimates, check stock availability, and share branded quotation slips.
        </p>
      </div>

      <!-- Action Button (Matching billing.vue action buttons) -->
      <div class="flex items-center gap-3 shrink-0">
        <button
          type="button"
          @click="openNewQuoteModal"
          class="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1b3b5f] hover:bg-[#132c49] rounded-lg shadow-sm transition-colors cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>Create New Quotation</span>
        </button>
      </div>
    </div>

    <!-- Quick Stats Cards (Matching billing.vue:216-284 exact structure & typography) -->
    <div ref="statsContainerRef" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 select-none">
      <!-- 1. Total Quotes -->
      <div 
        @click="handleClearDateFilter"
        class="rounded-xl border p-3.5 sm:p-5 shadow-sm cursor-pointer hover:shadow-md transition-all duration-200 active:scale-[0.98]"
        :class="!startDate && !endDate && !statusFilter 
          ? '!bg-blue-100/90 !border-[#1b3b5f] ring-2 ring-[#1b3b5f]/30 shadow-md' 
          : 'bg-white border-[#e5e2dc] hover:border-blue-300 hover:bg-blue-50/20'"
        title="Click to view all quotes (clear date filter)"
      >
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border transition-colors" :class="!startDate && !endDate && !statusFilter ? 'bg-[#1b3b5f] text-white border-[#1b3b5f] shadow-xs' : 'bg-blue-50 text-[#1b3b5f] border-blue-100/50'">
              <FileText class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-[#1b3b5f] rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate" :class="!startDate && !endDate && !statusFilter ? 'text-[#1b3b5f]' : 'text-gray-500'">Total Quotes</p>
            <h3 class="text-xl sm:text-2xl font-bold mb-0.5 tabular-nums truncate" :class="!startDate && !endDate && !statusFilter ? 'text-[#1b3b5f]' : 'text-gray-900'">
              <OdometerNumber :value="quotations.length" :loading="isLoading" />
            </h3>
            <p class="text-[11px] sm:text-xs font-medium truncate" :class="!startDate && !endDate && !statusFilter ? 'text-blue-900 font-semibold' : 'text-gray-500'">Recorded in system</p>
          </div>
        </div>
      </div>

      <!-- 2. This Month -->
      <div 
        @click="handleToggleThisMonth"
        class="rounded-xl border p-3.5 sm:p-5 shadow-sm cursor-pointer hover:shadow-md transition-all duration-200 active:scale-[0.98]"
        :class="isThisMonthActive 
          ? '!bg-amber-100/90 !border-amber-500 ring-2 ring-amber-500/30 shadow-md' 
          : 'bg-white border-[#e5e2dc] hover:border-amber-300 hover:bg-amber-50/20'"
        title="Click to toggle This Month filter"
      >
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border transition-colors" :class="isThisMonthActive ? 'bg-amber-500 text-white border-amber-600 shadow-xs' : 'bg-amber-50 text-amber-600 border-amber-100/50'">
              <Calendar class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-amber-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate" :class="isThisMonthActive ? 'text-amber-900' : 'text-gray-500'">This Month</p>
            <h3 class="text-xl sm:text-2xl font-bold mb-0.5 tabular-nums truncate" :class="isThisMonthActive ? 'text-amber-950' : 'text-gray-900'">
              <OdometerNumber :value="quotesThisMonth" :loading="isLoading" />
            </h3>
            <p class="text-[11px] sm:text-xs font-medium truncate" :class="isThisMonthActive ? 'text-amber-800 font-semibold' : 'text-amber-600'">Issued in {{ currentMonthName }}</p>
          </div>
        </div>
      </div>

      <!-- 3. Catalog Feed -->
      <div class="bg-white rounded-xl border border-[#e5e2dc] p-3.5 sm:p-5 shadow-sm">
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div
              class="p-2 sm:p-2.5 rounded-lg border"
              :class="sheetDiagnostics?.canConnect
                ? 'bg-teal-50 text-teal-600 border-teal-100/50'
                : (sheetDiagnostics?.configured === false ? 'bg-amber-50 text-amber-600 border-amber-100/50' : 'bg-gray-100 text-gray-600 border-gray-200')"
            >
              <CheckCircle2 v-if="sheetDiagnostics?.canConnect" class="w-4 h-4 sm:w-5 sm:h-5" />
              <AlertCircle v-else class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-teal-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1">
              <p class="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-0.5 truncate">Catalog Feed</p>
              <button
                type="button"
                @click="checkSheetStatus(true)"
                :disabled="isCheckingSheet"
                title="Re-sync from Google Sheet"
                class="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer disabled:opacity-40"
              >
                <RefreshCw class="w-3 h-3" :class="isCheckingSheet ? 'animate-spin' : ''" />
              </button>
            </div>
            <h3 class="text-sm sm:text-base font-bold text-gray-900 mb-0.5 flex items-center gap-1.5 truncate">
              <span
                class="w-2 h-2 rounded-full shrink-0"
                :class="sheetDiagnostics?.canConnect
                  ? 'bg-emerald-500 animate-pulse'
                  : (sheetDiagnostics?.configured === false ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse')"
              ></span>
              <span class="truncate">{{ sheetDiagnostics?.canConnect ? 'Google Sheet Live' : (sheetDiagnostics?.configured === false ? 'Offline Fallback' : 'Google Sheet Ready') }}</span>
            </h3>
            <p class="text-[11px] sm:text-xs text-teal-600 font-medium truncate">
              {{ sheetDiagnostics?.rowCount ? `${((sheetDiagnostics.rowCount || 1) - 1).toLocaleString()} live products` : 'Synced with stock' }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Search & Filter Controls Toolbar (Matching BillingTable.vue:104-145) -->
    <div class="bg-white rounded-xl border border-gray-200 shadow-xs overflow-visible relative z-30">
      <div class="p-4 flex flex-col sm:flex-row justify-between sm:items-center gap-3.5 bg-gray-50/50">
        <!-- 1. Scope Toggle: At top above search on mobile, utilizing full row (flex-1 buttons); on desktop pushed right next to Refresh -->
        <div
          v-if="canViewAllCompanyOrders"
          class="inline-flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200/80 shadow-2xs w-full sm:w-auto justify-center sm:justify-start shrink-0 order-first sm:order-2 sm:ml-auto"
        >
          <button
            type="button"
            @click="quoteScope = 'all'"
            class="flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            :class="quoteScope === 'all' ? 'bg-white text-[#1b3b5f] shadow-2xs font-bold' : 'text-gray-500 hover:text-gray-900'"
          >
            <Building2 class="w-3.5 h-3.5" />
            <span>All Company</span>
          </button>
          <button
            type="button"
            @click="quoteScope = 'mine'"
            class="flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            :class="quoteScope === 'mine' ? 'bg-white text-[#1b3b5f] shadow-2xs font-bold' : 'text-gray-500 hover:text-gray-900'"
          >
            <UserIcon class="w-3.5 h-3.5" />
            <span>My Quotes</span>
          </button>
        </div>

        <!-- 2. Search Input: Below toggle on mobile, leftmost on desktop -->
        <div class="relative w-full sm:w-80 order-2 sm:order-1">
          <Search class="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Search quote #, customer, place..."
            class="w-full pl-9 pr-8 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f] transition-all"
          />
          <button
            v-if="searchQuery"
            @click="searchQuery = ''"
            class="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 cursor-pointer"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <!-- 3. Actions (Filter controls + Refresh button) -->
        <div class="flex items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto justify-between sm:justify-end flex-nowrap order-3">
          <TableFilterButtons
            v-model:startDate="startDate"
            v-model:endDate="endDate"
            v-model:salesPersonId="salesPersonId"
            v-model:status="statusFilter"
            context="quotations"
            :showOverallStatus="false"
            :showApprovalStatus="false"
            :showPackingStatus="false"
            :showBillingStatus="false"
            :showDeliveryStatus="false"
            :showPlacedBy="true"
          />
          <button
            type="button"
            @click="fetchQuotations"
            :disabled="isLoading"
            class="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 shadow-sm transition-colors cursor-pointer disabled:opacity-50 w-full sm:w-auto justify-center"
            title="Refresh Quotations"
          >
            <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': isLoading }" />
            <span>Refresh</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Quotations Table Card (Matching BillingTable.vue) -->
    <div class="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden flex flex-col relative z-10">
      <LoadingTopBar :loading="isLoading" />

      <!-- Toolbar Header -->
      <div class="px-5 py-3 border-b border-gray-200 bg-gray-50/50 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
        <div>
          Showing <span class="font-bold text-gray-900">{{ filteredQuotations.length }}</span> of
          <span class="font-bold text-gray-900">{{ quotations.length }}</span> quotations
          <span v-if="searchQuery" class="text-sky-600 ml-1 font-semibold">(filtered)</span>
        </div>
        <div class="flex items-center gap-2">
          <span>Rows:</span>
          <RowsPerPageSelect 
            :modelValue="pageSize" 
            @update:modelValue="onPageSizeChange"
            :options="[15, 25, 50, 100, -1]"
          />
        </div>
      </div>

      <!-- Skeletons when initial loading -->
      <div v-if="isLoading && filteredQuotations.length === 0">
        <div class="hidden md:block overflow-x-auto no-scrollbar">
          <table class="w-full text-left border-collapse min-w-full text-sm text-gray-600">
            <thead>
              <tr class="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <th class="px-5 py-3.5 whitespace-nowrap">Quote No.</th>
                <th class="px-5 py-3.5">Customer & Destination</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-center">Items</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-center">Conversion Status</th>
                <th class="px-5 py-3.5 whitespace-nowrap">Requested / Created By</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-right pr-5">Actions</th>
              </tr>
            </thead>
            <TableSkeletonRows :cols="6" :rows="5" />
          </table>
        </div>
        <TableSkeletonRows :cols="6" :rows="5" :isMobileOnly="true" :renderMobile="true" />
      </div>

      <!-- Empty State matching BillingTable.vue:195-201 -->
      <div v-else-if="filteredQuotations.length === 0" class="py-14 text-center text-gray-400">
        <Calculator class="w-8 h-8 mx-auto text-gray-300 mb-2" />
        <p class="text-sm font-semibold text-gray-700">
          {{ searchQuery ? 'No quotations match your search' : 'No quotations created yet' }}
        </p>
        <p class="text-xs text-gray-400 mt-0.5 max-w-sm mx-auto">
          {{ searchQuery ? 'Try searching by a different customer name, place, or quote number.' : 'Click below to create your first official quotation slip with live Google Sheet hardware pricing.' }}
        </p>
        <button
          type="button"
          @click="openNewQuoteModal"
          class="mt-3 px-3 py-1.5 text-xs font-semibold text-[#1b3b5f] bg-sky-50 hover:bg-sky-100 rounded-lg transition cursor-pointer"
        >
          Create First Quotation
        </button>
      </div>

      <!-- Content Views -->
      <div v-else>
        <!-- Desktop Table matching BillingTable.vue:152-328 -->
        <div class="hidden md:block overflow-x-auto no-scrollbar">
          <table class="w-full text-left border-collapse min-w-full text-sm text-gray-600">
            <thead>
              <tr class="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <th class="px-5 py-3.5 whitespace-nowrap">Quote No.</th>
                <th class="px-5 py-3.5">Customer & Destination</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-center">Items</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-center">Conversion Status</th>
                <th class="px-5 py-3.5 whitespace-nowrap">Requested / Created By</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-right pr-5">Actions</th>
              </tr>
            </thead>
            <tbody ref="tbodyRef" class="divide-y divide-gray-100 bg-white">
              <tr
                v-for="quote in paginatedQuotations"
                :key="quote.id"
                @click="viewQuoteDetails(quote)"
                class="cursor-pointer hover:bg-gray-50/80 transition-colors duration-150 group"
              >
                <!-- 1. Quote No (Regular font matching BillingTable.vue Order No) -->
                <td class="px-5 py-3.5 whitespace-nowrap">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-bold text-gray-900 group-hover:text-[#1b3b5f] transition-colors">
                      {{ quote.quoteNumber }}
                    </span>
                  </div>
                  <p class="text-[11px] text-gray-400 mt-0.5 tabular-nums">
                    Valid for {{ quote.validityDays || 7 }} days
                  </p>
                </td>

                <!-- 2. Customer & Destination -->
                <td class="px-5 py-3.5 min-w-0">
                  <div class="text-xs font-semibold text-gray-900 truncate flex items-center gap-1.5" :title="quote.customerName">
                    <span class="truncate">{{ quote.customerName }}</span>
                    <span
                      v-if="quote.customerPlace"
                      class="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200"
                    >
                      <MapPin class="w-2.5 h-2.5 text-[#1b3b5f]" />
                      <span>{{ quote.customerPlace }}</span>
                    </span>
                  </div>
                  <p v-if="quote.customerPhone" class="text-[11px] text-gray-500 truncate mt-0.5 tabular-nums">
                    +91 {{ quote.customerPhone }}
                  </p>
                </td>

                <!-- 3. Items Count -->
                <td class="px-5 py-3.5 whitespace-nowrap text-center">
                  <div class="text-xs font-bold text-gray-800">
                    {{ Array.isArray(quote.items) ? quote.items.length : (quote.totalItems || 0) }} items
                  </div>
                </td>

                <!-- 4. Conversion Status Column -->
                <td class="px-5 py-3.5 whitespace-nowrap text-center">
                  <span
                    v-if="quote.status === 'CONVERTED'"
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                    :title="quote.convertedOrderNumber ? `Converted to Order ${quote.convertedOrderNumber}` : 'Converted to Sales Order'"
                  >
                    <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Converted</span>
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200"
                  >
                    <Clock class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Pending</span>
                  </span>
                </td>

                <!-- 5. Requested / Created By (Line 1: Name, Line 2: Role / Submitter, Line 3: Date) -->
                <td class="px-5 py-3.5 whitespace-nowrap">
                  <!-- Line 1: Requested / Contact Person -->
                  <div class="text-xs font-semibold text-gray-900 truncate" :title="quote.requestedByName || quote.createdByName">
                    {{ quote.requestedByName || quote.createdByName || 'Sales Staff' }}
                  </div>
                  <!-- Line 2: Submitter / Role -->
                  <div class="text-[11px] text-gray-400">
                    <span v-if="quote.requestedByName && quote.createdByName && quote.requestedByName.toLowerCase() !== quote.createdByName.toLowerCase()">
                      By {{ quote.createdByName }}
                    </span>
                    <span v-else class="uppercase font-medium tracking-wider text-[10px]">
                      {{ quote.requestedByRole || quote.createdByRole || 'STAFF' }}
                    </span>
                  </div>
                  <!-- Line 3: Date -->
                  <div class="text-[11px] text-gray-500 font-medium tabular-nums mt-0.5">
                    {{ formatDisplayDate(new Date(quote.createdAt)) }}
                  </div>
                </td>

                <!-- 7. Actions (Convert, View Slip, Delete) -->
                <td class="px-5 py-2.5 text-right whitespace-nowrap pr-5" @click.stop>
                  <div class="flex items-center justify-end gap-2">
                    <div class="flex flex-col items-stretch gap-1 min-w-[95px]">
                      <!-- Convert Button (Shown if Pending and created by current user or admin, placed ABOVE View Slip) -->
                      <button
                        v-if="canConvertQuote(quote)"
                        type="button"
                        @click="openConvertModal(quote)"
                        class="w-full px-2.5 py-1 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-98 shadow-2xs transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Convert this quotation to a confirmed Sales Order"
                      >
                        <ShoppingBag class="w-3 h-3" />
                        <span>Convert</span>
                      </button>

                      <button
                        type="button"
                        @click="viewQuoteDetails(quote)"
                        class="w-full px-2.5 py-1 rounded-lg text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 shadow-2xs transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        title="View & Share Quotation Slip"
                      >
                        <span>View Slip</span>
                        <ChevronRight class="w-3.5 h-3.5 text-gray-400" />
                      </button>
                    </div>

                    <button
                      v-if="canDeleteQuoteItem(quote)"
                      type="button"
                      @click="deleteQuote(quote)"
                      class="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer self-center"
                      title="Delete Quotation"
                    >
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Mobile View (Redesigned: Line 1 Quote No, Line 2 Full Company Name, Line 3 Details, Separate Line for Convert) -->
        <div ref="mobileListRef" class="block md:hidden divide-y divide-gray-100 bg-white">
          <div
            v-for="quote in paginatedQuotations"
            :key="'mob-' + quote.id"
            @click="viewQuoteDetails(quote)"
            class="px-4 py-3.5 cursor-pointer transition-colors flex flex-col gap-2 hover:bg-gray-50 active:bg-gray-100"
          >
            <!-- LINE 1: Quotation Number (Left) + Status Badge & Date (Right) -->
            <div class="flex items-center justify-between gap-2 min-w-0">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-sm font-bold text-gray-950 font-mono tracking-tight shrink-0">
                  {{ quote.quoteNumber }}
                </span>
                <!-- Status Badge -->
                <span
                  v-if="quote.status === 'CONVERTED'"
                  class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0"
                >
                  <CheckCircle2 class="w-2.5 h-2.5 text-emerald-600" />
                  <span>Converted</span>
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 shrink-0"
                >
                  <Clock class="w-2.5 h-2.5 text-amber-600" />
                  <span>Pending</span>
                </span>
              </div>

              <!-- Date -->
              <span class="text-[11px] text-gray-400 font-medium tabular-nums shrink-0">
                {{ formatDisplayDate(new Date(quote.createdAt)) }}
              </span>
            </div>

            <!-- LINE 2: Full Company / Customer Name & Location/Contact -->
            <div class="min-w-0 space-y-1">
              <div class="text-sm font-semibold text-gray-900 leading-snug break-words">
                {{ quote.customerName }}
              </div>
              <div v-if="quote.customerPlace || quote.customerPhone" class="flex items-center gap-2 flex-wrap text-[11px] text-gray-500">
                <span
                  v-if="quote.customerPlace"
                  class="inline-flex items-center gap-1 font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200"
                >
                  <MapPin class="w-2.5 h-2.5 text-[#1b3b5f]" />
                  <span>{{ quote.customerPlace }}</span>
                </span>
                <span v-if="quote.customerPhone" class="flex items-center gap-1 text-gray-500 tabular-nums">
                  <Phone class="w-2.5 h-2.5 text-gray-400" />
                  <span>+91 {{ quote.customerPhone }}</span>
                </span>
              </div>
            </div>

            <!-- LINE 3: Items, Creator & View Slip Action -->
            <div class="flex items-center justify-between gap-2 text-xs text-gray-500 pt-0.5">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100 shrink-0">
                  {{ Array.isArray(quote.items) ? quote.items.length : (quote.totalItems || 0) }} items
                </span>
                <span class="text-gray-300 text-[10px]">&bull;</span>
                <span class="text-[11px] text-gray-500 truncate">
                  <template v-if="quote.requestedByName && quote.createdByName && quote.requestedByName.toLowerCase() !== quote.createdByName.toLowerCase()">
                    For {{ quote.requestedByName }} <span class="text-gray-400 font-normal">(by {{ quote.createdByName }})</span>
                  </template>
                  <template v-else>
                    By {{ quote.requestedByName || quote.createdByName || 'Staff' }}
                  </template>
                </span>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <span class="text-xs font-semibold text-[#1b3b5f] flex items-center gap-0.5 hover:underline">
                  <span>View Slip</span>
                  <ChevronRight class="w-3 h-3 text-gray-400" />
                </span>
                <button
                  v-if="canDeleteQuoteItem(quote)"
                  type="button"
                  @click.stop="deleteQuote(quote)"
                  class="p-1 rounded text-gray-300 hover:text-rose-600 active:bg-rose-50 transition cursor-pointer"
                  title="Delete Quotation"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <!-- SEPARATE LINE: Convert Button (or Converted Order Reference) -->
            <div v-if="canConvertQuote(quote)" class="pt-2 border-t border-gray-100">
              <button
                type="button"
                @click.stop="openConvertModal(quote)"
                class="w-full py-2 px-3 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                title="Convert this quotation to a confirmed Sales Order"
              >
                <ShoppingBag class="w-3.5 h-3.5" />
                <span>Convert to Sales Order</span>
              </button>
            </div>
            <div
              v-else-if="quote.status === 'CONVERTED' && quote.convertedOrderNumber"
              class="pt-2 border-t border-gray-100"
            >
              <div class="flex items-center justify-between text-[11px] text-emerald-800 bg-emerald-50/80 px-2.5 py-1.5 rounded-lg border border-emerald-200/80">
                <span class="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Converted to Order <strong>{{ quote.convertedOrderNumber }}</strong></span>
                </span>
                <NuxtLink
                  :to="`/dashboard/orders?search=${quote.convertedOrderNumber}`"
                  @click.stop
                  class="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline flex items-center gap-0.5"
                >
                  <span>View</span>
                  <ChevronRight class="w-3 h-3" />
                </NuxtLink>
              </div>
            </div>
          </div>
        </div>

        <!-- Pagination Footer -->
        <div v-if="filteredQuotations.length > 0 && pageSize !== -1" class="p-3 sm:p-4 border-t border-gray-200 bg-white rounded-b-xl flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-4">
          <p class="text-[11px] sm:text-xs text-gray-500 whitespace-nowrap text-center sm:text-left">
            Showing <span class="font-medium text-gray-900">{{ startIndex }}</span> to <span class="font-medium text-gray-900">{{ endIndex }}</span> of <span class="font-medium text-gray-900">{{ filteredQuotations.length }}</span> quotations
          </p>

          <div class="flex items-center justify-center gap-1.5 sm:gap-2">
            <button 
              @click="currentPage = Math.max(1, currentPage - 1)"
              :disabled="currentPage === 1"
              class="p-1.5 sm:px-3 sm:py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
              title="Previous Page"
            >
              <ChevronLeft class="w-4 h-4" />
              <span class="hidden sm:inline">Previous</span>
            </button>

            <span class="text-xs font-medium text-gray-700 px-1">
              {{ currentPage }} / {{ totalPages }}
            </span>

            <button 
              @click="currentPage = Math.min(totalPages, currentPage + 1)"
              :disabled="currentPage === totalPages"
              class="p-1.5 sm:px-3 sm:py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
              title="Next Page"
            >
              <span class="hidden sm:inline">Next</span>
              <ChevronRight class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Responsive Quotation Modal & Conversion Modal (Wrapped in ClientOnly & loaded async to prevent SSR cold-start timeouts on Vercel) -->
    <ClientOnly>
      <QuotationModal
        v-model="isModalOpen"
        :initial-quote="selectedQuote"
        @created="onQuoteCreated"
        @convert="openConvertModal"
      />

      <!-- Convert Quotation to Sales Order Modal -->
      <ConvertQuotationModal
        v-model="isConvertModalOpen"
        :quotation="selectedQuoteForConversion"
        @converted="onQuotationConverted"
      />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch, defineAsyncComponent } from 'vue'
import {
  Calculator,
  Plus,
  Search,
  X,
  FileText,
  Calendar,
  CheckCircle2,
  RefreshCw,
  Share2,
  Trash2,
  Loader2,
  Phone,
  MapPin,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Building2,
  User as UserIcon,
  Clock,
  ShoppingBag
} from 'lucide-vue-next'
import { useSnackbar } from '~/composables/useSnackbar'
import { useAuth } from '~/composables/useAuth'
import { useGsapAnimation } from '~/composables/useGsapAnimation'
import { useRealtimeSync } from '~/composables/useRealtimeSync'
import OdometerNumber from '~/components/ui/OdometerNumber.vue'
import LoadingTopBar from '~/components/ui/LoadingTopBar.vue'
import TableSkeletonRows from '~/components/ui/TableSkeletonRows.vue'
import { getEffectiveActionPermissions } from '~/utils/permissions'
const QuotationModal = defineAsyncComponent(() => import('~/components/quotations/QuotationModal.vue'))
const ConvertQuotationModal = defineAsyncComponent(() => import('~/components/quotations/ConvertQuotationModal.vue'))
import TableFilterButtons from '~/components/dashboard/TableFilterButtons.vue'
import RowsPerPageSelect from '~/components/ui/RowsPerPageSelect.vue'
import { rankAndFilter } from '~/utils/search'

definePageMeta({
  layout: 'dashboard'
})

const { showSaved, showEditing } = useSnackbar()
const { user } = useAuth()
const route = useRoute()
const router = useRouter()
const { animateStagger, initContext } = useGsapAnimation()

const statsContainerRef = ref<HTMLElement | null>(null)
const tbodyRef = ref<HTMLElement | null>(null)
const mobileListRef = ref<HTMLElement | null>(null)

const isAdmin = computed(() => user.value?.role === 'ADMIN')
const canDeleteQuotations = computed(() => {
  if (!user.value) return false
  if (user.value.role === 'ADMIN') return true
  const perms = getEffectiveActionPermissions(user.value)
  return Boolean(perms.canDeleteQuotations)
})
const isQuoteConverted = (quote: any) => {
  return quote?.status === 'CONVERTED' || Boolean(quote?.convertedOrderId)
}
const canDeleteQuoteItem = (quote: any) => {
  if (!canDeleteQuotations.value) return false
  if (isQuoteConverted(quote)) {
    return isAdmin.value
  }
  return true
}
const canViewAllCompanyOrders = computed(() => {
  if (!user.value) return false
  if (user.value.role === 'ADMIN') return true
  const perms = getEffectiveActionPermissions(user.value)
  return perms.canViewAllCompanyOrders ?? true
})

const quoteScope = ref<'all' | 'mine'>(canViewAllCompanyOrders.value ? 'all' : 'mine')

// Filters & State
const startDate = ref('')
const endDate = ref('')
const salesPersonId = ref('')
const statusFilter = ref('')
const quotations = ref<any[]>([])
const isLoading = ref(false)
const searchQuery = ref('')
const sheetDiagnostics = ref<any>(null)
const isCheckingSheet = ref(false)

// Load Quotations from DB
async function fetchQuotations() {
  isLoading.value = true
  try {
    const params: any = { scope: quoteScope.value }
    if (salesPersonId.value) params.salesPersonId = salesPersonId.value
    if (startDate.value) params.startDate = startDate.value
    if (endDate.value) params.endDate = endDate.value
    if (statusFilter.value) params.status = statusFilter.value
    const res = await $fetch<any>('/api/quotations', { params })
    if (res?.quotations) {
      quotations.value = res.quotations
    }
  } catch (err: any) {
    console.error('Failed to load quotations:', err)
  } finally {
    isLoading.value = false
  }
}

watch(canViewAllCompanyOrders, (val) => {
  if (!val) {
    quoteScope.value = 'mine'
  }
})

watch(quoteScope, () => {
  fetchQuotations()
})

watch([salesPersonId, startDate, endDate, statusFilter], () => {
  fetchQuotations()
})

const checkSheetStatus = async (forceSync = false) => {
  isCheckingSheet.value = true
  try {
    if (forceSync) {
      const syncRes = await $fetch<any>('/api/quotations/sheet-products?force=true')
      if (syncRes?.lastSyncedAt && sheetDiagnostics.value) {
        sheetDiagnostics.value.lastSyncedAt = syncRes.lastSyncedAt
      }
    }
    const diag = await $fetch<any>('/api/quotations/sheet-diagnostics')
    sheetDiagnostics.value = diag
    if (forceSync && diag?.canConnect) {
      showSaved(`Google Sheet synced! ${((diag.rowCount || 1) - 1).toLocaleString()} products ready`)
    }
  } catch (e: any) {
    console.warn('Could not check Google Sheet diagnostics:', e)
  } finally {
    isCheckingSheet.value = false
  }
}

const formatLastSynced = (iso?: string | null) => {
  if (!iso) return 'Not synced yet'
  const date = new Date(iso)
  if (isNaN(date.getTime())) return 'Recently'

  const diffMs = Date.now() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`

  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) {
    return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
  }

  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })
}

// Modal State
const isModalOpen = ref(false)
const selectedQuote = ref<any | null>(null)

watch(isModalOpen, (isOpen) => {
  if (!isOpen) {
    selectedQuote.value = null
    if (route.query.create) {
      const q = { ...route.query }
      delete q.create
      router.replace({ path: route.path, query: q })
    }
  }
})

// Convert Modal State
const isConvertModalOpen = ref(false)
const selectedQuoteForConversion = ref<any | null>(null)

const canConvertQuote = (quote: any) => {
  if (!user.value || !quote) return false
  if (quote.status === 'CONVERTED') return false
  if (user.value.role === 'ADMIN') return true
  if (quote.createdById && quote.createdById === user.value.id) return true
  if (quote.createdByName && user.value.name && quote.createdByName.toLowerCase() === user.value.name.toLowerCase()) return true
  if (quote.requestedById && quote.requestedById === user.value.id) return true
  if (quote.requestedByName && user.value.name && quote.requestedByName.toLowerCase() === user.value.name.toLowerCase()) return true
  return false
}

const loadingQuoteId = ref<string | null>(null)

const fetchFullQuote = async (quote: any) => {
  if (!quote?.id) return quote
  if (Array.isArray(quote.items) && quote.signature !== undefined) {
    return quote
  }
  if (loadingQuoteId.value === quote.id) return null
  loadingQuoteId.value = quote.id
  try {
    const full = await $fetch<any>(`/api/quotations/${quote.id}`)
    Object.assign(quote, full)
    return full
  } catch (err: any) {
    console.error('Failed to load quotation details:', err)
    alert(err?.data?.statusMessage || err?.message || 'Failed to load quotation details')
    return null
  } finally {
    if (loadingQuoteId.value === quote.id) {
      loadingQuoteId.value = null
    }
  }
}

const openConvertModal = async (quote: any) => {
  const full = await fetchFullQuote(quote)
  if (!full) return
  selectedQuoteForConversion.value = full
  isConvertModalOpen.value = true
}

const onQuotationConverted = (order: any) => {
  if (selectedQuoteForConversion.value) {
    const q = quotations.value.find(item => item.id === selectedQuoteForConversion.value.id)
    if (q) {
      q.status = 'CONVERTED'
      q.convertedOrderId = order.id
      q.convertedOrderNumber = order.orderNumber
      q.convertedAt = new Date().toISOString()
    }
  }
  notifyChange({ type: 'QUOTATION_CHANGE', action: 'QUOTATION_CONVERTED', quotationId: selectedQuoteForConversion.value?.id })
  fetchQuotations()
}

// Filtered Quotations with relevance ranking
const filteredQuotations = computed(() => {
  if (!quotations.value) return []
  let list = quotations.value as any[]

  if (salesPersonId.value) {
    list = list.filter(q => q.requestedById === salesPersonId.value || q.createdById === salesPersonId.value)
  }
  if (startDate.value) {
    const s = new Date(`${startDate.value}T00:00:00`).getTime()
    list = list.filter(q => new Date(q.createdAt).getTime() >= s)
  }
  if (endDate.value) {
    const e = new Date(`${endDate.value}T23:59:59.999`).getTime()
    list = list.filter(q => new Date(q.createdAt).getTime() <= e)
  }

  return rankAndFilter(list, searchQuery.value, {
    primary: q => [q.quoteNumber, q.customerName],
    secondary: q => [q.customerPlace, q.createdByName, q.requestedByName]
  })
})

// Pagination State
const pageSize = ref(25)
const currentPage = ref(1)

const totalPages = computed(() => {
  if (pageSize.value === -1) return 1
  return Math.ceil(filteredQuotations.value.length / pageSize.value) || 1
})

const startIndex = computed(() => {
  if (filteredQuotations.value.length === 0) return 0
  return (currentPage.value - 1) * pageSize.value + 1
})

const endIndex = computed(() => {
  if (pageSize.value === -1) return filteredQuotations.value.length
  return Math.min(currentPage.value * pageSize.value, filteredQuotations.value.length)
})

const paginatedQuotations = computed(() => {
  if (pageSize.value === -1) return filteredQuotations.value
  const start = (currentPage.value - 1) * pageSize.value
  return filteredQuotations.value.slice(start, start + pageSize.value)
})

const triggerRowAnimation = () => {
  if (import.meta.server) return
  nextTick(() => {
    if (!isLoading.value) {
      if (tbodyRef.value) {
        const rows = tbodyRef.value.querySelectorAll('tr')
        const targetRows = Array.from(rows).slice(0, 15)
        animateStagger(targetRows, { duration: 0.22, stagger: 0.02, y: 6 })
      }
      if (mobileListRef.value) {
        const cards = Array.from(mobileListRef.value.children).slice(0, 15)
        animateStagger(cards, { duration: 0.22, stagger: 0.02, y: 6 })
      }
    }
  })
}

if (import.meta.client) {
  watch([() => paginatedQuotations.value, isLoading], () => {
    triggerRowAnimation()
  })
}

const onPageSizeChange = (newSize: number) => {
  pageSize.value = newSize
  currentPage.value = 1
}

watch([searchQuery, quoteScope, salesPersonId, startDate, endDate], () => {
  currentPage.value = 1
})

// Stats
const now = new Date()
const quotesThisMonth = computed(() => {
  const currentMonth = now.getMonth()
  const currentYear = now.getFullYear()
  return quotations.value.filter(q => {
    const d = new Date(q.createdAt)
    return d.getMonth() === currentMonth && d.getFullYear() === currentYear
  }).length
})

const isThisMonthActive = computed(() => {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const firstDay = `${y}-${m}-01`
  const lastDay = new Date(y, now.getMonth() + 1, 0).toISOString().split('T')[0]
  return startDate.value === firstDay && endDate.value === lastDay
})

const handleToggleThisMonth = () => {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const firstDay = `${y}-${m}-01`
  const lastDay = new Date(y, now.getMonth() + 1, 0).toISOString().split('T')[0]

  statusFilter.value = ''
  if (startDate.value === firstDay && endDate.value === lastDay) {
    startDate.value = ''
    endDate.value = ''
  } else {
    startDate.value = firstDay
    endDate.value = lastDay
  }
}

const handleClearDateFilter = () => {
  startDate.value = ''
  endDate.value = ''
  statusFilter.value = ''
}

const currentMonthName = computed(() => {
  return now.toLocaleString('default', { month: 'short' })
})

const formatDisplayDate = (d: Date) => {
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

// Modal open handlers
const openNewQuoteModal = () => {
  selectedQuote.value = null
  isModalOpen.value = true
}

const viewQuoteDetails = async (quote: any) => {
  const full = await fetchFullQuote(quote)
  if (!full) return
  selectedQuote.value = full
  isModalOpen.value = true
}

const onQuoteCreated = (newQuote: any) => {
  if (!newQuote) return
  const idx = quotations.value.findIndex(q => q.id === newQuote.id || q.quoteNumber === newQuote.quoteNumber)
  if (idx !== -1) {
    quotations.value[idx] = { ...quotations.value[idx], ...newQuote }
  } else {
    quotations.value.unshift(newQuote)
  }
}

// Realtime synchronization across all devices
const { onOrderSync, notifyChange } = useRealtimeSync()
onOrderSync((event) => {
  if (event?.type === 'HEARTBEAT_SYNC') return
  // Don't disturb active modal if user is drafting or editing
  if (isModalOpen.value || isConvertModalOpen.value) return

  if (
    event?.type === 'QUOTATION_CHANGE' || 
    event?.type === 'DB_QUOTATION_CHANGE' || 
    event?.type === 'WAKEUP_SYNC' || 
    event?.action?.includes('QUOTATION')
  ) {
    if (event?.quotation) {
      onQuoteCreated(event.quotation)
    } else {
      fetchQuotations()
    }
  }
})

// Delete handler
const deleteQuote = async (quote: any) => {
  if (isQuoteConverted(quote) && !isAdmin.value) {
    alert('Converted quotations can only be deleted by an Administrator.')
    return
  }

  if (!confirm(`Delete quotation ${quote.quoteNumber} for ${quote.customerName}?`)) {
    return
  }

  try {
    await $fetch(`/api/quotations/${quote.id}`, { method: 'DELETE' })
    quotations.value = quotations.value.filter(q => q.id !== quote.id)
    showSaved(`Quotation ${quote.quoteNumber} deleted`)
    notifyChange({ type: 'QUOTATION_CHANGE', action: 'QUOTATION_DELETED', quotationId: quote.id })
  } catch (err: any) {
    showEditing(err.message || 'Could not delete quotation')
  }
}

const handleOpenCreateQuotation = () => {
  openNewQuoteModal()
}

const handleCloseAllModals = () => {
  isModalOpen.value = false
  isConvertModalOpen.value = false
}

onMounted(() => {
  initContext(statsContainerRef.value || undefined)
  if (statsContainerRef.value) {
    animateStagger(statsContainerRef.value.children, { duration: 0.35, stagger: 0.06, y: 12 })
  }
  fetchQuotations()
  checkSheetStatus()
  if (route.query.create === '1' || route.query.create === 'true') {
    openNewQuoteModal()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('open-create-quotation', handleOpenCreateQuotation)
    window.addEventListener('close-all-modals', handleCloseAllModals)
  }
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('open-create-quotation', handleOpenCreateQuotation)
    window.removeEventListener('close-all-modals', handleCloseAllModals)
  }
})

watch(() => route.query.create, (val) => {
  if (val === '1' || val === 'true') {
    openNewQuoteModal()
  } else if (!val && isModalOpen.value && !selectedQuote.value) {
    isModalOpen.value = false
  }
})
</script>
