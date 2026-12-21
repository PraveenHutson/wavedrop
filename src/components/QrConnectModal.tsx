import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import QRCode from 'qrcode'
import { X, Copy, Check, Wifi, Link2 } from 'lucide-react'

interface QrConnectModalProps {
  open: boolean
  deviceName: string
  wifiIp: string
  connectUrl: string
  onClose: () => void
  onOpenWifi: () => void
  onConnectByInput: (input: string) => boolean
}

export function QrConnectModal({
  open,
  deviceName,
  wifiIp,
  connectUrl,
  onClose,
  onOpenWifi,
  onConnectByInput,
}: QrConnectModalProps) {
  const [tab, setTab] = useState<'show' | 'join'>('show')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [joinInput, setJoinInput] = useState('')
  const [joinError, setJoinError] = useState('')

  const payload =
    connectUrl ||
    (wifiIp
      ? `wavedrop://connect?ip=${wifiIp}&port=45455&name=${encodeURIComponent(deviceName)}`
      : `wavedrop://pair?name=${encodeURIComponent(deviceName)}`)

  useEffect(() => {
    if (!open || tab !== 'show') return
    let active = true
    QRCode.toDataURL(payload, {
      width: 280,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [open, tab, payload])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payload)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const handleJoin = () => {
    const ok = onConnectByInput(joinInput)
    if (ok) {
      setJoinError('')
      setJoinInput('')
      onClose()
    } else {
      setJoinError('Enter a valid IP (e.g. 192.168.1.42) or wavedrop:// link')
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="qr-bg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] z-40"
          />
          <motion.div
            key="qr-card"
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="absolute left-5 right-5 top-1/2 -translate-y-1/2 z-50 rounded-3xl p-5 border"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--line)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.32)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[15.5px] font-bold" style={{ color: 'var(--ink)' }}>
                Connect via QR
              </span>
              <button
                type="button"
                aria-label="Close QR modal"
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'var(--surface-soft)', color: 'var(--ink-muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented switch: Show my QR | Join by IP/link */}
            <div
              className="grid grid-cols-2 p-1 rounded-full mb-4"
              style={{ background: 'var(--surface-soft)' }}
            >
              {[
                ['show', 'My QR code'],
                ['join', 'Enter IP / link'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id as 'show' | 'join')}
                  className="py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors"
                  style={{
                    background: tab === id ? 'var(--accent)' : 'transparent',
                    color: tab === id ? '#FFFFFF' : 'var(--ink-muted)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'show' ? (
              <div className="flex flex-col items-center text-center">
                <div className="w-48 h-48 rounded-2xl bg-white p-2 flex items-center justify-center shadow-sm mb-3">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="WaveDrop QR code" className="w-full h-full rounded-xl" />
                  ) : (
                    <span className="text-[12px] text-slate-500">Generating QR...</span>
                  )}
                </div>

                {wifiIp ? (
                  <div className="text-[12.5px] font-semibold tabular-nums mb-1" style={{ color: 'var(--ink)' }}>
                    IP: {wifiIp}:45455
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenWifi}
                    className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Wifi className="w-3.5 h-3.5" />
                    <span>Connect to Wi-Fi for direct transfer</span>
                  </button>
                )}

                <p className="text-[11.5px] mb-3" style={{ color: 'var(--ink-muted)' }}>
                  Scan this QR or copy the link to connect directly when routers block discovery.
                </p>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="w-full py-2.5 rounded-full text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  style={{ background: 'var(--surface-soft)', color: 'var(--ink)' }}
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-500" />
                      <span>Copied link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy connect link</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[12.5px]" style={{ color: 'var(--ink-muted)' }}>
                  Enter the other phone's IP address or paste their <code className="font-semibold">wavedrop://</code> link.
                </p>
                <div
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border"
                  style={{ background: 'var(--surface-soft)', borderColor: 'var(--line)' }}
                >
                  <Link2 className="w-4 h-4 shrink-0" style={{ color: 'var(--ink-muted)' }} />
                  <input
                    type="text"
                    value={joinInput}
                    placeholder="192.168.1.42 or wavedrop://..."
                    onChange={(e) => {
                      setJoinInput(e.target.value)
                      if (joinError) setJoinError('')
                    }}
                    className="w-full bg-transparent text-[13.5px] focus:outline-none"
                    style={{ color: 'var(--ink)' }}
                  />
                </div>
                {joinError && <p className="text-[11.5px] text-rose-500">{joinError}</p>}
                <button
                  type="button"
                  onClick={handleJoin}
                  className="w-full py-2.5 rounded-full text-[13.5px] font-semibold text-white cursor-pointer"
                  style={{ background: 'var(--accent)' }}
                >
                  Add &amp; connect
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
