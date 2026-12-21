import { motion, AnimatePresence } from 'motion/react'
import { Check, Share2, Mail, MessageSquare, FileText, X } from 'lucide-react'
import type { GalleryPhoto, PeerDevice } from '../data'
import { PhotoArt } from './PhotoArt'

interface GalleryViewProps {
  photos: GalleryPhoto[]
  selectedIds: string[]
  shareSheetOpen: boolean
  peers: PeerDevice[]
  onToggleSelect: (id: string) => void
  onOpenShareSheet: () => void
  onCloseShareSheet: () => void
  onLaunchWaveDrop: (directPeerId?: string) => void
}

export function GalleryView({
  photos,
  selectedIds,
  shareSheetOpen,
  peers,
  onToggleSelect,
  onOpenShareSheet,
  onCloseShareSheet,
  onLaunchWaveDrop,
}: GalleryViewProps) {
  const totalMb = photos
    .filter((p) => selectedIds.includes(p.id))
    .reduce((sum, p) => sum + p.sizeMb, 0)

  const today = photos.filter((p) => p.date === 'Today')
  const yesterday = photos.filter((p) => p.date === 'Yesterday')

  return (
    <div className="relative flex flex-col h-full">
      {/* Gallery Header */}
      <div className="flex items-center justify-between px-5 pt-4 pb-3">
        <div>
          <h2 className="text-[20px] font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
            {selectedIds.length > 0 ? `${selectedIds.length} selected` : 'Gallery'}
          </h2>
          <p className="text-[12.5px]" style={{ color: 'var(--ink-muted)' }}>
            Tap photos, then Share to find WaveDrop
          </p>
        </div>
      </div>

      {/* Photo Grid */}
      <div className="phone-scroll flex-1 overflow-y-auto px-4 pb-24 space-y-5">
        {[{ label: 'Today', items: today }, { label: 'Yesterday', items: yesterday }].map(
          (group) => (
            <div key={group.label} className="space-y-2">
              <div
                className="text-[12.5px] font-semibold px-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                {group.label}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {group.items.map((photo) => {
                  const isSelected = selectedIds.includes(photo.id)
                  return (
                    <motion.button
                      key={photo.id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => onToggleSelect(photo.id)}
                      className="relative aspect-square rounded-2xl overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <PhotoArt photo={photo} className="w-full h-full" />
                      <div
                        className={`absolute inset-0 transition-opacity ${
                          isSelected ? 'bg-[#3B6BFF]/22' : 'bg-transparent'
                        }`}
                      />
                      <span
                        className="absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center border-2 transition-colors"
                        style={{
                          background: isSelected ? '#3B6BFF' : 'rgba(15,23,42,0.28)',
                          borderColor: isSelected ? '#3B6BFF' : 'rgba(255,255,255,0.85)',
                        }}
                      >
                        {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                      </span>
                    </motion.button>
                  )
                })}
              </div>
            </div>
          )
        )}
      </div>

      {/* Gallery bottom Share action */}
      <div className="absolute bottom-5 left-5 right-5 z-10">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          disabled={selectedIds.length === 0}
          onClick={onOpenShareSheet}
          className="w-full py-3.5 rounded-full font-semibold text-[14.5px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 shadow-lg"
          style={{
            background: '#3B6BFF',
            color: '#FFFFFF',
            boxShadow: '0 10px 26px rgba(59,107,255,0.34)',
          }}
        >
          <Share2 className="w-4 h-4" strokeWidth={2.2} />
          <span>
            Share {selectedIds.length} {selectedIds.length === 1 ? 'photo' : 'photos'}
          </span>
        </motion.button>
      </div>

      {/* Native OS Share Sheet overlay showing WaveDrop */}
      <AnimatePresence>
        {shareSheetOpen && (
          <>
            <motion.div
              key="ss-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseShareSheet}
              className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px] z-30"
            />
            <motion.div
              key="ss-sheet"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="absolute left-0 right-0 bottom-0 z-40 rounded-t-[28px] p-5 border-t"
              style={{
                background: 'var(--surface)',
                borderColor: 'var(--line)',
                boxShadow: '0 -12px 40px rgba(0,0,0,0.18)',
              }}
            >
              <div className="flex items-start justify-between mb-4">
                <div>
                  <div className="text-[16px] font-bold" style={{ color: 'var(--ink)' }}>
                    {selectedIds.length} {selectedIds.length === 1 ? 'item' : 'items'}
                  </div>
                  <div className="text-[12.5px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                    {totalMb.toFixed(1)} MB · Share via
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close share sheet"
                  onClick={onCloseShareSheet}
                  className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                  style={{ background: 'var(--surface-soft)', color: 'var(--ink-muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Direct Share quick bubbles (Android/iOS style) */}
              <div className="mb-4">
                <div className="text-[11.5px] font-medium mb-2.5" style={{ color: 'var(--ink-muted)' }}>
                  Direct share via WaveDrop
                </div>
                <div className="flex items-center gap-3 overflow-x-auto phone-scroll pb-1">
                  {peers.slice(0, 3).map((peer) => (
                    <motion.button
                      key={peer.id}
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      onClick={() => onLaunchWaveDrop(peer.id)}
                      className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <div className="relative">
                        <div
                          className="w-12 h-12 rounded-full flex items-center justify-center text-white text-[13px] font-bold"
                          style={{ background: peer.gradient }}
                        >
                          {peer.initials}
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#3B6BFF] border-2 border-[var(--surface)] flex items-center justify-center">
                          <WaveDropGlyph className="w-2.5 h-2.5 text-white" />
                        </span>
                      </div>
                      <span className="text-[11.5px] font-medium" style={{ color: 'var(--ink)' }}>
                        {peer.shortName}
                      </span>
                    </motion.button>
                  ))}
                </div>
              </div>

              <div className="h-px mb-4" style={{ background: 'var(--line)' }} />

              {/* App Row with WaveDrop highlighted */}
              <div className="grid grid-cols-4 gap-3 text-center">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.93 }}
                  onClick={() => onLaunchWaveDrop()}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center shadow-md ring-2 ring-[#3B6BFF]/35"
                    style={{
                      background: 'linear-gradient(135deg, #3B6BFF 0%, #22D3EE 100%)',
                    }}
                  >
                    <WaveDropGlyph className="w-7 h-7 text-white" />
                  </div>
                  <span className="text-[11.5px] font-semibold" style={{ color: 'var(--accent)' }}>
                    WaveDrop
                  </span>
                </motion.button>

                <ShareAppTile icon={<Mail className="w-6 h-6" />} label="Mail" color="#EF4444" />
                <ShareAppTile
                  icon={<MessageSquare className="w-6 h-6" />}
                  label="Messages"
                  color="#10B981"
                />
                <ShareAppTile icon={<FileText className="w-6 h-6" />} label="Notes" color="#F59E0B" />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function ShareAppTile({
  icon,
  label,
  color,
}: {
  icon: React.ReactNode
  label: string
  color: string
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 opacity-60">
      <div
        className="w-14 h-14 rounded-2xl flex items-center justify-center text-white"
        style={{ backgroundColor: color }}
      >
        {icon}
      </div>
      <span className="text-[11.5px] font-medium" style={{ color: 'var(--ink-muted)' }}>
        {label}
      </span>
    </div>
  )
}

export function WaveDropGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M5 15.5C7.1 11.4 9.7 9.6 12 9.6C14.3 9.6 16.9 11.4 19 15.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity="0.6"
      />
      <path
        d="M12 4.5C12 4.5 8.5 9.2 8.5 11.9C8.5 13.8 10.1 15.4 12 15.4C13.9 15.4 15.5 13.8 15.5 11.9C15.5 9.2 12 4.5 12 4.5Z"
        fill="currentColor"
      />
    </svg>
  )
}
