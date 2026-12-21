import { motion, AnimatePresence } from 'motion/react'
import { X, ShieldCheck, CheckCircle2 } from 'lucide-react'
import type { MenuPanel, PeerDevice, VisibilityMode } from '../data'

export interface NetworkStatus {
  wifiIp: string
  wifiEnabled?: boolean
  wifiReady: boolean
  btEnabled?: boolean
  mdnsActive: boolean
  bleActive: boolean
  serverReady: boolean
  hasNfc?: boolean
  nfcEnabled?: boolean
  bringTogether?: boolean
  modelName?: string
  connectUrl?: string
}

interface SettingsSheetProps {
  panel: MenuPanel
  deviceName: string
  visibility: VisibilityMode
  autoRevert: boolean
  bringTogether: boolean
  darkMode: boolean
  reduceMotion: boolean
  peers: PeerDevice[]
  networkStatus: NetworkStatus | null
  onClose: () => void
  onChangeDeviceName: (name: string) => void
  onChangeVisibility: (mode: VisibilityMode) => void
  onToggleAutoRevert: () => void
  onToggleBringTogether: () => void
  onToggleDarkMode: () => void
  onToggleReduceMotion: () => void
  onToggleTrust: (id: string) => void
}

export function SettingsSheet({
  panel,
  deviceName,
  visibility,
  autoRevert,
  bringTogether,
  darkMode,
  reduceMotion,
  peers,
  networkStatus,
  onClose,
  onChangeDeviceName,
  onChangeVisibility,
  onToggleAutoRevert,
  onToggleBringTogether,
  onToggleDarkMode,
  onToggleReduceMotion,
  onToggleTrust,
}: SettingsSheetProps) {
  const title =
    panel === 'settings'
      ? 'Settings'
      : panel === 'trusted'
        ? 'Trusted devices'
        : 'Network status'

  return (
    <AnimatePresence>
      {panel && (
        <>
          <motion.div
            key="sh-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px] z-40"
          />
          <motion.div
            key="sh-body"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="absolute left-0 right-0 bottom-0 max-h-[82%] z-50 rounded-t-[28px] border-t flex flex-col overflow-hidden"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--line)',
              boxShadow: '0 -12px 44px rgba(0,0,0,0.2)',
            }}
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b" style={{ borderColor: 'var(--line)' }}>
              <h3 className="text-[17px] font-bold" style={{ color: 'var(--ink)' }}>
                {title}
              </h3>
              <button
                type="button"
                aria-label="Close panel"
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--surface-soft)', color: 'var(--ink-muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="phone-scroll overflow-y-auto p-5 space-y-4">
              {panel === 'settings' && (
                <>
                  <label className="block space-y-1.5">
                    <span className="text-[12.5px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                      Device name
                    </span>
                    <input
                      type="text"
                      value={deviceName}
                      onChange={(e) => onChangeDeviceName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border text-[14px] font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                      style={{
                        background: 'var(--surface-soft)',
                        borderColor: 'var(--line)',
                        color: 'var(--ink)',
                      }}
                    />
                  </label>

                  <div className="space-y-2">
                    <span className="text-[12.5px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                      Who can see you
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['everyone', 'Everyone'],
                          ['trusted', 'Trusted'],
                          ['off', 'Off'],
                        ] as [VisibilityMode, string][]
                      ).map(([mode, label]) => {
                        const active = visibility === mode
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onChangeVisibility(mode)}
                            className="py-2 rounded-xl text-[12.5px] font-semibold border cursor-pointer transition-colors"
                            style={{
                              background: active ? 'var(--accent)' : 'var(--surface-soft)',
                              borderColor: active ? 'var(--accent)' : 'var(--line)',
                              color: active ? '#FFFFFF' : 'var(--ink)',
                            }}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <ToggleRow
                    title="Bring devices together"
                    desc="Tap phones via NFC or hold close via Bluetooth to connect"
                    checked={bringTogether}
                    onChange={onToggleBringTogether}
                  />
                  <ToggleRow
                    title="Auto-revert after 10 min"
                    desc="Switch back from Everyone to Trusted"
                    checked={autoRevert}
                    onChange={onToggleAutoRevert}
                  />
                  <ToggleRow
                    title="Dark appearance"
                    desc="Switch between frosted Light and obsidian Dark"
                    checked={darkMode}
                    onChange={onToggleDarkMode}
                  />
                  <ToggleRow
                    title="Reduce motion"
                    desc="Tone down aura pulse and glitch shimmer"
                    checked={reduceMotion}
                    onChange={onToggleReduceMotion}
                  />
                </>
              )}

              {panel === 'trusted' && (
                <div className="space-y-2.5">
                  <p className="text-[12.5px]" style={{ color: 'var(--ink-muted)' }}>
                    Trusted devices connect directly using verified Ed25519 keys without asking each time.
                  </p>
                  {peers.map((peer) => (
                    <div
                      key={peer.id}
                      className="flex items-center justify-between p-3 rounded-2xl border"
                      style={{
                        background: 'var(--surface-soft)',
                        borderColor: 'var(--line)',
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center text-white text-[12.5px] font-bold"
                          style={{ background: peer.gradient }}
                        >
                          {peer.initials}
                        </div>
                        <div>
                          <div className="text-[13.5px] font-semibold" style={{ color: 'var(--ink)' }}>
                            {peer.name}
                          </div>
                          <div className="text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
                            {peer.os}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleTrust(peer.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer"
                        style={{
                          background: peer.trusted ? 'rgba(139,92,246,0.16)' : 'var(--surface)',
                          color: peer.trusted ? '#8B5CF6' : 'var(--ink-muted)',
                        }}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{peer.trusted ? 'Trusted' : 'Trust'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {panel === 'network' && (
                <div className="space-y-2.5">
                  {[
                    {
                      name: networkStatus?.wifiIp
                        ? `Wi-Fi IP (${networkStatus.wifiIp})`
                        : 'Wi-Fi discovery (UDP + LAN)',
                      status: networkStatus ? (networkStatus.wifiReady ? 'Active' : 'No Wi-Fi') : 'Active',
                      ok: networkStatus ? networkStatus.wifiReady : true,
                    },
                    {
                      name: 'mDNS / Bonjour (_wavedrop._tcp)',
                      status: networkStatus ? (networkStatus.mdnsActive ? 'Running' : 'Idle') : 'Running',
                      ok: networkStatus ? networkStatus.mdnsActive : true,
                    },
                    {
                      name: 'Bluetooth LE proximity scan',
                      status: networkStatus ? (networkStatus.bleActive ? 'Scanning' : 'Permission off') : 'Standby',
                      ok: networkStatus ? networkStatus.bleActive : true,
                    },
                    {
                      name: 'Tap-to-connect (NFC HCE)',
                      status: networkStatus
                        ? networkStatus.hasNfc
                          ? networkStatus.nfcEnabled
                            ? 'Ready'
                            : 'NFC off'
                          : 'No NFC'
                        : 'Ready',
                      ok: networkStatus ? Boolean(networkStatus.nfcEnabled) : true,
                    },
                    {
                      name: 'Direct receive server (port 45455)',
                      status: networkStatus ? (networkStatus.serverReady ? 'Ready' : 'Stopped') : 'Ready',
                      ok: networkStatus ? networkStatus.serverReady : true,
                    },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between p-3.5 rounded-2xl border"
                      style={{
                        background: 'var(--surface-soft)',
                        borderColor: 'var(--line)',
                      }}
                    >
                      <span className="text-[13.5px] font-medium" style={{ color: 'var(--ink)' }}>
                        {item.name}
                      </span>
                      <span
                        className={`flex items-center gap-1.5 text-[12px] font-semibold ${
                          item.ok ? 'text-emerald-500' : 'text-amber-500'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string
  desc: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className="w-full flex items-center justify-between gap-3 py-2 text-left cursor-pointer"
    >
      <div>
        <div className="text-[14px] font-semibold" style={{ color: 'var(--ink)' }}>
          {title}
        </div>
        <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
          {desc}
        </div>
      </div>
      <div
        className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center"
        style={{ background: checked ? 'var(--accent)' : 'var(--surface-soft)' }}
      >
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 520, damping: 32 }}
          className="w-5 h-5 rounded-full bg-white shadow-sm"
          style={{ marginLeft: checked ? 'auto' : 0 }}
        />
      </div>
    </button>
  )
}
