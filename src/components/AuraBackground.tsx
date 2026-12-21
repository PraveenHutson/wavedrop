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
    ? 'radial-gradient(circle, rgba(16,185,129,0.58) 0%, rgba(52,211,153,0.28) 42%, rgba(52,211,153,0) 72%)'
    : 'radial-gradient(circle, var(--aura-core) 0%, var(--aura-mid) 40%, rgba(96,178,255,0) 72%)'

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Breathing ambient radial blue aura — GPU transform & opacity only */}
      <motion.div
        className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] rounded-full"
        style={{ background: auraGradient }}
        animate={
          reduceMotion
            ? { scale: 1, opacity: active ? 0.72 : 0.45 }
            : active
              ? { scale: [0.92, 1.09, 0.92], opacity: [0.6, 0.9, 0.6] }
              : { scale: [0.96, 1.02, 0.96], opacity: [0.22, 0.3, 0.22] }
        }
        transition={
          reduceMotion
            ? { duration: 0.2 }
            : { duration: active ? 3.4 : 4.8, repeat: Infinity, ease: 'easeInOut' }
        }
      />

      {/* AirDrop / Quick Share connecting shockwave pulse */}
      <AnimatePresence>
        {pulseKey > 0 && !reduceMotion && (
          <motion.div key={pulseKey} className="absolute inset-0">
            <motion.div
              className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[140px] h-[140px] rounded-full border-2 border-[#3B6BFF]"
              initial={{ scale: 0.6, opacity: 0.85 }}
              animate={{ scale: 3.1, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
            />
            <motion.div
              className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[140px] h-[140px] rounded-full border border-cyan-400"
              initial={{ scale: 0.45, opacity: 0.9 }}
              animate={{ scale: 2.55, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.62, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
