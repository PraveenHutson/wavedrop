import { motion } from 'motion/react'
import { Wifi, Bluetooth, Check, Smartphone } from 'lucide-react'
import { WaveDropGlyph } from './GalleryView'
import type { NetworkStatus } from './SettingsSheet'

interface OnboardingViewProps {
  deviceName: string
  networkStatus: NetworkStatus | null
  isNativeAndroid: boolean
  onChangeDeviceName: (name: string) => void
  onEnableWifi: () => void
  onEnableBluetooth: () => void
  onComplete: () => void
}

export function OnboardingView({
  deviceName,
  networkStatus,
  isNativeAndroid,
  onChangeDeviceName,
  onEnableWifi,
  onEnableBluetooth,
  onComplete,
}: OnboardingViewProps) {
  const wifiOn = Boolean(networkStatus?.wifiEnabled || networkStatus?.wifiReady)
  const btOn = Boolean(networkStatus?.btEnabled)
  const canContinue = deviceName.trim().length > 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
      className="relative z-20 flex-1 flex flex-col justify-between px-6 pt-12 pb-8 overflow-y-auto phone-scroll"
    >
      <div className="space-y-6">
        {/* Brand mark & greeting */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div
            className="w-16 h-16 rounded-[20px] flex items-center justify-center shadow-lg"
            style={{
              background: 'linear-gradient(135deg, #3B6BFF 0%, #22D3EE 100%)',
              boxShadow: '0 14px 32px rgba(59,107,255,0.34)',
            }}
          >
            <WaveDropGlyph className="w-9 h-9 text-white" />
          </div>
          <div className="space-y-1">
            <h1 className="text-[24px] font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
              Set up WaveDrop
            </h1>
            <p className="text-[13.5px] leading-relaxed max-w-[270px]" style={{ color: 'var(--ink-muted)' }}>
              Name this phone so nearby devices recognize you, then turn on Wi-Fi or Bluetooth.
            </p>
          </div>
        </div>

        {/* Device name input */}
        <label className="block space-y-2">
          <span className="text-[12.5px] font-semibold px-1" style={{ color: 'var(--ink-muted)' }}>
            Name of this phone
          </span>
          <div
            className="flex items-center gap-3 px-4 py-3.5 rounded-2xl border"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--line)',
            }}
          >
            <Smartphone className="w-4.5 h-4.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <input
              type="text"
              value={deviceName}
              placeholder="e.g. Praveen's Pixel"
              onChange={(e) => onChangeDeviceName(e.target.value)}
              maxLength={32}
              className="w-full bg-transparent text-[15px] font-semibold focus:outline-none"
              style={{ color: 'var(--ink)' }}
            />
          </div>
        </label>

        {/* Real Wi-Fi & Bluetooth toggles */}
        <div className="space-y-2.5">
          <span className="text-[12.5px] font-semibold px-1 block" style={{ color: 'var(--ink-muted)' }}>
            Turn on to send and receive
          </span>

          <RadioCard
            icon={<Wifi className="w-5 h-5" />}
            title="Wi-Fi"
            subtitle={
              wifiOn
                ? networkStatus?.wifiIp
                  ? `Connected · ${networkStatus.wifiIp}`
                  : 'Ready for fast local transfer'
                : 'Required for full-speed transfers'
            }
            active={wifiOn}
            actionLabel={wifiOn ? 'On' : isNativeAndroid ? 'Turn on' : 'Ready'}
            onClick={onEnableWifi}
          />

          <RadioCard
            icon={<Bluetooth className="w-5 h-5" />}
            title="Bluetooth"
            subtitle={btOn ? 'Ready to spot nearby phones' : 'Helps discover devices nearby'}
            active={btOn}
            actionLabel={btOn ? 'On' : isNativeAndroid ? 'Turn on' : 'Ready'}
            onClick={onEnableBluetooth}
          />
        </div>
      </div>

      {/* Continue CTA */}
      <div className="pt-6 space-y-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          disabled={!canContinue}
          onClick={onComplete}
          className="w-full py-3.5 rounded-full text-[15px] font-semibold text-white cursor-pointer disabled:opacity-45 shadow-lg"
          style={{
            background: 'linear-gradient(135deg, #3B6BFF 0%, #527CFF 100%)',
            boxShadow: '0 10px 26px rgba(59,107,255,0.34)',
          }}
        >
          Continue
        </motion.button>
        <p className="text-center text-[11.5px]" style={{ color: 'var(--ink-muted)' }}>
          You can change your name anytime in the top-right ⋮ menu.
        </p>
      </div>
    </motion.div>
  )
}

function RadioCard({
  icon,
  title,
  subtitle,
  active,
  actionLabel,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  active: boolean
  actionLabel: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left cursor-pointer transition-colors hover:bg-[var(--surface-soft)]"
      style={{
        background: 'var(--surface)',
        borderColor: active ? 'rgba(16,185,129,0.45)' : 'var(--line)',
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{
            background: active ? 'rgba(16,185,129,0.14)' : 'var(--accent-soft)',
            color: active ? '#10B981' : 'var(--accent)',
          }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-[14px] font-semibold" style={{ color: 'var(--ink)' }}>
            {title}
          </div>
          <div className="text-[12px] truncate" style={{ color: 'var(--ink-muted)' }}>
            {subtitle}
          </div>
        </div>
      </div>

      <span
        className="px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 flex items-center gap-1"
        style={{
          background: active ? 'rgba(16,185,129,0.14)' : 'var(--accent)',
          color: active ? '#10B981' : '#FFFFFF',
        }}
      >
        {active && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
        <span>{actionLabel}</span>
      </span>
    </button>
  )
}
