import { motion } from 'motion/react'
import { Check } from 'lucide-react'
import type { GalleryPhoto, PeerDevice } from '../data'
import { PhotoArt } from './PhotoArt'

interface TransferCardProps {
  direction: 'sending' | 'receiving'
  phase: 'connecting' | 'transferring' | 'complete'
  peer: PeerDevice
  photo: GalleryPhoto
  itemCount: number
  progress: number
  sasCode: string
  reduceMotion: boolean
  onCancel: () => void
}

export function TransferCard({
  direction,
  phase,
  peer,
  photo,
  itemCount,
  progress,
  sasCode,
  reduceMotion,
  onCancel,
}: TransferCardProps) {
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const strokeOffset = circumference * (1 - progress / 100)

  const statusLabel =
    phase === 'connecting'
      ? 'Connecting...'
      : phase === 'complete'
        ? direction === 'receiving'
          ? 'Saved to Gallery'
          : 'Sent'
        : direction === 'receiving'
          ? 'Receiving...'
          : 'Sending...'

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
      className="relative z-20 flex flex-col items-center justify-center flex-1 px-6 pb-16"
    >
      {/* Top remote peer pill */}
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-full mb-5 border text-[13px] font-semibold"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--line)',
          color: 'var(--ink)',
        }}
      >
        <span
          className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[9.5px] font-bold"
          style={{ background: peer.gradient }}
        >
          {peer.initials}
        </span>
        <span>{peer.name}</span>
      </div>

      {/* Blurred Full-Bleed Preview Card */}
      <motion.div
        className={`relative w-full max-w-[262px] aspect-[4/4.3] rounded-[30px] overflow-hidden shadow-2xl ${
          phase === 'connecting' && !reduceMotion ? 'glitch-connecting' : ''
        }`}
        style={{
          boxShadow:
            phase === 'complete'
              ? '0 24px 56px rgba(16,185,129,0.28)'
              : '0 24px 56px rgba(15,23,42,0.26)',
        }}
      >
        <PhotoArt
          photo={photo}
          blurred={phase !== 'complete'}
          className="w-full h-full transition-all duration-500"
        />

        {/* Soft dark scrim for legible white ring & text */}
        <div
          className="absolute inset-0 transition-colors duration-500"
          style={{
            background:
              phase === 'complete'
                ? 'linear-gradient(to top, rgba(6,78,59,0.72), rgba(15,23,42,0.18))'
                : 'rgba(10, 15, 28, 0.36)',
          }}
        />

        {/* Centered Ring & Status */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
          <div className="relative w-24 h-24 flex items-center justify-center">
            <svg viewBox="0 0 96 96" className="w-24 h-24 -rotate-90">
              <circle
                cx="48"
                cy="48"
                r={radius}
                stroke="rgba(255,255,255,0.24)"
                strokeWidth="6"
                fill="none"
              />
              <motion.circle
                cx="48"
                cy="48"
                r={radius}
                stroke={phase === 'complete' ? '#34D399' : '#60A5FA'}
                strokeWidth="6"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                animate={{ strokeDashoffset: phase === 'connecting' ? circumference * 0.72 : strokeOffset }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              {phase === 'complete' ? (
                <motion.div
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                  className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center shadow-md"
                >
                  <Check className="w-5 h-5 text-white" strokeWidth={3} />
                </motion.div>
              ) : (
                <span className="text-[17px] font-bold tabular-nums">
                  {phase === 'connecting' ? '···' : `${Math.round(progress)}%`}
                </span>
              )}
            </div>
          </div>

          <div className="text-center px-4">
            <div className="text-[17px] font-bold tracking-tight">{statusLabel}</div>
            <div className="text-[12px] text-white/80 mt-0.5 tabular-nums">
              {itemCount} {itemCount === 1 ? 'photo' : 'photos'} · {peer.route}
            </div>
          </div>

          {/* Cancel / Done pill button */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={onCancel}
            className="mt-1 px-6 py-2 rounded-full text-[13px] font-semibold cursor-pointer backdrop-blur-md"
            style={{
              background: phase === 'complete' ? '#10B981' : 'rgba(255,255,255,0.9)',
              color: phase === 'complete' ? '#FFFFFF' : '#0F172A',
            }}
          >
            {phase === 'complete' ? 'Done' : 'Cancel'}
          </motion.button>
        </div>
      </motion.div>

      {/* SAS code shown only for first-time untrusted peers */}
      {!peer.trusted && phase !== 'complete' && (
        <div
          className="mt-4 px-3.5 py-1.5 rounded-full text-[12px] font-semibold border tabular-nums"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--line)',
            color: 'var(--ink-muted)',
          }}
        >
          Match code <span style={{ color: 'var(--ink)' }}>{sasCode}</span>
        </div>
      )}
    </motion.div>
  )
}
