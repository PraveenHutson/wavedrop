import { motion, AnimatePresence } from 'motion/react'
import { MoreVertical, Settings, ShieldCheck, Wifi, Moon, Sun } from 'lucide-react'
import type { MenuPanel, VisibilityMode } from '../data'

interface TopBarProps {
  deviceName: string
  visibility: VisibilityMode
  darkMode: boolean
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  onOpenPanel: (panel: Exclude<MenuPanel, null>) => void
  onToggleDarkMode: () => void
}

export function TopBar({
  deviceName,
  visibility,
  darkMode,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onOpenPanel,
  onToggleDarkMode,
}: TopBarProps) {
  const dotColor =
    visibility === 'everyone'
      ? '#10B981'
      : visibility === 'trusted'
        ? '#8B5CF6'
        : '#94A3B8'

  return (
    <header className="relative z-30 flex items-center justify-between px-5 pt-4 pb-2">
      {/* Subtle device identity pill */}
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-full text-[13px] font-semibold backdrop-blur-md border"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--line)',
          color: 'var(--ink)',
        }}
      >
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: dotColor }}
        />
        <span className="truncate max-w-[165px]">{deviceName}</span>
      </div>

      {/* Vertical three-dot menu in top-right corner */}
      <div className="relative">
        <motion.button
          type="button"
          aria-label="More options"
          aria-expanded={menuOpen}
          whileTap={{ scale: 0.92 }}
          onClick={onToggleMenu}
          className="w-9 h-9 rounded-full flex items-center justify-center border cursor-pointer transition-colors"
          style={{
            background: menuOpen ? 'var(--accent-soft)' : 'var(--surface)',
            borderColor: 'var(--line)',
            color: menuOpen ? 'var(--accent)' : 'var(--ink)',
          }}
        >
          <MoreVertical className="w-4 h-4" strokeWidth={2.2} />
        </motion.button>

        <AnimatePresence>
          {menuOpen && (
            <>
              <motion.div
                key="menu-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                onClick={onCloseMenu}
                className="fixed inset-0 z-20"
              />
              <motion.div
                key="menu-popover"
                role="menu"
                initial={{ opacity: 0, scale: 0.92, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: -4 }}
                transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                style={{
                  transformOrigin: 'top right',
                  background: 'var(--surface)',
                  borderColor: 'var(--line)',
                  boxShadow: darkMode
                    ? '0 20px 44px rgba(0,0,0,0.55)'
                    : '0 18px 40px rgba(15,23,42,0.14)',
                }}
                className="absolute right-0 mt-2 w-56 rounded-2xl border p-1.5 z-30 backdrop-blur-xl"
              >
                <MenuItem
                  icon={<Settings className="w-4 h-4" />}
                  label="Settings"
                  onClick={() => {
                    onCloseMenu()
                    onOpenPanel('settings')
                  }}
                />
                <MenuItem
                  icon={<ShieldCheck className="w-4 h-4" />}
                  label="Trusted devices"
                  onClick={() => {
                    onCloseMenu()
                    onOpenPanel('trusted')
                  }}
                />
                <MenuItem
                  icon={<Wifi className="w-4 h-4" />}
                  label="Network status"
                  onClick={() => {
                    onCloseMenu()
                    onOpenPanel('network')
                  }}
                />
                <div
                  className="my-1 h-px"
                  style={{ background: 'var(--line)' }}
                />
                <MenuItem
                  icon={
                    darkMode ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )
                  }
                  label={darkMode ? 'Light appearance' : 'Dark appearance'}
                  onClick={() => {
                    onToggleDarkMode()
                    onCloseMenu()
                  }}
                />
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </header>
  )
}

function MenuItem({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] font-medium cursor-pointer transition-colors hover:bg-[var(--surface-soft)]"
      style={{ color: 'var(--ink)' }}
    >
      <span style={{ color: 'var(--ink-muted)' }}>{icon}</span>
      <span>{label}</span>
    </button>
  )
}
