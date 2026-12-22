import { useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { ArrowDownToLine, ArrowUpFromLine, Radio } from 'lucide-react'
import {
  GALLERY_PHOTOS,
  type AppMode,
  type GalleryPhoto,
  type MenuPanel,
  type OSType,
  type PeerDevice,
  type VisibilityMode,
} from './data'
import { AuraBackground } from './components/AuraBackground'
import { TopBar } from './components/TopBar'
import { GalleryView, WaveDropGlyph } from './components/GalleryView'
import { SendView } from './components/SendView'
import { TransferCard } from './components/TransferCard'
import { SettingsSheet, type NetworkStatus } from './components/SettingsSheet'
import { OnboardingView } from './components/OnboardingView'
import { QrConnectModal } from './components/QrConnectModal'

interface ActiveTransfer {
  direction: 'sending' | 'receiving'
  phase: 'connecting' | 'transferring' | 'complete' | 'error'
  peer: PeerDevice
  progress: number
  sasCode: string
  itemCount?: number
  previewDataUrl?: string
  errorMessage?: string
}

interface WaveDropNativeApi {
  setState: (name: string, visibility: string, isReceiving: boolean, bringTogether: boolean) => void
  sendToPeer: (peerId: string) => void
  cancelTransfer: () => void
  requestPermissions: () => void
  openWifiPanel: () => void
  enableBluetooth: () => void
  rescanPeers: () => void
  connectByLink: (linkOrIp: string) => string
  getStatusJson: () => string
  refreshNetwork: () => void
  pickFiles?: () => Promise<Array<{ name?: string; sizeMb?: number; dataUrl?: string }>>
  stageDroppedFiles?: (paths: string[]) => Promise<Array<{ name?: string; sizeMb?: number; dataUrl?: string }>>
  openReceivedFolder?: () => void
}

interface NativePeerPayload {
  id: string
  name: string
  os: OSType
  ip?: string
  route: string
  transport?: string
  trusted?: boolean
}

interface NativeTransferPayload {
  direction: 'sending' | 'receiving'
  phase: 'connecting' | 'transferring' | 'complete' | 'error'
  peerName: string
  peerOs: OSType
  route: string
  itemCount: number
  progress: number
  dataUrl?: string
  error?: string
}

interface ProximityTapPayload {
  peerId: string
  peerName: string
  ip?: string
  via: string
}

function getNativeBridge(): WaveDropNativeApi | null {
  const win = window as unknown as { WaveDropNative?: WaveDropNativeApi }
  return win.WaveDropNative ?? null
}

function detectIsNativeAndroid(): boolean {
  const win = window as unknown as {
    WaveDropNative?: WaveDropNativeApi
    __WAVEDROP_NATIVE__?: boolean
    __WAVEDROP_DESKTOP__?: boolean
    Capacitor?: { isNativePlatform?: () => boolean }
  }
  if (win.__WAVEDROP_DESKTOP__) return true
  if (win.WaveDropNative || win.__WAVEDROP_NATIVE__) return true
  if (win.Capacitor?.isNativePlatform?.()) return true
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  return /Android/i.test(ua) && /;\s*wv\)/i.test(ua)
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase() || 'WD'
}

const PEER_GRADIENTS = [
  'linear-gradient(135deg, #3B82F6 0%, #22D3EE 100%)',
  'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)',
  'linear-gradient(135deg, #0EA5E9 0%, #10B981 100%)',
  'linear-gradient(135deg, #0284C7 0%, #2563EB 100%)',
]

const STORAGE_ONBOARDED = 'wavedrop.onboarded.v1'
const STORAGE_NAME = 'wavedrop.deviceName.v1'
const STORAGE_BRING = 'wavedrop.bringTogether.v1'

export default function App() {
  const osReduceMotion = useReducedMotion() ?? false
  const [isNativeAndroid, setIsNativeAndroid] = useState<boolean>(() => detectIsNativeAndroid())

  const [onboarded, setOnboarded] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_ONBOARDED) === '1'
    } catch {
      return false
    }
  })

  const [deviceName, setDeviceName] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_NAME)
      if (saved && saved.trim()) return saved.trim()
    } catch {
      // ignore
    }
    return detectIsNativeAndroid() ? 'My Android Phone' : "Praveen's Phone"
  })

  const [bringTogether, setBringTogether] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_BRING)
      return saved === null ? true : saved === '1'
    } catch {
      return true
    }
  })

  const [mode, setMode] = useState<AppMode>('receive')
  const [darkMode, setDarkMode] = useState(false)
  const [manualReduceMotion, setManualReduceMotion] = useState(false)
  const [visibility, setVisibility] = useState<VisibilityMode>('everyone')
  const [autoRevert, setAutoRevert] = useState(true)
  const [peers, setPeers] = useState<PeerDevice[]>([])
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus | null>(null)

  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>(GALLERY_PHOTOS)
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([])
  const [shareSheetOpen, setShareSheetOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [activePanel, setActivePanel] = useState<MenuPanel>(null)
  const [qrOpen, setQrOpen] = useState(false)

  const [pulseKey, setPulseKey] = useState(0)
  const [connectingPeerId, setConnectingPeerId] = useState<string | null>(null)
  const [transfer, setTransfer] = useState<ActiveTransfer | null>(null)
  const [tapBanner, setTapBanner] = useState<{ peerName: string; via: string } | null>(null)

  const reduceMotion = osReduceMotion || manualReduceMotion
  const selectedPhotos = galleryPhotos.filter((p) => selectedPhotoIds.includes(p.id))

  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', darkMode)
  }, [darkMode])

  useEffect(() => {
    try {
      if (deviceName.trim()) window.localStorage.setItem(STORAGE_NAME, deviceName.trim())
    } catch {
      // ignore
    }
  }, [deviceName])

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_BRING, bringTogether ? '1' : '0')
    } catch {
      // ignore
    }
  }, [bringTogether])

  // Debounced sync to native Android discovery & NFC HCE engine
  useEffect(() => {
    const bridge = getNativeBridge()
    if (!bridge) return
    const timer = window.setTimeout(() => {
      bridge.setState(deviceName, visibility, onboarded && mode === 'receive', bringTogether)
    }, 280)
    return () => window.clearTimeout(timer)
  }, [deviceName, visibility, mode, onboarded, bringTogether, isNativeAndroid])

  // Subscribe to native Android events (ready, peers, proximity tap, transfer, network)
  useEffect(() => {
    const applyStatus = (status: NetworkStatus) => {
      if (!status) return
      setNetworkStatus(status)
      if (status.modelName) {
        try {
          const saved = window.localStorage.getItem(STORAGE_NAME)
          if (!saved || !saved.trim()) setDeviceName(status.modelName)
        } catch {
          // ignore
        }
      }
    }

    const syncInitialBridge = () => {
      const bridge = getNativeBridge()
      if (!bridge) return
      setIsNativeAndroid(true)
      try {
        applyStatus(JSON.parse(bridge.getStatusJson()) as NetworkStatus)
      } catch {
        bridge.refreshNetwork()
      }
    }
    syncInitialBridge()

    const onReady = (ev: Event) => {
      setIsNativeAndroid(true)
      const detail = (ev as CustomEvent<NetworkStatus>).detail
      if (detail) applyStatus(detail)
    }

    const onPeers = (ev: Event) => {
      const list = (ev as CustomEvent<NativePeerPayload[]>).detail
      if (!Array.isArray(list)) return
      setPeers(
        list.map((p, idx) => ({
          id: p.id,
          name: p.name,
          shortName: p.name.split(' ')[0] || p.name,
          os: p.os || 'Android',
          trusted: !!p.trusted,
          route: p.route || 'Wi-Fi · Ready',
          initials: makeInitials(p.name),
          gradient: PEER_GRADIENTS[idx % PEER_GRADIENTS.length],
          autoAccept: false,
        }))
      )
    }

    const onProximityTap = (ev: Event) => {
      const tap = (ev as CustomEvent<ProximityTapPayload>).detail
      if (!tap) return
      setPulseKey((k) => k + 1)
      setTapBanner({ peerName: tap.peerName, via: tap.via })
      window.setTimeout(() => setTapBanner(null), 3200)
    }

    const onTransfer = (ev: Event) => {
      const payload = (ev as CustomEvent<NativeTransferPayload>).detail
      if (!payload) return
      if (payload.phase === 'connecting') setPulseKey((k) => k + 1)
      setConnectingPeerId(null)
      setTransfer({
        direction: payload.direction,
        phase: payload.phase,
        peer: {
          id: payload.peerName,
          name: payload.peerName,
          shortName: payload.peerName.split(' ')[0] || payload.peerName,
          os: payload.peerOs || 'Android',
          trusted: true,
          route: payload.route || 'Wi-Fi · Direct',
          initials: makeInitials(payload.peerName),
          gradient: PEER_GRADIENTS[0],
          autoAccept: true,
        },
        progress: payload.progress,
        sasCode: '',
        itemCount: payload.itemCount,
        previewDataUrl: payload.dataUrl,
        errorMessage: payload.error,
      })
    }

    const onNetwork = (ev: Event) => {
      const status = (ev as CustomEvent<NetworkStatus>).detail
      if (status) applyStatus(status)
    }

    window.addEventListener('wavedrop:native-ready', onReady)
    window.addEventListener('wavedrop:peers', onPeers)
    window.addEventListener('wavedrop:proximity-tap', onProximityTap)
    window.addEventListener('wavedrop:transfer', onTransfer)
    window.addEventListener('wavedrop:network', onNetwork)
    return () => {
      window.removeEventListener('wavedrop:native-ready', onReady)
      window.removeEventListener('wavedrop:peers', onPeers)
      window.removeEventListener('wavedrop:proximity-tap', onProximityTap)
      window.removeEventListener('wavedrop:transfer', onTransfer)
      window.removeEventListener('wavedrop:network', onNetwork)
    }
  }, [])

  // Accept real shared photos/files coming from Android Gallery Share Sheet
  useEffect(() => {
    const applyShared = (items: Array<{ name?: string; sizeMb?: number; dataUrl?: string }>) => {
      if (!Array.isArray(items) || items.length === 0) return
      const mapped: GalleryPhoto[] = items.map((item, idx) => ({
        id: `shared-${Date.now()}-${idx}`,
        title: item.name || `Shared item ${idx + 1}`,
        sizeMb: typeof item.sizeMb === 'number' && item.sizeMb > 0 ? item.sizeMb : 1.2,
        date: 'Today',
        gradient: 'linear-gradient(135deg, #1E3A8A 0%, #3B6BFF 50%, #22D3EE 100%)',
        accent: '#60A5FA',
        motif: 'alpine',
        dataUrl: item.dataUrl || undefined,
      }))
      setGalleryPhotos((prev) => [...mapped, ...prev.filter((p) => !p.id.startsWith('shared-'))])
      setSelectedPhotoIds(mapped.map((m) => m.id))
      setTransfer(null)
      setShareSheetOpen(false)
      setMode('send')
      setPulseKey((k) => k + 1)
      getNativeBridge()?.rescanPeers()
    }

    const win = window as unknown as {
      __WAVEDROP_SHARED__?: Array<{ name?: string; sizeMb?: number; dataUrl?: string }>
    }
    if (win.__WAVEDROP_SHARED__?.length) {
      applyShared(win.__WAVEDROP_SHARED__)
      win.__WAVEDROP_SHARED__ = undefined
    }

    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<Array<{ name?: string; sizeMb?: number; dataUrl?: string }>>
      applyShared(custom.detail)
    }
    window.addEventListener('wavedrop:shared-media', handler)
    return () => window.removeEventListener('wavedrop:shared-media', handler)
  }, [])

  // Simulated transfer loop ONLY for desktop browser preview
  useEffect(() => {
    if (isNativeAndroid || !transfer) return

    if (transfer.phase === 'connecting') {
      const t = window.setTimeout(() => {
        setTransfer((curr) =>
          curr && curr.phase === 'connecting' ? { ...curr, phase: 'transferring', progress: 8 } : curr
        )
      }, 650)
      return () => window.clearTimeout(t)
    }

    if (transfer.phase === 'transferring') {
      const interval = window.setInterval(() => {
        setTransfer((curr) => {
          if (!curr || curr.phase !== 'transferring') return curr
          const next = curr.progress + 9 + Math.random() * 8
          if (next >= 100) return { ...curr, progress: 100, phase: 'complete' }
          return { ...curr, progress: next }
        })
      }, 220)
      return () => window.clearInterval(interval)
    }
  }, [isNativeAndroid, transfer?.phase])

  const completeOnboarding = () => {
    try {
      window.localStorage.setItem(STORAGE_ONBOARDED, '1')
      window.localStorage.setItem(STORAGE_NAME, deviceName.trim())
    } catch {
      // ignore
    }
    setOnboarded(true)
    const bridge = getNativeBridge()
    if (bridge) {
      bridge.requestPermissions()
      bridge.setState(deviceName.trim(), visibility, true, bringTogether)
      bridge.rescanPeers()
    }
  }

  const handleEnableWifi = () => getNativeBridge()?.openWifiPanel()
  const handleEnableBluetooth = () => getNativeBridge()?.enableBluetooth()

  const handleConnectByInput = (raw: string): boolean => {
    const bridge = getNativeBridge()
    if (bridge) {
      const peerId = bridge.connectByLink(raw)
      if (!peerId) return false
      setMode('send')
      return true
    }
    const trimmed = raw.trim()
    if (!trimmed.startsWith('wavedrop://') && !/^\d{1,3}(\.\d{1,3}){3}/.test(trimmed)) return false
    setPeers((prev) => [
      {
        id: `qr-${Date.now()}`,
        name: trimmed.replace('wavedrop://connect?ip=', '').split('&')[0],
        shortName: 'Direct',
        os: 'Android',
        trusted: true,
        route: 'QR · Direct',
        initials: 'QR',
        gradient: PEER_GRADIENTS[0],
        autoAccept: true,
      },
      ...prev,
    ])
    setMode('send')
    return true
  }

  const handlePickOrEditFiles = async () => {
    const bridge = getNativeBridge()
    if (bridge?.pickFiles) {
      const items = await bridge.pickFiles()
      if (Array.isArray(items) && items.length > 0) {
        const mapped: GalleryPhoto[] = items.map((item, idx) => ({
          id: `picked-${Date.now()}-${idx}`,
          title: item.name || `File ${idx + 1}`,
          sizeMb: typeof item.sizeMb === 'number' && item.sizeMb > 0 ? item.sizeMb : 1.0,
          date: 'Today',
          gradient: 'linear-gradient(135deg, #1E3A8A 0%, #3B6BFF 50%, #22D3EE 100%)',
          accent: '#60A5FA',
          motif: 'alpine',
          dataUrl: item.dataUrl || undefined,
        }))
        setGalleryPhotos((prev) => [...mapped, ...prev.filter((p) => !p.id.startsWith('picked-'))])
        setSelectedPhotoIds(mapped.map((m) => m.id))
      }
      return
    }
    setMode('gallery')
  }

  const startTransfer = (peer: PeerDevice, direction: 'sending' | 'receiving') => {
    setMenuOpen(false)
    setShareSheetOpen(false)
    setPulseKey((k) => k + 1)

    const bridge = getNativeBridge()
    if (bridge && direction === 'sending') {
      setConnectingPeerId(peer.id)
      bridge.sendToPeer(peer.id)
      return
    }

    setConnectingPeerId(peer.id)
    const sas = String(Math.floor(1000 + Math.random() * 9000)).split('').join(' ')
    window.setTimeout(
      () => {
        setConnectingPeerId(null)
        setTransfer({ direction, phase: 'connecting', peer, progress: 0, sasCode: sas })
      },
      direction === 'sending' ? 240 : 0
    )
  }

  const cancelOrCloseTransfer = () => {
    const bridge = getNativeBridge()
    if (bridge && transfer && (transfer.phase === 'connecting' || transfer.phase === 'transferring')) {
      bridge.cancelTransfer()
    }
    setTransfer(null)
  }

  const togglePhoto = (id: string) => {
    setSelectedPhotoIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleLaunchFromGallery = (directPeerId?: string) => {
    setShareSheetOpen(false)
    setMode('send')
    if (directPeerId) {
      const target = peers.find((p) => p.id === directPeerId)
      if (target) startTransfer(target, 'sending')
    }
  }

  const visibilitySubtitle =
    visibility === 'everyone'
      ? bringTogether
        ? 'Bring phones close together or keep this screen open to receive'
        : "You're visible to everyone nearby while this screen is on"
      : visibility === 'trusted'
        ? 'Only your trusted devices can find this phone'
        : 'Discovery is off. Switch visibility on in the menu'

  const activePreviewPhoto: GalleryPhoto = transfer?.previewDataUrl
    ? {
        id: 'incoming-preview',
        title: 'Incoming photo',
        sizeMb: 0,
        date: 'Today',
        gradient: 'linear-gradient(135deg, #1E3A8A 0%, #3B6BFF 100%)',
        accent: '#60A5FA',
        motif: 'alpine',
        dataUrl: transfer.previewDataUrl,
      }
    : (selectedPhotos[0] ?? galleryPhotos[0] ?? GALLERY_PHOTOS[0])

  return (
    <div className="min-h-screen flex flex-col items-center justify-center sm:px-4 sm:py-4 sm:gap-4 p-0">
      {/* Desktop preview bar (hidden on real mobile devices) */}
      <div className="hidden sm:flex flex-wrap items-center justify-center gap-3">
        <div className="flex items-center gap-2 pr-2">
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center shadow-sm"
            style={{ background: 'linear-gradient(135deg, #3B6BFF 0%, #22D3EE 100%)' }}
          >
            <WaveDropGlyph className="w-4 h-4 text-white" />
          </span>
          <span className="text-[15px] font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
            WaveDrop
          </span>
        </div>

        <div
          className="flex items-center gap-1 p-1 rounded-full border"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          {(
            [
              ['gallery', 'Gallery share'],
              ['receive', 'Receive'],
              ['send', 'Send'],
            ] as [AppMode, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setOnboarded(true)
                setTransfer(null)
                setShareSheetOpen(false)
                setMode(key)
              }}
              className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors"
              style={{
                background: onboarded && mode === key && !transfer ? 'var(--accent)' : 'transparent',
                color: onboarded && mode === key && !transfer ? '#FFFFFF' : 'var(--ink-muted)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setOnboarded((v) => !v)}
          className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer transition-colors hover:bg-[var(--surface-soft)]"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
        >
          {onboarded ? 'Preview setup' : 'Skip setup'}
        </button>

        <button
          type="button"
          onClick={() => {
            setOnboarded(true)
            setMode('receive')
            setPulseKey((k) => k + 1)
            setQrOpen(true)
          }}
          className="px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer transition-colors hover:bg-[var(--surface-soft)]"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
        >
          Show QR
        </button>
      </div>

      {/* Mobile Viewport */}
      <main
        className="relative w-full h-[100svh] sm:max-w-[390px] sm:h-[min(780px,calc(100svh-88px))] sm:min-h-[580px] sm:rounded-[46px] overflow-hidden sm:border-[6px] flex flex-col"
        style={{
          background: 'var(--phone-bg)',
          borderColor: darkMode ? '#1E293B' : '#FFFFFF',
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          boxShadow: darkMode
            ? '0 32px 80px rgba(0,0,0,0.65)'
            : '0 28px 70px rgba(15,23,42,0.16)',
        }}
      >
        <AuraBackground
          active={onboarded && visibility !== 'off' && (mode === 'receive' || !!transfer)}
          pulseKey={pulseKey}
          completeGlow={transfer?.phase === 'complete'}
          reduceMotion={reduceMotion}
          hidden={mode === 'gallery' && !transfer}
        />

        {/* Tap-to-Connect handshake toast */}
        <AnimatePresence>
          {tapBanner && (
            <motion.div
              key="tap-banner"
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              className="absolute top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full border shadow-lg flex items-center gap-2 whitespace-nowrap"
              style={{
                background: 'var(--surface)',
                borderColor: 'rgba(59,107,255,0.45)',
                color: 'var(--ink)',
              }}
            >
              <Radio className="w-3.5 h-3.5 text-[#3B6BFF]" />
              <span className="text-[12.5px] font-semibold">
                {tapBanner.via} · {tapBanner.peerName}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top bar with vertical three-dot menu */}
        {onboarded && (mode !== 'gallery' || transfer) ? (
          <TopBar
            deviceName={deviceName}
            visibility={visibility}
            darkMode={darkMode}
            menuOpen={menuOpen}
            onToggleMenu={() => setMenuOpen((o) => !o)}
            onCloseMenu={() => setMenuOpen(false)}
            onOpenPanel={(panel) => {
              if (panel === 'network') getNativeBridge()?.refreshNetwork()
              setActivePanel(panel)
            }}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
          />
        ) : null}

        {/* Active View Area */}
        <div className="relative flex-1 flex flex-col min-h-0">
          <AnimatePresence mode="wait">
            {!onboarded ? (
              <OnboardingView
                key="view-onboarding"
                deviceName={deviceName}
                networkStatus={networkStatus}
                isNativeAndroid={isNativeAndroid}
                onChangeDeviceName={setDeviceName}
                onEnableWifi={handleEnableWifi}
                onEnableBluetooth={handleEnableBluetooth}
                onComplete={completeOnboarding}
              />
            ) : transfer ? (
              <TransferCard
                key="transfer-active"
                direction={transfer.direction}
                phase={transfer.phase}
                peer={transfer.peer}
                photo={activePreviewPhoto}
                itemCount={transfer.itemCount ?? Math.max(selectedPhotos.length, 1)}
                progress={transfer.progress}
                sasCode={transfer.sasCode}
                errorMessage={transfer.errorMessage}
                reduceMotion={reduceMotion}
                onCancel={cancelOrCloseTransfer}
              />
            ) : mode === 'gallery' ? (
              <motion.div
                key="view-gallery"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="flex-1 min-h-0"
              >
                <GalleryView
                  photos={galleryPhotos}
                  selectedIds={selectedPhotoIds}
                  shareSheetOpen={shareSheetOpen}
                  peers={peers}
                  onToggleSelect={togglePhoto}
                  onOpenShareSheet={() => setShareSheetOpen(true)}
                  onCloseShareSheet={() => setShareSheetOpen(false)}
                  onLaunchWaveDrop={handleLaunchFromGallery}
                />
              </motion.div>
            ) : mode === 'receive' ? (
              <motion.section
                key="view-receive"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.22 }}
                className="relative z-10 flex-1 flex flex-col items-center justify-between px-6 pt-12 pb-24 text-center"
              >
                <div className="flex-1 flex flex-col items-center justify-center">
                  <h1 className="text-[24px] font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
                    {visibility === 'off' ? 'Hidden from nearby' : 'Ready to receive...'}
                  </h1>
                  <p
                    className="mt-2.5 text-[14px] leading-relaxed max-w-[265px]"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    {visibilitySubtitle}
                  </p>
                </div>

                {/* Live Nearby Devices directly inside Receive */}
                {visibility !== 'off' && peers.length > 0 && (
                  <div className="w-full space-y-2">
                    <div className="text-[12px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                      Nearby devices ({peers.length})
                    </div>
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      {peers.map((peer) => (
                        <motion.button
                          key={peer.id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => {
                            setMode('send')
                            if (selectedPhotos.length > 0) startTransfer(peer, 'sending')
                          }}
                          className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border shadow-sm cursor-pointer"
                          style={{
                            background: 'var(--surface)',
                            borderColor: 'var(--line)',
                            color: 'var(--ink)',
                          }}
                        >
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold"
                            style={{ background: peer.gradient }}
                          >
                            {peer.initials}
                          </span>
                          <span className="text-[12.5px] font-semibold truncate max-w-[120px]">
                            {peer.name}
                          </span>
                        </motion.button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.section>
            ) : (
              <motion.section
                key="view-send"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="relative z-10 flex-1 flex flex-col min-h-0"
              >
                <SendView
                  selectedPhotos={selectedPhotos}
                  peers={peers}
                  connectingPeerId={connectingPeerId}
                  isNativeAndroid={isNativeAndroid}
                  networkStatus={networkStatus}
                  onSelectPeer={(peer) => startTransfer(peer, 'sending')}
                  onEditSelection={handlePickOrEditFiles}
                  onOpenQr={() => {
                    getNativeBridge()?.refreshNetwork()
                    setQrOpen(true)
                  }}
                  onRescan={() => getNativeBridge()?.rescanPeers()}
                  onEnableWifi={handleEnableWifi}
                  onEnableBluetooth={handleEnableBluetooth}
                />
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Dual Pill Toggle: [ Receive | Send ] */}
        {onboarded && mode !== 'gallery' && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20">
            <div
              className="flex items-center p-1 rounded-full border shadow-lg"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--line)',
                boxShadow: darkMode
                  ? '0 14px 36px rgba(0,0,0,0.45)'
                  : '0 12px 30px rgba(15,23,42,0.12)',
              }}
            >
              {(
                [
                  { id: 'receive' as const, label: 'Receive', icon: ArrowDownToLine },
                  { id: 'send' as const, label: 'Send', icon: ArrowUpFromLine },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setTransfer(null)
                      setMode(tab.id)
                      if (tab.id === 'send') getNativeBridge()?.rescanPeers()
                    }}
                    className="relative flex items-center gap-2 px-6 py-2.5 rounded-full text-[13.5px] font-semibold cursor-pointer z-10 transition-colors"
                    style={{ color: active ? '#FFFFFF' : 'var(--ink-muted)' }}
                  >
                    {active && (
                      <motion.div
                        layoutId="wave-mode-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full -z-10"
                        style={{
                          background: 'linear-gradient(135deg, #3B6BFF 0%, #527CFF 100%)',
                          boxShadow: '0 6px 16px rgba(59,107,255,0.34)',
                        }}
                      />
                    )}
                    <Icon className="w-4 h-4" strokeWidth={2.2} />
                    <span>{tab.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Settings / Trusted Devices / Network Sheet */}
        <SettingsSheet
          panel={activePanel}
          deviceName={deviceName}
          visibility={visibility}
          autoRevert={autoRevert}
          bringTogether={bringTogether}
          darkMode={darkMode}
          reduceMotion={reduceMotion}
          peers={peers}
          networkStatus={networkStatus}
          onClose={() => setActivePanel(null)}
          onChangeDeviceName={setDeviceName}
          onChangeVisibility={setVisibility}
          onToggleAutoRevert={() => setAutoRevert((v) => !v)}
          onToggleBringTogether={() => setBringTogether((v) => !v)}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onToggleReduceMotion={() => setManualReduceMotion((r) => !r)}
          onToggleTrust={(id) =>
            setPeers((prev) =>
              prev.map((p) => (p.id === id ? { ...p, trusted: !p.trusted } : p))
            )
          }
        />

        {/* Real Scannable QR Code & Direct IP/Link Pairing Modal */}
        <QrConnectModal
          open={qrOpen}
          deviceName={deviceName}
          wifiIp={networkStatus?.wifiIp || ''}
          connectUrl={networkStatus?.connectUrl || ''}
          onClose={() => setQrOpen(false)}
          onOpenWifi={handleEnableWifi}
          onConnectByInput={handleConnectByInput}
        />
      </main>
    </div>
  )
}
