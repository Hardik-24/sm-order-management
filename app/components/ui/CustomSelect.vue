<template>
  <div ref="containerRef" class="relative">
    <!-- Trigger -->
    <div 
      tabindex="0"
      @click="toggleOpen"
      @keydown.enter.prevent="toggleOpen"
      @keydown.space.prevent="toggleOpen"
      @keydown.down.prevent="toggleOpen"
      class="w-full border rounded-lg focus:outline-none focus:border-[#1b3b5f] focus:ring-2 focus:ring-[#1b3b5f]/20 bg-white text-gray-800 cursor-pointer flex items-center justify-between transition-colors hover:bg-gray-50/80 select-none"
      :class="[
        triggerClass || 'px-3 py-2 text-sm',
        isOpen ? 'border-[#1b3b5f] ring-2 ring-[#1b3b5f]/20' : 'border-gray-300'
      ]"
    >
      <span class="block w-full text-left" :class="compact ? 'truncate' : 'line-clamp-2'" :title="displayLabel">{{ displayLabel }}</span>
      <ChevronDown class="w-4 h-4 text-gray-400 shrink-0 ml-2 transition-transform duration-200" :class="{ 'rotate-180': isOpen }" />
    </div>

    <!-- Teleported Floating Dropdown & Backdrop -->
    <Teleport to="body">
      <!-- Backdrop with smooth fade -->
      <transition
        enter-active-class="transition-opacity duration-150 ease-out"
        enter-from-class="opacity-0"
        enter-to-class="opacity-100"
        leave-active-class="transition-opacity duration-100 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <div 
          v-if="isOpen" 
          @click.stop="onBackdropClick" 
          class="fixed inset-0 z-[99998]"
        ></div>
      </transition>

      <!-- Dropdown Menu with Hardware Accelerated Scale/Fade -->
      <transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="transform opacity-0 scale-95"
        enter-to-class="transform opacity-100 scale-100"
        leave-active-class="transition duration-100 ease-in"
        leave-from-class="transform opacity-100 scale-100"
        leave-to-class="transform opacity-0 scale-95"
      >
        <div 
          v-if="isOpen" 
          ref="dropdownRef"
          class="fixed bg-white border shadow-2xl z-[99999] overflow-hidden flex flex-col will-change-transform"
          :class="[
            isFlippedUp ? 'origin-bottom' : 'origin-top',
            compact ? 'rounded-lg border-slate-300' : 'rounded-xl border-gray-200'
          ]"
          :style="dropdownStyle"
          @click.stop
        >
          <!-- Search Bar (Shrink-0 ensures it is ALWAYS visible and never hidden) -->
          <div v-if="searchable" class="p-2 border-b border-gray-100 bg-gray-50 shrink-0">
            <div class="relative">
              <Search class="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
              <input 
                ref="searchInput"
                :value="searchQuery"
                @input="searchQuery = ($event.target as HTMLInputElement).value"
                @compositionend="searchQuery = ($event.target as HTMLInputElement).value"
                type="text"
                :placeholder="searchPlaceholder"
                autocomplete="off"
                autocorrect="off"
                autocapitalize="off"
                spellcheck="false"
                class="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-md focus:outline-none focus:border-[#1b3b5f] focus:ring-1 focus:ring-[#1b3b5f] bg-white text-gray-900"
                :class="compact ? 'text-xs' : 'text-sm'"
                @click.stop
              />
            </div>
          </div>
          <div v-else tabindex="0" ref="hiddenFocus" class="sr-only"></div>

        <!-- Scrollable Option List -->
        <ul ref="listRef" class="overflow-y-auto p-1 flex-1 min-h-0 divide-y divide-gray-50" @scroll="onScroll">
          <li 
            v-for="(option, index) in visibleOptions" 
            :key="option.value ?? index"
            @click="selectOption(option.value)"
            class="cursor-pointer flex flex-col justify-center transition-colors"
            :class="[
              compact ? 'px-2.5 py-1.5 text-xs rounded-md' : 'px-3 py-2 text-sm rounded-lg',
              {
                'text-[#1b3b5f] font-semibold bg-[#1b3b5f]/5': modelValue === option.value,
                'bg-gray-100': focusedIndex === index && modelValue !== option.value,
                'hover:bg-gray-50': focusedIndex !== index
              }
            ]"
            @mouseenter="onMouseEnter($event, option, index)"
            @mouseleave="onMouseLeave"
          >
            <div class="flex items-center justify-between w-full min-w-0">
              <span class="font-medium whitespace-normal break-words leading-snug">{{ option.label }}</span>
              <Check v-if="modelValue === option.value" class="w-4 h-4 shrink-0 ml-2 text-[#1b3b5f]" />
            </div>
            <div v-if="option.subtitle || option.stock !== undefined" class="flex items-center justify-between gap-2 mt-1.5 min-w-0">
              <span v-if="option.subtitle" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-700 border border-gray-200/80">
                {{ option.subtitle }}
              </span>
              <span v-else class="text-[10px] text-gray-400"></span>

              <div v-if="option.stock !== undefined && option.stock !== null" class="shrink-0 flex items-center">
                <span 
                  class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums border"
                  :class="[
                    Number(option.stock) <= 0 
                      ? 'bg-rose-50 text-rose-700 border-rose-200/80' 
                      : Number(option.stock) < 10 
                        ? 'bg-amber-50 text-amber-800 border-amber-200/80' 
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                  ]"
                >
                  <span 
                    class="w-1.5 h-1.5 rounded-full" 
                    :class="[
                      Number(option.stock) <= 0 
                        ? 'bg-rose-500' 
                        : Number(option.stock) < 10 
                          ? 'bg-amber-500' 
                          : 'bg-emerald-500'
                    ]"
                  ></span>
                  <span>
                    Stock: {{ option.stock }} {{ option.unit || '' }}
                  </span>
                  <span v-if="Number(option.stock) <= 0" class="text-[9px] font-bold uppercase tracking-tight text-rose-600">
                    (Out)
                  </span>
                </span>
              </div>
            </div>
          </li>
          <li v-if="filteredOptions.length === 0" class="px-3 py-4 text-center text-gray-500" :class="compact ? 'text-xs' : 'text-sm'">
            No options found.
          </li>
        </ul>
      </div>
    </transition>

    <!-- Custom Floating Tooltip -->
      <div 
        v-if="hoveredOption"
        class="fixed z-[100000] bg-gray-900 text-white rounded-md px-3 py-2 text-xs font-medium shadow-lg pointer-events-none whitespace-normal max-w-sm"
        :style="{ 
          top: tooltipY + 'px', 
          left: tooltipX + 'px',
          transform: isTooltipFlipped ? 'translateY(-100%)' : 'none'
        }"
      >
        <div class="absolute left-4 w-2 h-2 bg-gray-900 rotate-45"
             :class="isTooltipFlipped ? '-bottom-1' : '-top-1'"></div>
        <div>{{ hoveredOption.label }}</div>
        <div v-if="hoveredOption.subtitle || hoveredOption.stock !== undefined" class="flex items-center justify-between gap-3 text-gray-400 text-[10px] mt-1">
          <span v-if="hoveredOption.subtitle">{{ hoveredOption.subtitle }}</span>
          <span 
            v-if="hoveredOption.stock !== undefined && hoveredOption.stock !== null" 
            :class="hoveredOption.stock > 0 ? (hoveredOption.stock < 10 ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold') : 'text-rose-400 font-semibold'"
          >
            Stock: {{ hoveredOption.stock }} {{ hoveredOption.unit || '' }} {{ hoveredOption.stock <= 0 ? '(Out of stock)' : '' }}
          </span>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch, onUnmounted } from 'vue'
import { ChevronDown, Search, Check } from 'lucide-vue-next'
import { rankSelectOptions } from '~/utils/search'

export interface SelectOption {
  label: string
  value: any
  subtitle?: string
  stock?: number | null
  unit?: string | null
  [key: string]: any
}

const props = defineProps<{
  modelValue: any
  options: SelectOption[]
  placeholder?: string
  searchable?: boolean
  searchPlaceholder?: string
  triggerClass?: string
  compact?: boolean
}>()

const emit = defineEmits(['update:modelValue'])

const isOpen = ref(false)
const searchQuery = ref('')
const focusedIndex = ref(0)
const searchInput = ref<HTMLInputElement | null>(null)
const hiddenFocus = ref<HTMLElement | null>(null)
const listRef = ref<HTMLUListElement | null>(null)
const containerRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)

const dropdownStyle = ref<Record<string, string>>({})

const displayLabel = computed(() => {
  const selected = props.options.find(o => o.value === props.modelValue)
  return selected ? selected.label : (props.placeholder || 'Select...')
})

const RENDER_BATCH = 60
const renderedCount = ref(RENDER_BATCH)

const filteredOptions = computed(() => {
  if (!props.searchable || !searchQuery.value) return props.options
  return rankSelectOptions(props.options, searchQuery.value)
})

const visibleOptions = computed(() => {
  return filteredOptions.value.slice(0, renderedCount.value)
})

const hoveredOption = ref<SelectOption | null>(null)
const tooltipX = ref(0)
const tooltipY = ref(0)
const isTooltipFlipped = ref(false)
const isKeyboardScroll = ref(false)
let keyboardScrollTimer: any = null

const updateTooltipPosition = () => {
  if (listRef.value && focusedIndex.value >= 0 && focusedIndex.value < filteredOptions.value.length) {
    const li = listRef.value.children[focusedIndex.value] as HTMLElement
    if (li) {
      const rect = li.getBoundingClientRect()
      tooltipX.value = Math.max(12, Math.min(rect.left + 16, (typeof window !== 'undefined' ? window.innerWidth : 800) - 280))
      
      if (rect.bottom + 80 > (typeof window !== 'undefined' ? window.innerHeight : 600)) {
        isTooltipFlipped.value = true
        tooltipY.value = rect.top - 6
      } else {
        isTooltipFlipped.value = false
        tooltipY.value = rect.bottom + 6
      }
      
      hoveredOption.value = filteredOptions.value[focusedIndex.value]
    }
  }
}

const onMouseEnter = (e: MouseEvent, option: any, index: number) => {
  focusedIndex.value = index
  hoveredOption.value = option
  updateTooltipPosition()
}

const onMouseLeave = () => {
  hoveredOption.value = null
}

const onScroll = () => {
  if (listRef.value && renderedCount.value < filteredOptions.value.length) {
    const el = listRef.value
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      renderedCount.value += RENDER_BATCH
    }
  }
  if (isKeyboardScroll.value) {
    updateTooltipPosition()
  } else {
    hoveredOption.value = null
  }
}

const scrollToFocused = () => {
  if (listRef.value && listRef.value.children[focusedIndex.value]) {
    const li = listRef.value.children[focusedIndex.value] as HTMLElement
    if (li && li.scrollIntoView) {
      li.scrollIntoView({ block: 'nearest' })
    }
  }
}

const isFlippedUp = ref(false)
const openedAt = ref(0)

const onBackdropClick = () => {
  // Prevent immediate ghost/synthetic touch clicks from closing right on open (especially on mobile)
  if (Date.now() - openedAt.value < 250) return
  isOpen.value = false
}

const isSearchInputFocused = () => {
  return typeof document !== 'undefined' && !!searchInput.value && document.activeElement === searchInput.value
}

const updatePosition = (force = false) => {
  if ((!isOpen.value && !force) || !containerRef.value || typeof window === 'undefined') return
  const rect = containerRef.value.getBoundingClientRect()

  const isSettled = (Date.now() - openedAt.value) > 600
  const isFocused = isSearchInputFocused()

  // Only close if user has genuinely scrolled the page and search input is not actively focused.
  // Generous margin (-60px and +150px) avoids false triggers from mobile soft keyboard and browser chrome resizing.
  if (isSettled && !isFocused) {
    const vHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight
    if (rect.bottom < -60 || rect.top > (vHeight + 150)) {
      isOpen.value = false
      return
    }
  }

  const viewportWidth = window.visualViewport ? window.visualViewport.width : window.innerWidth
  const viewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight

  // Width calculation: minimum 260px if searchable, but never wider than viewport minus margin
  let width = rect.width
  if (props.searchable && width < 260) {
    width = Math.min(300, viewportWidth - 16)
  }
  width = Math.max(160, Math.min(width, viewportWidth - 16))

  // Safe horizontal positioning (8px margin from edges)
  let left = rect.left
  if (left + width > viewportWidth - 8) {
    left = viewportWidth - width - 8
  }
  if (left < 8) {
    left = 8
  }

  // Safe vertical positioning
  const spaceBelow = viewportHeight - rect.bottom - 12
  const spaceAbove = rect.top - 12

  // Open upward only on desktop when space below is restricted (< 220px) AND above has more space
  const isMobile = viewportWidth < 768
  const flipUp = !isMobile && spaceBelow < 220 && spaceAbove > spaceBelow
  isFlippedUp.value = flipUp
  
  const style: Record<string, string> = {
    position: 'fixed',
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    zIndex: '99999',
  }

  if (flipUp) {
    const maxHeight = Math.max(160, Math.min(spaceAbove, 320))
    style.bottom = `${Math.round(viewportHeight - rect.top + 4)}px`
    style.maxHeight = `${Math.round(maxHeight)}px`
  } else {
    const maxHeight = Math.max(160, Math.min(spaceBelow, 320))
    style.top = `${Math.round(rect.bottom + 4)}px`
    style.maxHeight = `${Math.round(maxHeight)}px`
  }

  dropdownStyle.value = style
}

const toggleOpen = () => {
  if (!isOpen.value) {
    openedAt.value = Date.now()
    searchQuery.value = ''
    hoveredOption.value = null
    focusedIndex.value = props.options.findIndex(o => o.value === props.modelValue)
    if (focusedIndex.value === -1) focusedIndex.value = 0
    renderedCount.value = Math.max(RENDER_BATCH, focusedIndex.value + 20)

    // Synchronously calculate exact coordinates BEFORE showing dropdown (zero lag/jump)
    updatePosition(true)
    isOpen.value = true

    nextTick(() => {
      if (props.searchable && searchInput.value) {
        searchInput.value.focus({ preventScroll: true })
      } else if (hiddenFocus.value) {
        hiddenFocus.value.focus({ preventScroll: true })
      }
      if (listRef.value) {
        listRef.value.scrollTop = 0
      }
    })
  } else {
    isOpen.value = false
    hoveredOption.value = null
  }
}

const onWindowScroll = (e: Event) => {
  // If the scroll happened inside the dropdown list itself, do nothing
  if (dropdownRef.value && e.target && dropdownRef.value.contains(e.target as Node)) {
    return
  }
  updatePosition()
}
const onWindowResize = () => updatePosition()

watch(isOpen, (newVal) => {
  if (newVal) {
    if (typeof window !== 'undefined') {
      window.addEventListener('scroll', onWindowScroll, true)
      window.addEventListener('resize', onWindowResize)
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', onWindowResize)
        window.visualViewport.addEventListener('scroll', onWindowResize)
      }
    }
  } else {
    hoveredOption.value = null
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', onWindowScroll, true)
      window.removeEventListener('resize', onWindowResize)
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', onWindowResize)
        window.visualViewport.removeEventListener('scroll', onWindowResize)
      }
    }
  }
})

const handleKeydown = (direction: 'up' | 'down') => {
  if (direction === 'down') {
    focusedIndex.value = Math.min(filteredOptions.value.length - 1, focusedIndex.value + 1)
    if (focusedIndex.value >= renderedCount.value) {
      renderedCount.value = focusedIndex.value + RENDER_BATCH
    }
  } else {
    focusedIndex.value = Math.max(0, focusedIndex.value - 1)
  }
  
  isKeyboardScroll.value = true
  clearTimeout(keyboardScrollTimer)
  keyboardScrollTimer = setTimeout(() => { isKeyboardScroll.value = false }, 200)

  nextTick(() => {
    if (listRef.value) {
      const li = listRef.value.children[focusedIndex.value] as HTMLElement
      if (li && li.scrollIntoView) {
        li.scrollIntoView({ block: 'nearest' })
      }
      updateTooltipPosition()
    }
  })
}

const selectFocused = () => {
  const opt = filteredOptions.value[focusedIndex.value]
  if (opt) {
    selectOption(opt.value)
  }
}

const selectOption = (val: any) => {
  emit('update:modelValue', val)
  isOpen.value = false
}

watch(searchQuery, () => {
  focusedIndex.value = 0
  renderedCount.value = RENDER_BATCH
})

const handleGlobalKeydown = (e: KeyboardEvent) => {
  if (!isOpen.value) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    handleKeydown('down')
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    handleKeydown('up')
  } else if (e.key === 'Enter') {
    e.preventDefault()
    selectFocused()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()
    isOpen.value = false
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', handleGlobalKeydown)
}

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleGlobalKeydown)
    window.removeEventListener('scroll', onWindowScroll, true)
    window.removeEventListener('resize', onWindowResize)
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', onWindowResize)
    }
  }
})
</script>

