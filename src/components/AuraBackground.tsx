import { motion, AnimatePresence } from 'motion/react'

interface AuraBackgroundProps {
  active: boolean
  pulseKey: number
  completeGlow: boolean
  reduceMotion: boolean
  hidden?: boolean
}

export function AuraBackground({
  active,
  pulseKey,
  completeGlow,
  reduceMotion,
  hidden = false,
}: AuraBackgroundProps) {
  if (hidden) return null

  const auraGradient = completeGlow
    ? 'radial-gradient(circle, rgba(16,185,129,0.52) 0%, rgba(52,211,153,0.22) 45%, rgba(52,211,153,0) 72%)'
    : 'radial-gradient(circle, var(--aura-core) 0%, var(--aura-mid) 42%, rgba(96,178,255,0) 72%)'

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Static composited radial aura — smooth CSS keyframe with zero WebView tile flicker */}
      <div
        className={`absolute left-1/2 top-[44%] w-[360px] h-[360px] rounded-full ${
          !reduceMotion && active ? 'aura-breathe' : ''
        }`}
        style={{
          background: auraGradient,
          transform: 'translate3d(-50%, -50%, 0)',
          opacity: active ? 0.8 : 0.3,
          willChange: 'transform, opacity',
        }}
      />

      {/* One-shot AirDrop connecting shockwave pulse */}
      <AnimatePresence>
        {pulseKey > 0 && !reduceMotion && (
          <motion.div key={pulseKey} className="absolute inset-0">
            <motion.div
              className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[140px] h-[140px] rounded-full border-2 border-[#3B6BFF]"
              initial={{ scale: 0.6, opacity: 0.85 }}
              animate={{ scale: 2.8, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.68, ease: [0.16, 1, 0.3, 1] }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
