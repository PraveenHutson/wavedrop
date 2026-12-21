import type { GalleryPhoto } from '../data'

interface PhotoArtProps {
  photo: GalleryPhoto
  className?: string
  blurred?: boolean
}

export function PhotoArt({ photo, className = '', blurred = false }: PhotoArtProps) {
  if (photo.dataUrl) {
    return (
      <div className={`relative overflow-hidden select-none bg-slate-900 ${className}`}>
        <img
          src={photo.dataUrl}
          alt={photo.title}
          draggable={false}
          className={`w-full h-full object-cover ${blurred ? 'scale-125 blur-2xl opacity-90' : ''}`}
        />
      </div>
    )
  }

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{ background: photo.gradient }}
    >
      <div
        className={`absolute inset-0 ${blurred ? 'scale-125 blur-2xl opacity-90' : ''}`}
      >
        {photo.motif === 'sunset' && (
          <svg viewBox="0 0 200 200" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <circle cx="104" cy="116" r="34" fill="#FEF08A" opacity="0.88" />
            <path d="M0 132 Q55 122 100 132 T200 128 V200 H0 Z" fill="#1E1B4B" opacity="0.65" />
            <path d="M0 154 Q60 144 120 156 T200 150 V200 H0 Z" fill="#0F172A" opacity="0.72" />
            <rect x="76" y="138" width="56" height="4" rx="2" fill="#FDE68A" opacity="0.45" />
            <rect x="86" y="148" width="38" height="3" rx="1.5" fill="#FDBA74" opacity="0.35" />
          </svg>
        )}
        {photo.motif === 'alpine' && (
          <svg viewBox="0 0 200 200" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <circle cx="148" cy="48" r="14" fill="#EFF6FF" opacity="0.8" />
            <path d="M0 148 L56 82 L106 132 L146 92 L200 148 V200 H0 Z" fill="#1E3A8A" opacity="0.68" />
            <path d="M0 164 L44 114 L92 154 L140 120 L200 162 V200 H0 Z" fill="#0F172A" opacity="0.78" />
          </svg>
        )}
        {photo.motif === 'coast' && (
          <svg viewBox="0 0 200 200" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <path d="M0 80 C65 62, 130 112, 200 84 V200 H0 Z" fill="#0F766E" opacity="0.58" />
            <path d="M0 118 C70 100, 125 148, 200 120 V200 H0 Z" fill="#134E4A" opacity="0.68" />
            <path d="M0 154 C60 142, 140 170, 200 152 V200 H0 Z" fill="#042F2E" opacity="0.72" />
          </svg>
        )}
        {photo.motif === 'city' && (
          <svg viewBox="0 0 200 200" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <rect x="20" y="72" width="28" height="128" fill="#0F172A" opacity="0.8" />
            <rect x="56" y="42" width="34" height="158" fill="#1E293B" opacity="0.82" />
            <rect x="102" y="88" width="26" height="112" fill="#0F172A" opacity="0.76" />
            <rect x="136" y="58" width="42" height="142" fill="#172554" opacity="0.8" />
            <circle cx="72" cy="68" r="3" fill="#38BDF8" />
            <circle cx="152" cy="84" r="3" fill="#F472B6" />
            <circle cx="34" cy="112" r="2.5" fill="#FDE047" />
            <path d="M0 162 H200" stroke="#22D3EE" strokeWidth="2" opacity="0.45" />
          </svg>
        )}
        {photo.motif === 'dunes' && (
          <svg viewBox="0 0 200 200" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <circle cx="52" cy="54" r="20" fill="#FEF3C7" opacity="0.75" />
            <path d="M0 118 Q68 88 128 122 T200 114 V200 H0 Z" fill="#9A3412" opacity="0.62" />
            <path d="M0 148 Q75 126 146 154 T200 144 V200 H0 Z" fill="#431407" opacity="0.76" />
          </svg>
        )}
        {photo.motif === 'arch' && (
          <svg viewBox="0 0 200 200" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
            <path d="M40 200 V92 A60 60 0 0 1 160 92 V200 Z" fill="#F8FAFC" opacity="0.68" />
            <path d="M68 200 V102 A32 32 0 0 1 132 102 V200 Z" fill="#334155" opacity="0.58" />
          </svg>
        )}
      </div>
    </div>
  )
}
