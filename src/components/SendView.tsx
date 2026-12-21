import { motion } from 'motion/react'
import { QrCode, Smartphone, Laptop, Monitor, Plus } from 'lucide-react'
import type { GalleryPhoto, OSType, PeerDevice } from '../data'
import { PhotoArt } from './PhotoArt'

interface SendViewProps {
  selectedPhotos: GalleryPhoto[]
  peers: PeerDevice[]
  connectingPeerId: string | null
  onSelectPeer: (peer: PeerDevice) => void
  onEditSelection: () => void
  onOpenQr: () => void
}

function OSIcon({ os }: { os: OSType }) {
  if (os === 'macOS') return <Laptop className="w-2.5 h-2.5 text-white" />
  if (os === 'Windows') return <Monitor className="w-2.5 h-2.5 text-white" />
  return <Smartphone className="w-2.5 h-2.5 text-white" />
}

export function SendView({
  selectedPhotos,
  peers,
  connectingPeerId,
  onSelectPeer,
  onEditSelection,
  onOpenQr,
}: SendViewProps) {
  const totalMb = selectedPhotos.reduce((sum, p) => sum + p.sizeMb, 0)
  const leadPhoto = selectedPhotos[0]

  return (
    <div className="phone-scroll flex-1 overflow-y-auto px-5 pt-2 pb-24 space-y-4">
      {/* Compact Selected File Preview Card */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="flex items-center gap-3 p-2.5 rounded-2xl border"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--line)',
        }}
      >
        {leadPhoto ? (
          <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0">
            <PhotoArt photo={leadPhoto} className="w-full h-full" />
            {selectedPhotos.length > 1 && (
              <span className="absolute bottom-0.5 right-0.5 px-1.5 py-0.2 rounded-md bg-slate-950/75 text-white text-[10px] font-bold">
                +{selectedPhotos.length - 1}
              </span>
            )}
          </div>
        ) : (
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--surface-soft)', color: 'var(--ink-muted)' }}
          >
            <Plus className="w-5 h-5" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-semibold truncate" style={{ color: 'var(--ink)' }}>
            {selectedPhotos.length > 0
              ? `${selectedPhotos.length} ${selectedPhotos.length === 1 ? 'photo' : 'photos'}`
              : 'No photos selected'}
          </div>
          <div className="text-[12px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
            {selectedPhotos.length > 0
              ? `${totalMb.toFixed(1)} MB ready`
              : 'Pick items from Gallery'}
          </div>
        </div>
        <button
          type="button"
          onClick={onEditSelection}
          className="px-3 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer"
          style={{
            background: 'var(--surface-soft)',
            color: 'var(--ink)',
          }}
        >
          Edit
        </button>
      </motion.div>

      {/* Nearby Devices Card */}
      <div
        className="rounded-3xl p-4 border"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--line)',
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-[14px] font-semibold" style={{ color: 'var(--ink)' }}>
            Share to devices nearby
          </h3>
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={onOpenQr}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QR or link</span>
          </motion.button>
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          {peers.map((peer) => {
            const isConnecting = connectingPeerId === peer.id
            return (
              <motion.button
                key={peer.id}
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onSelectPeer(peer)}
                className={`flex flex-col items-center gap-2 py-3.5 px-2 rounded-2xl cursor-pointer transition-colors hover:bg-[var(--surface-soft)] ${
                  isConnecting ? 'glitch-connecting ring-2 ring-[#3B6BFF]' : ''
                }`}
              >
                <div className="relative">
                  <div
                    className="w-14 h-14 rounded-full flex items-center justify-center text-white text-[16px] font-bold shadow-sm"
                    style={{ background: peer.gradient }}
                  >
                    {peer.initials}
                  </div>
                  <span
                    className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center border-2"
                    style={{
                      background: peer.trusted ? '#8B5CF6' : '#0F172A',
                      borderColor: 'var(--surface)',
                    }}
                    title={peer.os}
                  >
                    <OSIcon os={peer.os} />
                  </span>
                </div>
                <div className="text-center leading-tight">
                  <div className="text-[13px] font-semibold" style={{ color: 'var(--ink)' }}>
                    {peer.name}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                    {peer.os} · {peer.trusted ? 'Trusted' : 'Nearby'}
                  </div>
                </div>
              </motion.button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={onOpenQr}
          className="w-full mt-4 pt-3 border-t text-[12px] font-medium underline underline-offset-4 cursor-pointer"
          style={{ borderColor: 'var(--line)', color: 'var(--ink-muted)' }}
        >
          Can't find the device you're looking for?
        </button>
      </div>
    </div>
  )
}
