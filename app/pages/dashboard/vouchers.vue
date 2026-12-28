<template>
  <div class="space-y-5 sm:space-y-6 md:space-y-8 max-w-7xl mx-auto pb-12">
    <!-- Header with Title, Live Badge, Sync Info & Quick Actions (Matching billing.vue:195-213) -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2 flex-wrap">
          <h1 class="text-2xl font-bold text-gray-900 tracking-tight">BUSY Voucher Explorer</h1>
          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            Live Mirror
          </span>
          <span v-if="formattedLastSynced" class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200" :title="'Server sync time: ' + (lastSynced || '')">
            <Clock class="w-3.5 h-3.5 text-gray-400" />
            <span>Synced: {{ formattedLastSynced }}</span>
          </span>
        </div>
        <p class="text-xs sm:text-sm text-gray-500 mt-1">
          Review BUSY ERP {{ activeTab === 'purchases' ? 'purchase vouchers, supplier history, and tax credits' : 'sales vouchers, customer history, and GST breakdowns' }}.
        </p>
      </div>

      <!-- Action Button (Matching billing.vue Refresh Button) -->
      <div class="flex items-center gap-3">
        <button
          @click="fetchVouchers(true)"
          :disabled="isLoading"
          class="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          title="Refresh voucher records"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': isLoading }" />
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <!-- Quick Stats Cards (Matching billing.vue:216-284 exact structure & typography) -->
    <div ref="statsContainerRef" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 select-none">
      <!-- 1. Total Vouchers -->
      <div class="bg-white rounded-xl border border-[#e5e2dc] p-3.5 sm:p-5 shadow-sm">
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border" :class="activeTab === 'purchases' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-[#1b3b5f]/10 text-[#1b3b5f] border-[#1b3b5f]/20'">
              <ShoppingBag v-if="activeTab === 'purchases'" class="w-4 h-4 sm:w-5 sm:h-5" />
              <Receipt v-else class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 rounded-full mt-4 sm:mt-6" :class="activeTab === 'purchases' ? 'bg-indigo-600' : 'bg-[#1b3b5f]'"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-0.5 truncate">
              {{ activeTab === 'purchases' ? 'Total Purchase Invoices' : 'Total Sales Invoices' }}
            </p>
            <h3 class="text-xl sm:text-2xl font-bold text-gray-900 mb-0.5 truncate">
              <OdometerNumber :value="stats != null ? stats.totalCount : (pagination.total || 0)" :loading="isLoading" />
            </h3>
            <p class="text-[11px] sm:text-xs text-gray-500 font-medium truncate">
              {{ activeTab === 'purchases' ? 'Synced vendor invoices' : 'Synced sales vouchers' }}
            </p>
          </div>
        </div>
      </div>

      <!-- 2. Total Invoiced Value -->
      <div class="bg-white rounded-xl border border-[#e5e2dc] p-3.5 sm:p-5 shadow-sm">
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="bg-emerald-50 p-2 sm:p-2.5 rounded-lg text-emerald-600 border border-emerald-100/50">
              <IndianRupee class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-emerald-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold text-emerald-600 uppercase tracking-widest mb-0.5 truncate">
              {{ activeTab === 'purchases' ? 'Total Purchase Amount' : 'Total Invoiced Amount' }}
            </p>
            <h3 class="text-xl sm:text-2xl font-bold text-gray-900 mb-0.5 truncate">
              <OdometerNumber :value="stats?.totalAmount || 0" prefix="₹" :loading="isLoading" />
            </h3>
            <p class="text-[11px] sm:text-xs text-emerald-600 font-medium truncate">
              {{ activeTab === 'purchases' ? 'Gross procurement value' : 'Gross sales value' }}
            </p>
          </div>
        </div>
      </div>

      <!-- 3. Total Est Gross Profit (In Hand) for Sales, Total GST for Purchases -->
      <div class="bg-white rounded-xl border border-[#e5e2dc] p-3.5 sm:p-5 shadow-sm">
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div 
              class="p-2 sm:p-2.5 rounded-lg border"
              :class="activeTab === 'purchases' ? 'bg-sky-50 text-sky-600 border-sky-100/50' : 'bg-emerald-50 text-emerald-600 border-emerald-100/50'"
            >
              <ShieldCheck v-if="activeTab === 'purchases'" class="w-4 h-4 sm:w-5 sm:h-5" />
              <TrendingUp v-else class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div 
              class="w-6 sm:w-8 h-1 rounded-full mt-4 sm:mt-6"
              :class="activeTab === 'purchases' ? 'bg-sky-500' : 'bg-emerald-500'"
            ></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p 
              class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate"
              :class="activeTab === 'purchases' ? 'text-sky-600' : 'text-emerald-700'"
            >
              {{ activeTab === 'purchases' ? 'Total GST Paid (ITC)' : 'Total Est Gross Profit (In Hand)' }}
            </p>
            <h3 class="text-xl sm:text-2xl font-bold text-gray-900 mb-0.5 truncate">
              <OdometerNumber 
                :value="activeTab === 'purchases' ? (stats?.totalTax || 0) : (stats?.totalGrossProfit || 0)" 
                prefix="₹" 
                :loading="isLoading" 
              />
            </h3>
            <p 
              class="text-[11px] sm:text-xs font-medium truncate"
              :class="activeTab === 'purchases' ? 'text-sky-600' : 'text-emerald-600'"
            >
              <template v-if="activeTab === 'purchases'">
                Taxable: {{ formatCurrency(stats?.totalTaxable || 0) }}
              </template>
              <template v-else>
                Margin: {{ stats?.marginPercent ? Number(stats.marginPercent).toFixed(2) + '%' : '—' }} (Pre-Tax)
              </template>
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Voucher Type Tabs: Sales Invoices vs Purchase Invoices -->
    <div class="flex items-center gap-2 border-b border-gray-200 pb-2">
      <button
        type="button"
        @click="setActiveTab('sales')"
        class="flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer"
        :class="activeTab === 'sales' ? 'bg-[#1b3b5f] text-white shadow-sm' : 'bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50 border border-gray-200'"
      >
        <Receipt class="w-4 h-4" />
        <span>Sales Invoices</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold" :class="activeTab === 'sales' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'">
          {{ activeTab === 'sales' ? (stats?.totalCount || pagination.total || 0).toLocaleString() : 'Sales' }}
        </span>
      </button>

      <button
        type="button"
        @click="setActiveTab('purchases')"
        class="flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer"
        :class="activeTab === 'purchases' ? 'bg-[#1b3b5f] text-white shadow-sm' : 'bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50 border border-gray-200'"
      >
        <ShoppingBag class="w-4 h-4" />
        <span>Purchase Invoices</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold" :class="activeTab === 'purchases' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'">
          {{ activeTab === 'purchases' ? (stats?.totalCount || pagination.total || 0).toLocaleString() : 'Purchases' }}
        </span>
      </button>
    </div>

    <!-- Search & Filter Controls Toolbar (Matching BillingTable.vue:104-145) -->
    <div class="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
      <div class="p-4 flex flex-col sm:flex-row justify-between items-center gap-3.5 bg-gray-50/50">
        <!-- Search Input matching BillingTable.vue:106-122 -->
        <div class="relative w-full sm:w-80">
          <Search class="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <input
            v-model="searchInput"
            @input="onSearchInput"
            type="text"
            :placeholder="activeTab === 'purchases' ? 'Search invoice #, supplier name, item...' : 'Search order #, customer, invoice...'"
            class="w-full pl-9 pr-8 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f] transition-all"
          />
          <button
            v-if="searchInput"
            @click="clearSearch"
            class="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 cursor-pointer"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <!-- Series Indicator -->
        <div class="flex items-center gap-2 text-xs text-gray-500">
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold border" :class="activeTab === 'purchases' ? 'bg-indigo-50 text-indigo-700 border-indigo-100' : 'bg-sky-50 text-sky-700 border-sky-100'">
            <component :is="activeTab === 'purchases' ? ShoppingBag : Receipt" class="w-3.5 h-3.5" />
            {{ activeTab === 'purchases' ? 'BUSY Voucher Type: Purchase (VchType 2)' : 'BUSY Sales Series: SMG (VchType 9)' }}
          </span>
        </div>
      </div>

      <!-- Date Presets & Filter Row -->
      <div class="px-4 py-2.5 border-t border-gray-200 bg-white flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-xs font-medium text-gray-400 mr-1 flex items-center gap-1">
            <Calendar class="w-3.5 h-3.5" /> Date:
          </span>
          <button
            v-for="preset in datePresets"
            :key="preset.id"
            @click="selectDatePreset(preset.id)"
            class="px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer"
            :class="selectedDatePreset === preset.id ? 'bg-[#1b3b5f] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'"
          >
            {{ preset.label }}
          </button>

          <button
            @click="selectedDatePreset = 'custom'"
            class="px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer"
            :class="selectedDatePreset === 'custom' ? 'bg-[#1b3b5f] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'"
          >
            Custom Range
          </button>
        </div>

        <!-- Custom Date Range Inputs -->
        <div v-if="selectedDatePreset === 'custom'" class="flex items-center gap-2 flex-wrap">
          <div class="flex items-center gap-1 text-xs text-gray-500">
            <span>From:</span>
            <input
              v-model="customDateFrom"
              @change="fetchVouchers(true)"
              type="date"
              class="px-2 py-1 text-xs bg-white border border-gray-300 rounded-lg text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#1b3b5f]"
            />
          </div>
          <div class="flex items-center gap-1 text-xs text-gray-500">
            <span>To:</span>
            <input
              v-model="customDateTo"
              @change="fetchVouchers(true)"
              type="date"
              class="px-2 py-1 text-xs bg-white border border-gray-300 rounded-lg text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#1b3b5f]"
            />
          </div>
        </div>

        <!-- Reset All Filters -->
        <button
          v-if="hasActiveFilters"
          @click="resetAllFilters"
          class="text-xs text-rose-600 hover:text-rose-700 font-medium flex items-center gap-1 transition cursor-pointer"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>Reset Filters</span>
        </button>
      </div>
    </div>

    <!-- Main Vouchers Table Container (Matching BillingTable.vue) -->
    <div class="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden flex flex-col relative">
      <LoadingTopBar :loading="isLoading" />

      <!-- Toolbar Header -->
      <div class="px-5 py-3 border-b border-gray-200 bg-gray-50/50 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
        <div>
          Showing <span class="font-bold text-gray-900">{{ vouchers.length }}</span> of
          <span class="font-bold text-gray-900">{{ pagination.total.toLocaleString() }}</span> vouchers
          <span v-if="hasActiveFilters" class="text-sky-600 ml-1 font-semibold">(filtered)</span>
        </div>
        <div class="flex items-center gap-3">
          <div class="flex items-center gap-2">
            <span>Rows:</span>
            <RowsPerPageSelect
              :modelValue="pageSize"
              @update:modelValue="onPageSizeChange"
              :options="[15, 25, 50, 100]"
            />
          </div>
        </div>
      </div>

      <!-- Skeletons when initial loading -->
      <div v-if="isLoading && vouchers.length === 0">
        <div class="hidden md:block overflow-x-auto no-scrollbar">
          <table class="w-full text-left border-collapse min-w-full text-sm text-gray-600">
            <thead>
              <tr class="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <th class="px-5 py-3.5 whitespace-nowrap">Voucher No</th>
                <th class="px-5 py-3.5 whitespace-nowrap">Date</th>
                <th class="px-5 py-3.5">Customer & Series</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-center">Items</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-right">Invoice Amount</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-right pr-5">Actions</th>
              </tr>
            </thead>
            <TableSkeletonRows :cols="6" :rows="5" />
          </table>
        </div>
        <TableSkeletonRows :cols="6" :rows="5" :isMobileOnly="true" :renderMobile="true" />
      </div>

      <!-- Empty State (Matching BillingTable.vue:195-201) -->
      <div v-else-if="vouchers.length === 0" class="py-14 text-center text-gray-400">
        <component :is="activeTab === 'purchases' ? ShoppingBag : Receipt" class="w-8 h-8 mx-auto text-gray-300 mb-2" />
        <p class="text-sm font-semibold text-gray-700">No {{ activeTab === 'purchases' ? 'purchase' : 'sales' }} vouchers found</p>
        <p class="text-xs text-gray-400 mt-0.5 max-w-sm mx-auto">
          {{ activeTab === 'purchases' ? 'No BUSY purchase invoices matching your criteria were found.' : 'No BUSY sales invoices matching your criteria were found.' }}
        </p>
        <button
          v-if="hasActiveFilters"
          @click="resetAllFilters"
          class="mt-3 px-3 py-1.5 text-xs font-semibold text-[#1b3b5f] bg-sky-50 hover:bg-sky-100 rounded-lg transition cursor-pointer"
        >
          Reset All Filters
        </button>
      </div>

      <!-- Content Views (Desktop Table + Mobile Cards) -->
      <div v-else>
        <!-- DESKTOP TABLE VIEW (Matching BillingTable.vue:152-328 exact classes) -->
        <div class="hidden md:block overflow-x-auto no-scrollbar">
          <table class="w-full text-left border-collapse min-w-full text-sm text-gray-600">
            <thead>
              <tr class="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <th class="px-5 py-3.5 whitespace-nowrap">Voucher No</th>
                <th class="px-5 py-3.5 whitespace-nowrap">Date</th>
                <th class="px-5 py-3.5">{{ activeTab === 'purchases' ? 'Supplier & Series' : 'Customer & Series' }}</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-center">Items</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-right">{{ activeTab === 'purchases' ? 'Purchase Amount' : 'Invoice Amount' }}</th>
                <th class="px-5 py-3.5 whitespace-nowrap text-right pr-5">Actions</th>
              </tr>
            </thead>
            <tbody ref="tbodyRef" class="divide-y divide-gray-100 bg-white">
              <tr
                v-for="v in vouchers"
                :key="'desk-' + v.id"
                @click="openVoucherDrawer(v)"
                class="cursor-pointer hover:bg-gray-50/80 transition-colors duration-150 group"
              >
                <!-- 1. Voucher No (Matching BillingTable.vue Order ID) -->
                <td class="px-5 py-3.5 whitespace-nowrap">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-bold text-gray-900 group-hover:text-[#1b3b5f] transition-colors">
                      {{ v.voucherNo }}
                    </span>
                    <span class="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold" :class="activeTab === 'purchases' ? 'bg-indigo-100 text-indigo-800' : 'bg-sky-100 text-sky-800'">
                      {{ v.series || (activeTab === 'purchases' ? 'Main' : 'SMG') }}
                    </span>
                  </div>
                  <p class="text-[11px] text-gray-400 mt-0.5 tabular-nums">
                    BUSY {{ activeTab === 'purchases' ? 'Purchase' : (v.voucherType || 'Sales') }}
                  </p>
                </td>

                <!-- 2. Date -->
                <td class="px-5 py-3.5 whitespace-nowrap">
                  <span class="text-xs text-gray-700">
                    {{ formatDate(v.voucherDate) }}
                  </span>
                </td>

                <!-- 3. Customer / Supplier (Matching BillingTable.vue Customer & Tier) -->
                <td class="px-5 py-3.5 min-w-0">
                  <div class="text-xs font-semibold text-gray-900 truncate" :title="activeTab === 'purchases' ? v.supplierName : v.customerName">
                    {{ activeTab === 'purchases' ? v.supplierName : v.customerName }}
                  </div>
                  <p v-if="activeTab === 'purchases' ? v.supplierCode : v.customerCode" class="text-[11px] text-gray-500 truncate mt-0.5 tabular-nums">
                    {{ activeTab === 'purchases' ? v.supplierCode : v.customerCode }}
                  </p>
                </td>

                <!-- 4. Items (Matching BillingTable.vue Items) -->
                <td class="px-5 py-3.5 whitespace-nowrap text-center">
                  <div class="text-xs font-bold text-gray-800">
                    {{ v.itemCount || (v.items ? v.items.length : 0) }} {{ (v.itemCount === 1 || (v.items && v.items.length === 1)) ? 'item' : 'items' }}
                  </div>
                </td>

                <!-- 5. Amount (Matching BillingTable.vue Amount) -->
                <td class="px-5 py-3.5 whitespace-nowrap text-right">
                  <span class="text-xs font-bold text-gray-900 tabular-nums">
                    {{ formatCurrency(v.totalAmount) }}
                  </span>
                  <p v-if="v.taxAmount" class="text-[11px] text-gray-400 mt-0.5 tabular-nums">
                    Tax: {{ formatCurrency(v.taxAmount) }}
                  </p>
                </td>

                <!-- 6. Action Button (Matching BillingTable.vue View Bill button) -->
                <td class="px-5 py-3.5 text-right whitespace-nowrap pr-5">
                  <div class="flex items-center justify-end">
                    <button
                      @click.stop="openVoucherDrawer(v)"
                      class="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 shadow-2xs transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>{{ activeTab === 'purchases' ? 'View Bill' : 'View Bill' }}</span>
                      <ChevronRight class="w-3.5 h-3.5 text-gray-400" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- MOBILE VIEW (Matching BillingTable.vue:351-420 exact 2-line cards) -->
        <div ref="mobileListRef" class="block md:hidden divide-y divide-gray-100 bg-white">
          <div
            v-for="v in vouchers"
            :key="'mob-' + v.id"
            @click="openVoucherDrawer(v)"
            class="px-3.5 py-3 cursor-pointer transition-colors flex flex-col gap-1.5 hover:bg-gray-50 active:bg-gray-100"
          >
            <!-- LINE 1: Voucher No, Series, Customer & Date -->
            <div class="flex items-center justify-between gap-2 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0 flex-1">
                <span class="text-xs font-bold text-gray-900 shrink-0">
                  {{ v.voucherNo }}
                </span>
                <span class="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0" :class="activeTab === 'purchases' ? 'bg-indigo-100 text-indigo-800' : 'bg-sky-100 text-sky-800'">
                  {{ v.series || (activeTab === 'purchases' ? 'Main' : 'SMG') }}
                </span>
                <span class="text-gray-300 text-xs shrink-0">&bull;</span>
                <span class="text-xs font-semibold text-gray-700 truncate" :title="activeTab === 'purchases' ? v.supplierName : v.customerName">
                  {{ activeTab === 'purchases' ? v.supplierName : v.customerName }}
                </span>
              </div>
              <span class="text-[11px] text-gray-400 tabular-nums shrink-0">
                {{ formatDate(v.voucherDate) }}
              </span>
            </div>

            <!-- LINE 2: Amount, Items, Tax & View -->
            <div class="flex items-center justify-between gap-2 min-w-0 pt-0.5">
              <div class="flex items-baseline gap-1.5 min-w-0">
                <span class="text-xs font-bold text-gray-900 tabular-nums shrink-0">
                  {{ formatCurrency(v.totalAmount) }}
                </span>
                <span class="text-[11px] text-gray-400 font-normal shrink-0">
                  ({{ v.itemCount || (v.items ? v.items.length : 0) }} items)
                </span>
                <span v-if="v.taxAmount" class="text-gray-300 text-[10px] shrink-0">&bull;</span>
                <span v-if="v.taxAmount" class="text-[11px] text-gray-400 tabular-nums truncate">
                  Tax: {{ formatCurrency(v.taxAmount) }}
                </span>
              </div>

              <span class="text-xs font-semibold text-[#1b3b5f] flex items-center gap-0.5 shrink-0">
                <span>View</span>
                <ChevronRight class="w-3 h-3 text-gray-400" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Pagination Footer -->
      <div v-if="pagination.totalPages > 1" class="p-3 sm:p-4 border-t border-gray-200 bg-white rounded-b-xl flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-4">
        <p class="text-[11px] sm:text-xs text-gray-500 whitespace-nowrap text-center sm:text-left">
          Showing <span class="font-medium text-gray-900">{{ pagination.total === 0 ? 0 : (pagination.page - 1) * pageSize + 1 }}</span>
          to <span class="font-medium text-gray-900">{{ Math.min(pagination.page * pageSize, pagination.total) }}</span>
          of <span class="font-medium text-gray-900">{{ pagination.total.toLocaleString() }}</span> vouchers
        </p>

        <div class="flex items-center justify-center gap-1.5 sm:gap-2">
          <button
            @click="goToPage(pagination.page - 1)"
            :disabled="pagination.page <= 1 || isLoading"
            class="p-1.5 sm:px-3 sm:py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
            title="Previous Page"
          >
            <ChevronLeft class="w-4 h-4" />
            <span class="hidden sm:inline">Previous</span>
          </button>
          <span class="text-xs font-medium text-gray-700 px-1">{{ pagination.page }} / {{ pagination.totalPages }}</span>
          <button
            @click="goToPage(pagination.page + 1)"
            :disabled="pagination.page >= pagination.totalPages || isLoading"
            class="p-1.5 sm:px-3 sm:py-1.5 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center gap-1"
            title="Next Page"
          >
            <span class="hidden sm:inline">Next</span>
            <ChevronRight class="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>

    <!-- Line Items Slide-Over Drawer / Modal (Matching OrderDetailPanel.vue:1034-1644 exact width & font sizes) -->
    <Teleport to="body">
      <Transition name="drawer-slide" :duration="240" @after-enter="onVoucherDrawerAfterEnter" @after-leave="onVoucherDrawerAfterLeave">
        <div
          v-if="isDrawerOpen"
          class="fixed inset-x-0 top-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 md:inset-0 z-[500] overflow-hidden"
          @keydown.escape="closeVoucherDrawer"
        >
          <!-- Backdrop -->
          <div
            ref="drawerBackdropRef"
            @click="closeVoucherDrawer"
            class="drawer-backdrop absolute inset-0 bg-black/40"
          ></div>

          <!-- Slide-over Panel (Matching OrderDetailPanel.vue:1036 standard width: sm:max-w-[500px] md:max-w-[540px]) -->
          <div class="absolute inset-y-0 right-0 max-w-full flex w-full justify-end pointer-events-none">
            <div ref="drawerPanelRef" class="drawer-panel pointer-events-auto w-full sm:max-w-[500px] md:max-w-[540px] bg-white shadow-2xl border-l border-gray-200/80 flex flex-col h-full overflow-hidden">
            <!-- 1. Drawer Header (Matching OrderDetailPanel.vue:1043-1110) -->
            <div class="px-5 sm:px-6 py-3.5 border-b border-gray-200/80 flex items-center justify-between bg-white flex-shrink-0 z-10">
              <div class="flex items-center gap-2 flex-wrap min-w-0">
                <div class="flex items-center gap-1.5">
                  <h2 class="text-base sm:text-lg font-bold font-mono tracking-tight text-gray-950">
                    {{ selectedVoucher?.voucherNo }}
                  </h2>
                  <button
                    @click="copyVoucherNumber"
                    class="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded transition cursor-pointer"
                    :title="copiedVoucherNo ? 'Copied to clipboard!' : 'Copy Voucher Number'"
                  >
                    <Check v-if="copiedVoucherNo" class="w-3.5 h-3.5 text-emerald-600" />
                    <Copy v-else class="w-3.5 h-3.5" />
                  </button>
                </div>
                <span
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold"
                  :class="activeTab === 'purchases' ? 'bg-indigo-50 text-indigo-800 border border-indigo-200' : (selectedVoucher?.series === 'SMG' ? 'bg-sky-50 text-sky-800 border border-sky-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200')"
                >
                  {{ activeTab === 'purchases' ? 'Purchase (VchType 2)' : (selectedVoucher?.series === 'SMG' ? 'Wholesale (SMG)' : 'Retail Direct') }}
                </span>
              </div>

              <button
                @click="closeVoucherDrawer"
                data-modal-close="true"
                class="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                title="Close Panel (Esc)"
              >
                <X class="w-5 h-5" />
              </button>
            </div>

            <!-- 2. Sub-header Quick Snapshot (Matching OrderDetailPanel.vue:1114-1144) -->
            <div class="px-4 sm:px-6 py-2.5 sm:py-3 bg-gradient-to-b from-gray-50/90 to-gray-50/40 border-b border-gray-200/80 flex-shrink-0">
              <div class="flex items-center justify-between gap-3 sm:gap-4">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <Building2 class="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <h3 class="text-sm font-bold text-gray-900 truncate">
                      {{ (activeTab === 'purchases' ? selectedVoucher?.supplierName : selectedVoucher?.customerName) || (activeTab === 'purchases' ? 'Supplier' : 'Customer') }}
                    </h3>
                  </div>
                  <div class="flex items-center gap-1.5 min-w-0 text-xs text-gray-500 mt-0.5">
                    <span v-if="activeTab === 'purchases' ? selectedVoucher?.supplierCode : selectedVoucher?.customerCode" class="hidden sm:inline font-mono text-gray-700">
                      {{ activeTab === 'purchases' ? selectedVoucher?.supplierCode : selectedVoucher?.customerCode }}
                    </span>
                    <span v-if="activeTab === 'purchases' ? selectedVoucher?.supplierCode : selectedVoucher?.customerCode" class="hidden sm:inline-block w-1 h-1 rounded-full bg-gray-400 shrink-0 self-center" />
                    <span class="whitespace-nowrap shrink-0">{{ activeTab === 'purchases' ? 'Purchased on ' : 'Billed on ' }}{{ formatDate(selectedVoucher?.voucherDate) }}</span>
                  </div>
                </div>
                <div class="text-right shrink-0">
                  <div class="text-sm sm:text-lg font-black text-[#1b3b5f] tracking-tight tabular-nums">
                    {{ formatCurrency(selectedVoucher?.totalAmount || 0) }}
                  </div>
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-200/70 text-gray-700 mt-0.5">
                    {{ selectedVoucher?.items?.length || 0 }} {{ selectedVoucher?.items?.length === 1 ? 'item' : 'items' }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 3. Drawer Body (Scrollable) -->
            <div class="flex-grow overflow-y-auto overscroll-contain bg-gray-50/40 p-3.5 sm:p-5">
              <Transition name="content-fade" mode="out-in">
                <div v-if="!isDrawerSlideReady" key="vch-slide-skeleton" class="space-y-3.5">
                  <div class="bg-white rounded-2xl border border-gray-200/90 p-4 space-y-3">
                    <div class="h-4 w-36 skeleton-shimmer rounded" />
                    <div class="h-3.5 w-2/3 skeleton-shimmer rounded" />
                    <div class="h-3.5 w-1/2 skeleton-shimmer rounded" />
                  </div>
                  <div class="bg-white rounded-2xl border border-gray-200/90 p-4 space-y-3">
                    <div class="h-4 w-28 skeleton-shimmer rounded" />
                    <div v-for="i in 3" :key="i" class="h-8 skeleton-shimmer rounded" />
                  </div>
                </div>
                <div v-else key="vch-body" class="space-y-3.5">
              
              <!-- A. FINANCIAL OVERVIEW CARD (Unified for Sales / Purchases) -->
              <!-- For Sales Vouchers: Clean Profitability & Financial Health Card -->
              <div 
                v-if="activeTab === 'sales'" 
                class="bg-white rounded-2xl border border-gray-200/90 shadow-xs overflow-hidden"
              >
                <Transition name="content-fade" mode="out-in">
                  <!-- Shimmer Skeleton State while cost intelligence runs -->
                  <div v-if="isLoadingDetail && !voucherProfitability" key="vch-profit-loading" class="p-4 space-y-3">
                    <div class="flex items-center justify-between gap-3">
                      <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-xl skeleton-shimmer shrink-0" />
                        <div class="space-y-1.5">
                          <div class="h-3 w-28 skeleton-shimmer rounded" />
                          <div class="h-5 w-24 skeleton-shimmer rounded" />
                        </div>
                      </div>
                      <div class="h-6 w-16 skeleton-shimmer rounded-full" />
                    </div>
                    <div class="grid grid-cols-3 gap-2 pt-2 border-t border-gray-100">
                      <div class="h-8 skeleton-shimmer rounded" />
                      <div class="h-8 skeleton-shimmer rounded" />
                      <div class="h-8 skeleton-shimmer rounded" />
                    </div>
                  </div>

                  <div v-else key="vch-profit-loaded">
                  <!-- 1. Primary Highlight Banner (Estimated Profit) -->
                  <div 
                    class="p-4 transition-colors"
                    :class="[
                      voucherProfitability?.hasCostData
                        ? (voucherProfitability.grossProfit >= 0 ? 'bg-gradient-to-r from-emerald-50 via-emerald-50/60 to-teal-50 border-b border-emerald-100' : 'bg-gradient-to-r from-rose-50 via-rose-50/60 to-orange-50 border-b border-rose-100')
                        : 'bg-gray-50 border-b border-gray-100'
                    ]"
                  >
                    <div class="flex items-center justify-between gap-3">
                      <div class="flex items-center gap-2.5">
                        <div 
                          class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
                          :class="voucherProfitability?.grossProfit >= 0 ? 'bg-emerald-600 text-white' : (voucherProfitability?.hasCostData ? 'bg-rose-600 text-white' : 'bg-gray-200 text-gray-500')"
                        >
                          <TrendingUp class="w-5 h-5" />
                        </div>
                        <div>
                          <span class="text-[10px] uppercase font-bold tracking-wider text-emerald-800/80 block">
                            Estimated Gross Profit (In Hand)
                          </span>
                          <div 
                            v-if="voucherProfitability?.hasCostData" 
                            class="text-xl sm:text-2xl font-black font-mono tracking-tight"
                            :class="voucherProfitability.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'"
                          >
                            {{ voucherProfitability.grossProfit >= 0 ? '+' : '' }}{{ formatCurrency(voucherProfitability.grossProfit) }}
                          </div>
                          <div v-else class="text-sm font-semibold text-gray-500">
                            Awaiting Cost Data
                          </div>
                        </div>
                      </div>

                      <div v-if="voucherProfitability?.hasCostData" class="text-right shrink-0">
                        <span 
                          class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold font-mono shadow-2xs"
                          :class="voucherProfitability.marginPercent >= 0 ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'"
                        >
                          {{ voucherProfitability.marginPercent >= 0 ? '+' : '' }}{{ Number(voucherProfitability.marginPercent).toFixed(2) }}% Margin
                        </span>
                        <span class="block text-[10px] text-gray-500 mt-1 font-medium">
                          {{ voucherProfitability.resolvedCount }}/{{ voucherProfitability.totalCount }} items matched
                        </span>
                      </div>
                    </div>
                  </div>

                  <!-- 2. Simple Financial Breakdown (Pre-Tax In-Hand Comparison) -->
                  <div 
                    class="grid divide-x divide-gray-100 bg-white p-3 text-center"
                    :class="voucherProfitability?.freightTaxable > 0 ? 'grid-cols-4' : 'grid-cols-3'"
                  >
                    <div class="px-1.5 py-1">
                      <span class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block">Products Sale</span>
                      <span 
                        class="text-xs sm:text-sm font-bold font-mono text-gray-900 mt-0.5 block truncate"
                        :title="voucherProfitability?.totalSalesInclusive ? `Full invoice bill with GST: ${formatCurrency(voucherProfitability.totalSalesInclusive)}` : ''"
                      >
                        {{ formatCurrency(voucherProfitability?.hasCostData ? voucherProfitability.totalSales : selectedVoucher?.taxableAmount) }}
                      </span>
                    </div>

                    <div class="px-1.5 py-1">
                      <span class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block">Purchase Cost</span>
                      <span class="text-xs sm:text-sm font-bold font-mono text-gray-700 mt-0.5 block truncate">
                        {{ voucherProfitability?.hasCostData ? formatCurrency(voucherProfitability.totalCost) : '—' }}
                      </span>
                    </div>

                    <div v-if="voucherProfitability?.freightTaxable > 0" class="px-1.5 py-1">
                      <span class="text-[10px] font-semibold text-amber-600 uppercase tracking-wider block" title="Pass-through freight charges excluded from profit margin">Freight (Excl.)</span>
                      <span class="text-xs sm:text-sm font-bold font-mono text-amber-700 mt-0.5 block truncate">
                        {{ formatCurrency(voucherProfitability.freightTaxable) }}
                      </span>
                    </div>

                    <div class="px-1.5 py-1">
                      <span class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block">Govt GST</span>
                      <span class="text-xs sm:text-sm font-bold font-mono text-emerald-800 mt-0.5 block truncate" title="GST payable to Government (excluded from profit)">
                        {{ formatCurrency(selectedVoucher?.taxAmount) }}
                      </span>
                    </div>
                  </div>
                  </div>
                </Transition>
              </div>

              <!-- For Purchases: Normal 3 KPI Cards -->
              <div v-else class="grid grid-cols-3 gap-2">
                <div class="px-2.5 py-2 bg-white rounded-xl border border-gray-200 text-center shadow-2xs">
                  <p class="text-[9px] font-bold uppercase tracking-wider text-gray-400">Taxable</p>
                  <p class="font-mono text-xs font-bold text-gray-700 truncate mt-0.5">
                    {{ formatCurrency(selectedVoucher?.taxableAmount) }}
                  </p>
                </div>
                <div class="px-2.5 py-2 bg-white rounded-xl border border-emerald-200 text-center shadow-2xs">
                  <p class="text-[9px] font-bold uppercase tracking-wider text-emerald-700">Total Tax</p>
                  <p class="font-mono text-xs font-bold text-emerald-800 truncate mt-0.5">
                    {{ formatCurrency(selectedVoucher?.taxAmount) }}
                  </p>
                </div>
                <div class="px-2.5 py-2 bg-[#1b3b5f]/5 rounded-xl border border-[#1b3b5f]/20 text-center shadow-2xs">
                  <p class="text-[9px] font-bold uppercase tracking-wider text-[#1b3b5f]">Grand Total</p>
                  <p class="font-mono text-xs font-extrabold text-[#1b3b5f] truncate mt-0.5">
                    {{ formatCurrency(selectedVoucher?.totalAmount) }}
                  </p>
                </div>
              </div>

              <!-- B. ITEMIZED LINE ITEMS (Unified Table for both Mobile and PC) -->
              <div class="space-y-2">
                <div class="flex items-center justify-between px-0.5">
                  <span class="text-[11px] font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Package class="w-3.5 h-3.5 text-gray-400" />
                    <span>Items ({{ selectedVoucher?.items?.length || 0 }})</span>
                  </span>
                  <NuxtLink
                    v-if="selectedVoucher?.customerCode"
                    :to="`/dashboard/customers?search=${encodeURIComponent(selectedVoucher.customerCode)}`"
                    class="text-[11px] text-sky-600 hover:text-sky-800 font-semibold inline-flex items-center gap-1"
                  >
                    <span>View Customer</span>
                    <ExternalLink class="w-3 h-3" />
                  </NuxtLink>
                </div>

                <div v-if="!selectedVoucher?.items || selectedVoucher.items.length === 0" class="p-6 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl bg-white">
                  No individual item lines recorded on this invoice.
                </div>

                <!-- UNIFIED RESPONSIVE TABLE FOR BOTH MOBILE & PC -->
                <div v-else class="overflow-x-auto border border-gray-200/90 rounded-xl shadow-2xs bg-white">
                  <table class="w-full text-left text-xs">
                    <thead class="bg-gray-50 text-[10px] sm:text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                      <tr>
                        <th class="px-3 sm:px-3.5 py-2.5 font-bold min-w-[130px] sm:min-w-[160px]">Product</th>
                        <th class="px-2 sm:px-3 py-2.5 font-bold text-right whitespace-nowrap">Qty</th>
                        <th class="px-2 sm:px-3 py-2.5 font-bold text-right whitespace-nowrap">Rate</th>
                        <th class="px-2.5 sm:px-3.5 py-2.5 font-bold text-right whitespace-nowrap">Total</th>
                        <th v-if="activeTab === 'sales'" class="px-2 sm:px-3 py-2.5 font-bold text-right whitespace-nowrap">Cost</th>
                        <th v-if="activeTab === 'sales'" class="px-2.5 sm:px-3.5 py-2.5 font-bold text-right whitespace-nowrap" title="In-hand profit (Taxable Sale minus Purchase Cost, excluding GST)">Profit</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-100 bg-white">
                      <tr
                        v-for="(item, idx) in selectedVoucher.items"
                        :key="'item-' + idx"
                        class="hover:bg-gray-50/70 transition-colors"
                      >
                        <!-- Product (No HSN code) -->
                        <td class="px-3 sm:px-3.5 py-2.5">
                          <div class="font-bold text-xs text-gray-900 break-words whitespace-normal leading-snug" :title="item.name">
                            {{ item.name }}
                          </div>
                          <div class="flex items-center gap-2 mt-0.5 text-[10px] text-gray-500 flex-wrap">
                            <span v-if="item.isFreight" class="font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1 py-0.2 rounded font-semibold text-[9px]">
                              Transport / Freight (Pass-through)
                            </span>
                            <span v-else-if="item.sku && item.sku.trim().toLowerCase() !== (item.name || '').trim().toLowerCase()" class="font-mono text-gray-600">
                              SKU: {{ item.sku }}
                            </span>
                            <span v-if="item.taxRate" class="font-mono text-emerald-700">
                              GST {{ item.taxRate }}%
                            </span>
                          </div>
                        </td>

                        <!-- Qty -->
                        <td class="px-2 sm:px-3 py-2.5 font-bold tabular-nums whitespace-nowrap text-right text-gray-900 text-xs">
                          {{ item.qty }}
                        </td>

                        <!-- Rate -->
                        <td class="px-2 sm:px-3 py-2.5 text-right font-medium text-gray-600 tabular-nums whitespace-nowrap text-xs">
                          {{ formatPriceExact(item.rate) }}
                        </td>

                        <!-- Total -->
                        <td class="px-2.5 sm:px-3.5 py-2.5 text-right font-bold text-[#1b3b5f] tabular-nums whitespace-nowrap text-xs">
                          {{ formatPriceExact(item.amount) }}
                        </td>

                        <!-- Cost (Sales Vouchers Only) -->
                        <td v-if="activeTab === 'sales'" class="px-2 sm:px-3 py-2.5 text-right font-mono text-gray-600 tabular-nums whitespace-nowrap text-xs">
                          <template v-if="item.isFreight">
                            <span class="text-[10px] text-gray-400 italic font-sans">Pass-through</span>
                          </template>
                          <template v-else-if="item.costPrice != null">
                            {{ formatPriceExact(item.costPrice) }}
                          </template>
                          <span v-else class="text-gray-300">—</span>
                        </td>

                        <!-- Profit (Sales Vouchers Only) -->
                        <td v-if="activeTab === 'sales'" class="px-2.5 sm:px-3.5 py-2.5 text-right tabular-nums whitespace-nowrap text-xs">
                          <template v-if="item.isFreight">
                            <span class="inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200" title="Pass-through freight charges are excluded from product profit margin">
                              Pass-through
                            </span>
                          </template>
                          <template v-else-if="item.lineProfit != null">
                            <span 
                              class="inline-flex items-center gap-1 font-mono font-bold text-[11px] px-1.5 py-0.5 rounded"
                              :class="item.lineProfit >= 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'"
                              :title="item.lineMargin != null ? `+${formatPriceExact(item.lineProfit)} in-hand (${Number(item.lineMargin).toFixed(2)}% margin, excl. GST)` : ''"
                            >
                              {{ item.lineProfit >= 0 ? '+' : '' }}{{ formatPriceExact(item.lineProfit) }}
                            </span>
                          </template>
                          <span v-else class="text-gray-300">—</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- C. TAX & GRAND TOTAL SUMMARY CARD -->
              <div class="p-3.5 sm:p-4 bg-white rounded-xl border border-gray-200/90 shadow-2xs space-y-1.5 text-xs">
                <div class="flex items-center justify-between text-gray-600">
                  <span>Taxable Subtotal:</span>
                  <span class="font-mono font-semibold text-gray-800">{{ formatCurrency(selectedVoucher?.taxableAmount) }}</span>
                </div>
                <div v-if="Number(selectedVoucher?.cgstAmount) > 0" class="flex items-center justify-between text-gray-600">
                  <span>CGST (Central Tax):</span>
                  <span class="font-mono font-semibold text-gray-800">{{ formatCurrency(selectedVoucher?.cgstAmount) }}</span>
                </div>
                <div v-if="Number(selectedVoucher?.sgstAmount) > 0" class="flex items-center justify-between text-gray-600">
                  <span>SGST (State Tax):</span>
                  <span class="font-mono font-semibold text-gray-800">{{ formatCurrency(selectedVoucher?.sgstAmount) }}</span>
                </div>
                <div v-if="Number(selectedVoucher?.igstAmount) > 0" class="flex items-center justify-between text-gray-600">
                  <span>IGST (Integrated Tax):</span>
                  <span class="font-mono font-semibold text-gray-800">{{ formatCurrency(selectedVoucher?.igstAmount) }}</span>
                </div>
                <div class="flex items-center justify-between text-emerald-800 pt-1 border-t border-gray-100 font-semibold">
                  <span>Total Tax Amount:</span>
                  <span class="font-mono font-bold">{{ formatCurrency(selectedVoucher?.taxAmount) }}</span>
                </div>
                <div class="flex items-center justify-between text-gray-900 pt-1.5 border-t border-gray-200 font-bold text-sm">
                  <span>Invoice Grand Total:</span>
                  <span class="font-mono text-[#1b3b5f] font-black text-base">{{ formatCurrency(selectedVoucher?.totalAmount) }}</span>
                </div>

                <!-- Estimated Gross Profit Row (Accurate accounting terminology, fits cleanly on mobile) -->
                <div v-if="activeTab === 'sales' && voucherProfitability?.hasCostData" class="pt-2.5 mt-2 border-t-2 border-dashed border-emerald-200 flex items-center justify-between gap-3 text-sm">
                  <div class="flex items-center gap-1.5 font-bold text-emerald-800 min-w-0">
                    <TrendingUp class="w-4 h-4 text-emerald-600 shrink-0" />
                    <span class="truncate">Estimated Gross Profit (In Hand):</span>
                  </div>
                  <div class="flex flex-col items-end shrink-0 text-right font-mono">
                    <span 
                      class="font-black text-sm sm:text-base whitespace-nowrap tabular-nums leading-tight" 
                      :class="voucherProfitability.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'"
                    >
                      {{ voucherProfitability.grossProfit >= 0 ? '+' : '' }}{{ formatCurrency(voucherProfitability.grossProfit) }}
                    </span>
                    <span class="text-[11px] px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 mt-1 whitespace-nowrap">
                      {{ voucherProfitability.marginPercent >= 0 ? '+' : '' }}{{ Number(voucherProfitability.marginPercent).toFixed(2) }}% Margin
                    </span>
                  </div>
                </div>
              </div>
                </div>
              </Transition>
            </div>

            <!-- Drawer Footer (Matching OrderDetailPanel.vue footer) -->
            <div class="px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-gray-200/80 bg-gray-50 flex items-center justify-end">
              <button
                @click="closeVoucherDrawer"
                data-modal-close="true"
                class="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition shadow-2xs cursor-pointer"
              >
                Close
              </button>
            </div>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Receipt,
  Search,
  X,
  Calendar,
  Clock,
  RefreshCw,
  IndianRupee,
  ShieldCheck,
  Filter,
  Eye,
  ChevronLeft,
  ChevronRight,
  Package,
  Copy,
  Check,
  ExternalLink,
  RotateCcw,
  Loader2,
  ShoppingBag,
  Building2,
  TrendingUp,
  Scale
} from 'lucide-vue-next'
import { useGsapAnimation } from '~/composables/useGsapAnimation'
import OdometerNumber from '~/components/ui/OdometerNumber.vue'
import LoadingTopBar from '~/components/ui/LoadingTopBar.vue'
import TableSkeletonRows from '~/components/ui/TableSkeletonRows.vue'
import RowsPerPageSelect from '~/components/ui/RowsPerPageSelect.vue'
import { formatPriceExact } from '~/lib/utils'

definePageMeta({
  layout: 'dashboard'
})

const route = useRoute()
const router = useRouter()
const { animateStagger, animateModalOpen, initContext } = useGsapAnimation()

const statsContainerRef = ref<HTMLElement | null>(null)
const tbodyRef = ref<HTMLElement | null>(null)
const mobileListRef = ref<HTMLElement | null>(null)
const drawerBackdropRef = ref<HTMLElement | null>(null)
const drawerPanelRef = ref<HTMLElement | null>(null)

// Voucher Type Tab (Sales vs Purchases)
const activeTab = ref<'sales' | 'purchases'>((route.query.tab as any) === 'purchases' ? 'purchases' : 'sales')

function setActiveTab(tab: 'sales' | 'purchases') {
  if (activeTab.value === tab) return
  activeTab.value = tab
  currentPage.value = 1
  fetchVouchers(true)
}

// Reactive Filter States
const searchInput = ref((route.query.search as string) || '')
const debouncedSearch = ref(searchInput.value)
const selectedDatePreset = ref<string>('all')
const customDateFrom = ref<string>('')
const customDateTo = ref<string>('')

// Pagination
const currentPage = ref(1)
const pageSize = ref(25)

// Data state
const isLoading = ref(false)
const vouchers = ref<any[]>([])

const triggerRowAnimation = () => {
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

watch([() => vouchers.value, isLoading], () => {
  triggerRowAnimation()
})
const pagination = ref({
  page: 1,
  limit: 25,
  total: 0,
  totalPages: 1
})
const summary = ref({
  totalAmount: 0,
  totalCount: 0
})
const stats = ref<any>(null)
const lastSynced = ref<string | null>(null)

// Drawer state
const selectedVoucher = ref<any>(null)
const isDrawerOpen = ref(false)
const copiedVoucherNo = ref(false)
const voucherProfitability = ref<any>(null)
const isLoadingDetail = ref(false)

// Date presets
const datePresets = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: '7days', label: 'Last 7 Days' },
  { id: 'month', label: 'This Month' },
  { id: 'fy2627', label: 'FY 2026-27' }
]

// Active filters detector
const hasActiveFilters = computed(() => {
  return !!debouncedSearch.value || selectedDatePreset.value !== 'all' || !!customDateFrom.value || !!customDateTo.value
})

// Formatted last synced time
const formattedLastSynced = computed(() => {
  if (!lastSynced.value) return null
  const d = new Date(lastSynced.value)
  if (isNaN(d.getTime())) return null
  return (
    d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) +
    ', ' +
    d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
  )
})

// Computed items sum in drawer
const computedItemsSum = computed(() => {
  const items = selectedVoucher.value?.items
  if (!items) return 0
  const arr = Array.isArray(items) ? items : (typeof items === 'object' ? [items] : [])
  return arr.reduce((acc: number, item: any) => acc + (Number(item.amount) || 0), 0)
})

// Debounce search input
let searchTimer: any = null
function onSearchInput() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = searchInput.value.trim()
    currentPage.value = 1
    fetchVouchers(true)
  }, 300)
}

function clearSearch() {
  searchInput.value = ''
  debouncedSearch.value = ''
  currentPage.value = 1
  fetchVouchers(true)
}

function selectDatePreset(presetId: string) {
  selectedDatePreset.value = presetId
  const now = new Date()
  const toLocalDate = (d: Date) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  if (presetId === 'all') {
    customDateFrom.value = ''
    customDateTo.value = ''
  } else if (presetId === 'today') {
    const todayStr = toLocalDate(now)
    customDateFrom.value = todayStr
    customDateTo.value = todayStr
  } else if (presetId === '7days') {
    const prior = new Date(now)
    prior.setDate(prior.getDate() - 7)
    customDateFrom.value = toLocalDate(prior)
    customDateTo.value = toLocalDate(now)
  } else if (presetId === 'month') {
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1)
    customDateFrom.value = toLocalDate(firstDay)
    customDateTo.value = toLocalDate(now)
  } else if (presetId === 'fy2627') {
    customDateFrom.value = '2026-04-01'
    customDateTo.value = '2027-03-31'
  }

  currentPage.value = 1
  fetchVouchers(true)
}

function resetAllFilters() {
  searchInput.value = ''
  debouncedSearch.value = ''
  selectedDatePreset.value = 'all'
  customDateFrom.value = ''
  customDateTo.value = ''
  currentPage.value = 1
  fetchVouchers(true)
}

function onPageSizeChange(newSize: number) {
  pageSize.value = newSize
  currentPage.value = 1
  fetchVouchers(true)
}

function goToPage(page: number) {
  if (page < 1 || page > pagination.value.totalPages) return
  currentPage.value = page
  fetchVouchers(true)
}

// Fetch vouchers from backend API
async function fetchVouchers(includeStats = true) {
  isLoading.value = true
  try {
    const params: Record<string, any> = {
      page: currentPage.value,
      limit: pageSize.value,
      search: debouncedSearch.value,
      sortBy: 'voucherDate',
      sortOrder: 'desc'
    }

    if (customDateFrom.value) params.dateFrom = customDateFrom.value
    if (customDateTo.value) params.dateTo = customDateTo.value
    if (includeStats) params.includeStats = 'true'

    if (activeTab.value === 'purchases') {
      const res: any = await $fetch('/api/purchases', { params })
      vouchers.value = res?.purchases || []
      pagination.value = {
        page: res?.page || 1,
        limit: res?.limit || pageSize.value,
        total: res?.total || 0,
        totalPages: res?.totalPages || 1
      }
      summary.value = {
        totalAmount: Number(res?.stats?.totalAmount || 0),
        totalCount: Number(res?.total || 0)
      }
      if (res?.stats) {
        stats.value = { ...res.stats }
      }
    } else {
      const res: any = await $fetch('/api/vouchers', { params })
      if (res?.success) {
        vouchers.value = res.vouchers || []
        pagination.value = res.pagination || pagination.value
        summary.value = res.summary || summary.value
        if (res.stats) {
          stats.value = { ...res.stats }
        } else if (res.summary) {
          stats.value = {
            totalCount: res.summary.totalCount || 0,
            totalAmount: res.summary.totalAmount || 0,
            totalTaxable: res.summary.taxableAmount || 0,
            totalTax: res.summary.taxAmount || 0,
            totalGrossProfit: res.summary.grossProfit || 0,
            marginPercent: res.summary.marginPercent || 0
          }
        }
        if (res.lastSynced) lastSynced.value = res.lastSynced
      }
    }

    // If URL had a specific voucherNo to open
    if (route.query.voucherNo && !isDrawerOpen.value) {
      const target = vouchers.value.find(v => v.voucherNo === route.query.voucherNo)
      if (target) openVoucherDrawer(target)
    }
  } catch (err: any) {
    console.error('Failed to load vouchers:', err)
  } finally {
    isLoading.value = false
  }
}

// Drawer handlers
function onDrawerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeVoucherDrawer()
  }
}

const isDrawerSlideReady = ref(false)
let voucherSlideTimer: ReturnType<typeof setTimeout> | null = null

function onVoucherDrawerAfterEnter() {
  if (voucherSlideTimer) {
    clearTimeout(voucherSlideTimer)
    voucherSlideTimer = null
  }
  isDrawerSlideReady.value = true
}

function onVoucherDrawerAfterLeave() {
  if (voucherSlideTimer) {
    clearTimeout(voucherSlideTimer)
    voucherSlideTimer = null
  }
  isDrawerSlideReady.value = false
  selectedVoucher.value = null
  voucherProfitability.value = null
  isLoadingDetail.value = false
}

async function openVoucherDrawer(voucher: any) {
  isDrawerSlideReady.value = false
  if (voucherSlideTimer) clearTimeout(voucherSlideTimer)
  voucherSlideTimer = setTimeout(() => {
    isDrawerSlideReady.value = true
  }, 260)
  voucherProfitability.value = null
  let items = voucher.items
  if (!Array.isArray(items)) {
    items = items && typeof items === 'object' ? [items] : []
  }
  items = items.filter((it: any) => it && typeof it === 'object' && Object.keys(it).length > 0 && it.name)
  selectedVoucher.value = {
    ...voucher,
    items,
    itemCount: items.length
  }
  isDrawerOpen.value = true
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onDrawerKeydown, true)
  }

  // Fetch profitability & purchase enrichment for sales vouchers
  const vchIdentifier = voucher.voucherNo || voucher.id
  if (activeTab.value === 'sales' && vchIdentifier) {
    isLoadingDetail.value = true
    try {
      const res: any = await $fetch(`/api/vouchers/${encodeURIComponent(vchIdentifier)}`)
      if (res?.voucher && selectedVoucher.value?.voucherNo === (voucher.voucherNo || voucher.id)) {
        selectedVoucher.value = {
          ...selectedVoucher.value,
          ...res.voucher,
          items: res.voucher.items || selectedVoucher.value.items
        }
        if (res.profitability) {
          voucherProfitability.value = res.profitability
        }
      }
    } catch (e) {
      console.error('Failed to load voucher profitability details:', e)
    } finally {
      isLoadingDetail.value = false
    }
  }
}

function closeVoucherDrawer() {
  isDrawerOpen.value = false
  if (route.query.voucherNo) {
    const q = { ...route.query }
    delete q.voucherNo
    router.replace({ path: route.path, query: q })
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onDrawerKeydown, true)
  }
}

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onDrawerKeydown, true)
    window.removeEventListener('close-all-modals', closeVoucherDrawer)
  }
})

function copyVoucherNumber() {
  if (!selectedVoucher.value?.voucherNo) return
  navigator.clipboard.writeText(selectedVoucher.value.voucherNo)
  copiedVoucherNo.value = true
  setTimeout(() => {
    copiedVoucherNo.value = false
  }, 2000)
}

// Formatters
function formatCurrency(val: any) {
  const num = Number(val) || 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(num)
}

function formatCompactCurrency(val: any) {
  const num = Number(val) || 0
  if (num >= 10000000) {
    return '₹' + (num / 10000000).toFixed(2) + ' Cr'
  }
  if (num >= 100000) {
    return '₹' + (num / 100000).toFixed(2) + ' L'
  }
  return formatCurrency(num)
}

function formatDate(dateVal: any) {
  if (!dateVal) return '-'
  const d = new Date(dateVal)
  if (isNaN(d.getTime())) return '-'
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

onMounted(() => {
  initContext(statsContainerRef.value || undefined)
  if (statsContainerRef.value) {
    animateStagger(statsContainerRef.value.children, { duration: 0.35, stagger: 0.06, y: 12 })
  }
  fetchVouchers(true)
  if (typeof window !== 'undefined') {
    window.addEventListener('close-all-modals', closeVoucherDrawer)
  }
})
</script>

<style scoped>
.drawer-slide-enter-active .drawer-backdrop,
.drawer-slide-leave-active .drawer-backdrop {
  transition: opacity 200ms ease;
}
.drawer-slide-enter-from .drawer-backdrop,
.drawer-slide-leave-to .drawer-backdrop {
  opacity: 0;
}

.drawer-slide-enter-active .drawer-panel,
.drawer-slide-leave-active .drawer-panel {
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.drawer-slide-enter-from .drawer-panel,
.drawer-slide-leave-to .drawer-panel {
  transform: translate3d(100%, 0, 0);
}

.skeleton-shimmer {
  background: linear-gradient(90deg, #eceae4 25%, #f6f4ef 50%, #eceae4 75%);
  background-size: 200% 100%;
  animation: skeletonShimmer 1.25s infinite linear;
}

@keyframes skeletonShimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.content-fade-enter-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.content-fade-leave-active {
  transition: opacity 90ms ease-out;
}
.content-fade-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.content-fade-leave-to {
  opacity: 0;
}
</style>
