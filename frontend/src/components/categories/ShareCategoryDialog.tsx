import React, { useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { useCategorySharing } from '../../hooks/useCategorySharing'
import type { Category } from '../../types/index'

interface ShareCategoryDialogProps {
  category: Category
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const ShareCategoryDialog: React.FC<ShareCategoryDialogProps> = ({
  category,
  open,
  onOpenChange
}) => {
  const [email, setEmail] = useState('')
  const [invitationLink, setInvitationLink] = useState<string | null>(null)
  const { inviteUser } = useCategorySharing()

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email) return

    try {
      const invitation = await inviteUser.mutateAsync({
        categoryId: category.id,
        email
      })
      
      const link = `${window.location.origin}/invite/${invitation.token}`
      setInvitationLink(link)
      setEmail('')
    } catch (error) {
      console.error('Failed to invite user:', error)
      alert('Error al invitar al usuario')
    }
  }

  const copyToClipboard = () => {
    if (invitationLink) {
      navigator.clipboard.writeText(invitationLink)
      alert('¡Enlace copiado al portapapeles!')
    }
  }

  const handleClose = () => {
    onOpenChange(false)
    setInvitationLink(null)
    setEmail('')
  }

  return (
    <Dialog 
      open={open} 
      onClose={handleClose} 
      title={`Compartir "${category.name}"`}
    >
      <div className="flex flex-col gap-4">
        {!invitationLink ? (
          <form onSubmit={handleInvite} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium text-surface-700 dark:text-surface-300">
                Correo electrónico del invitado
              </label>
              <Input
                id="email"
                type="email"
                placeholder="usuario@ejemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <p className="text-xs text-surface-500">
                El invitado podrá ver el contenido de esta {category.type === 'folder' ? 'carpeta y sus sub-elementos' : 'lista'}.
              </p>
            </div>
            <div className="flex justify-end gap-3 mt-4">
              <Button type="button" variant="ghost" onClick={handleClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={inviteUser.isPending}>
                {inviteUser.isPending ? 'Generando...' : 'Generar Invitación'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
              ¡Invitación generada con éxito!
              <p className="mt-1 text-xs opacity-80">
                Copia este enlace y envíaselo al invitado por el medio que prefieras.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input readOnly value={invitationLink} className="font-mono text-xs bg-surface-50 dark:bg-surface-800" />
              <Button size="sm" onClick={copyToClipboard}>
                Copiar
              </Button>
            </div>
            <Button className="w-full mt-2" variant="outline" onClick={() => setInvitationLink(null)}>
              Invitar a otra persona
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
