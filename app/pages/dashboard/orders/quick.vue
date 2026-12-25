<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

definePageMeta({ layout: 'dashboard' })

const router = useRouter()

onMounted(() => {
  router.replace('/dashboard/orders/create')
})
</script>

<template>
  <div class="p-8 text-center text-xs text-slate-500">Redirecting to Create Order...</div>
</template>
