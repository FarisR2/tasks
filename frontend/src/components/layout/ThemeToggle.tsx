import { useThemeStore } from '../../hooks/useThemeStore'
import { Moon, Sun } from 'lucide-react'
import { Button } from '../ui/Button'

export function ThemeToggle() {
  const { theme, toggleTheme } = useThemeStore()

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={toggleTheme}
      title={`Cambiar a tema ${theme === 'light' ? 'oscuro' : 'claro'}`}
      className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-200"
    >
      {theme === 'light' ? (
        <Moon size={18} />
      ) : (
        <Sun size={18} />
      )}
    </Button>
  )
}
