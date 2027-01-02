export interface OtaManifest {
  bundleId: string
  version: string
  url: string
  checksum?: string
  mandatory?: boolean
  adminOnly?: boolean
  notes?: string
  minApkBuild?: number
  apkUrl?: string
}

export const useOtaUpdate = () => {
  const availableUpdate = useState<OtaManifest | null>('ota_available_update', () => null)
  const isModalVisible = useState<boolean>('ota_modal_visible', () => false)
  const isDownloading = useState<boolean>('ota_is_downloading', () => false)
  const downloadProgress = useState<number>('ota_download_progress', () => 0)
  const updateError = useState<string>('ota_update_error', () => '')
  const dismissedThisSession = useState<boolean>('ota_dismissed_session', () => false)
  const requiresApkUpdate = useState<boolean>('ota_requires_apk_update', () => false)
  const updatesBehindCount = useState<number>('ota_updates_behind_count', () => 0)
  const currentVersionLabel = useState<string>('ota_current_version_label', () => {
    const config = useRuntimeConfig()
    if (import.meta.client) {
      try {
        const savedVer = localStorage.getItem('sm_flow_ota_version')
        if (savedVer) return savedVer
      } catch {}
    }
    return String(config.public.appVersion || '')
  })

  const extractBuildNumber = (val?: string | null): number | null => {
    if (!val) return null
    const m = String(val).match(/(?:bundle-|Build\s*#)(\d+)/i)
    return m ? Number(m[1]) : null
  }

  function getLiveUpdatePlugin(): any | null {
    if (typeof window === 'undefined') return null
    const cap = (window as any).Capacitor
    if (!cap?.isNativePlatform?.()) return null
    return cap.Plugins?.LiveUpdate || null
  }

  async function fetchManifest(manifestUrl: string): Promise<OtaManifest | null> {
    const cacheBusted = `${manifestUrl}${manifestUrl.includes('?') ? '&' : '?'}t=${Date.now()}`
    const cap = (window as any).Capacitor
    const capHttp = cap?.Plugins?.CapacitorHttp

    // Prefer native CapacitorHttp when available so GitHub redirects never hit WebView CORS
    if (capHttp?.get) {
      try {
        const res = await capHttp.get({
          url: cacheBusted,
          connectTimeout: 3000,
          readTimeout: 3000,
          headers: { 'Cache-Control': 'no-cache' },
        })
        if (res?.status >= 200 && res?.status < 300 && res?.data) {
          return typeof res.data === 'string' ? JSON.parse(res.data) : res.data
        }
      } catch {
        // Fall through to fetch
      }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3000)
    try {
      const res = await fetch(cacheBusted, { cache: 'no-store', signal: controller.signal })
      if (!res.ok) return null
      return (await res.json()) as OtaManifest
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  /** Notify LiveUpdate that the current bundle booted cleanly, then check for OTA updates */
  async function initOtaCheck() {
    const LiveUpdate = getLiveUpdatePlugin()
    if (!LiveUpdate) return

    try {
      await LiveUpdate.ready()
    } catch (e) {
      console.warn('[OTA] ready() skipped:', e)
    }

    if (dismissedThisSession.value) return

    const config = useRuntimeConfig()
    const manifestUrl = String(config.public.otaManifestUrl || '').trim()
    if (!manifestUrl) return

    try {
      const manifest = await fetchManifest(manifestUrl)
      if (!manifest?.bundleId || !manifest?.url) return

      if (manifest.adminOnly) {
        const { user, fetchUser } = useAuth()
        if (!user.value) {
          await fetchUser().catch(() => {})
        }
        if (user.value?.role !== 'ADMIN') return
      }

      const current = await LiveUpdate.getCurrentBundle().catch(() => ({ bundleId: null }))
      const activeBundleId = current?.bundleId || String(config.public.capacitorBundleId || 'builtin')

      if (current?.bundleId) {
        try {
          const savedBundleId = localStorage.getItem('sm_flow_ota_bundle_id')
          const savedVersion = localStorage.getItem('sm_flow_ota_version')
          if (savedBundleId === current.bundleId && savedVersion) {
            currentVersionLabel.value = savedVersion
          }
        } catch {}
      } else {
        currentVersionLabel.value = String(config.public.appVersion || '')
        try {
          localStorage.removeItem('sm_flow_ota_bundle_id')
          localStorage.removeItem('sm_flow_ota_version')
        } catch {}
      }

      if (manifest.minApkBuild) {
        try {
          const cap = (window as any).Capacitor
          const info = await cap?.Plugins?.App?.getInfo?.()
          const installedBuild = Number(info?.build || 0)
          if (installedBuild > 0 && installedBuild < Number(manifest.minApkBuild)) {
            requiresApkUpdate.value = true
            availableUpdate.value = manifest
            isModalVisible.value = true
            return
          }
        } catch {}
      }
      requiresApkUpdate.value = false

      if (manifest.bundleId !== activeBundleId) {
        const currentBuild = extractBuildNumber(activeBundleId) ?? extractBuildNumber(currentVersionLabel.value)
        const latestBuild = extractBuildNumber(manifest.bundleId) ?? extractBuildNumber(manifest.version)
        updatesBehindCount.value =
          currentBuild && latestBuild && latestBuild > currentBuild
            ? latestBuild - currentBuild
            : 0
        availableUpdate.value = manifest
        isModalVisible.value = true
      }
    } catch (e) {
      console.warn('[OTA] Version check skipped:', e)
    }
  }

  async function applyUpdate() {
    const LiveUpdate = getLiveUpdatePlugin()
    const manifest = availableUpdate.value
    if (!LiveUpdate || !manifest || isDownloading.value) return

    updateError.value = ''
    isDownloading.value = true
    downloadProgress.value = 5

    let progressHandle: any = null
    try {
      if (LiveUpdate.addListener) {
        progressHandle = await LiveUpdate.addListener('downloadBundleProgress', (ev: any) => {
          if (typeof ev?.progress === 'number') {
            downloadProgress.value = Math.max(5, Math.min(99, Math.round(ev.progress * 100)))
          }
        })
      }

      // Remove stale partial/existing bundle with same ID if present
      try {
        const list = await LiveUpdate.getDownloadedBundles?.().catch(() => null)
        if (list?.bundleIds?.includes?.(manifest.bundleId)) {
          await LiveUpdate.deleteBundle({ bundleId: manifest.bundleId })
        }
      } catch {}

      await LiveUpdate.downloadBundle({
        bundleId: manifest.bundleId,
        url: manifest.url,
        artifactType: 'zip',
        ...(manifest.checksum ? { checksum: manifest.checksum } : {}),
      })

      downloadProgress.value = 100
      try {
        localStorage.setItem('sm_flow_ota_bundle_id', manifest.bundleId)
        localStorage.setItem('sm_flow_ota_version', manifest.version)
        currentVersionLabel.value = manifest.version
      } catch {}
      await LiveUpdate.setNextBundle({ bundleId: manifest.bundleId })
      await LiveUpdate.reload()
    } catch (err: any) {
      console.error('[OTA] Update failed:', err)
      updateError.value = err?.message || 'Update download failed. Please check your internet and retry.'
      isDownloading.value = false
    } finally {
      try {
        await progressHandle?.remove?.()
      } catch {}
    }
  }

  function dismissUpdate() {
    if (availableUpdate.value?.mandatory || isDownloading.value) return
    dismissedThisSession.value = true
    isModalVisible.value = false
  }

  return {
    availableUpdate,
    isModalVisible,
    isDownloading,
    downloadProgress,
    updateError,
    requiresApkUpdate,
    updatesBehindCount,
    currentVersionLabel,
    initOtaCheck,
    applyUpdate,
    dismissUpdate,
  }
}
