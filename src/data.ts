export type OSType = 'iOS' | 'Android' | 'macOS' | 'Windows'

export type VisibilityMode = 'everyone' | 'trusted' | 'off'

export type AppMode = 'receive' | 'send' | 'gallery'

export type MenuPanel = null | 'settings' | 'trusted' | 'network'

export interface PeerDevice {
  id: string
  name: string
  shortName: string
  os: OSType
  trusted: boolean
  route: string
  initials: string
  gradient: string
  autoAccept: boolean
}

export interface GalleryPhoto {
  id: string
  title: string
  sizeMb: number
  date: string
  gradient: string
  accent: string
  motif: 'sunset' | 'alpine' | 'coast' | 'city' | 'dunes' | 'arch'
  dataUrl?: string
}

export const GALLERY_PHOTOS: GalleryPhoto[] = [
  {
    id: 'ph-1',
    title: 'Golden Pier.JPG',
    sizeMb: 4.8,
    date: 'Today',
    gradient: 'linear-gradient(160deg, #1E293B 0%, #7C3AED 36%, #F97316 74%, #FDE68A 100%)',
    accent: '#FDBA74',
    motif: 'sunset',
  },
  {
    id: 'ph-2',
    title: 'Blue Ridge.JPG',
    sizeMb: 5.2,
    date: 'Today',
    gradient: 'linear-gradient(165deg, #0F172A 0%, #1D4ED8 48%, #60A5FA 82%, #DBEAFE 100%)',
    accent: '#93C5FD',
    motif: 'alpine',
  },
  {
    id: 'ph-3',
    title: 'Emerald Bay.HEIC',
    sizeMb: 3.9,
    date: 'Today',
    gradient: 'linear-gradient(155deg, #064E3B 0%, #0D9488 46%, #5EEAD4 84%, #CCFBF1 100%)',
    accent: '#5EEAD4',
    motif: 'coast',
  },
  {
    id: 'ph-4',
    title: 'Rainy Avenue.JPG',
    sizeMb: 6.1,
    date: 'Yesterday',
    gradient: 'linear-gradient(160deg, #090D16 0%, #1E3A8A 42%, #06B6D4 78%, #F472B6 100%)',
    accent: '#38BDF8',
    motif: 'city',
  },
  {
    id: 'ph-5',
    title: 'Copper Dunes.JPG',
    sizeMb: 4.4,
    date: 'Yesterday',
    gradient: 'linear-gradient(160deg, #7C2D12 0%, #C2410C 42%, #FB923C 74%, #FEF3C7 100%)',
    accent: '#FCD34D',
    motif: 'dunes',
  },
  {
    id: 'ph-6',
    title: 'White Arch.PNG',
    sizeMb: 3.2,
    date: 'Yesterday',
    gradient: 'linear-gradient(160deg, #334155 0%, #64748B 44%, #CBD5E1 80%, #F8FAFC 100%)',
    accent: '#E2E8F0',
    motif: 'arch',
  },
]
