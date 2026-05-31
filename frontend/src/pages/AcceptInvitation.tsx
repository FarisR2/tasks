import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useCategorySharing } from '../hooks/useCategorySharing'
import { useAuthStore } from '../hooks/useAuthStore'
import { Button } from '../components/ui/Button'
import { Users, Loader2, CheckCircle, AlertCircle } from 'lucide-react'

export function AcceptInvitation() {
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { acceptInvitation } = useCategorySharing()
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!user) {
      // Store current path to redirect back after login
      sessionStorage.setItem('redirect_after_login', window.location.pathname)
      navigate('/auth')
    }
  }, [user, navigate])

  const handleAccept = async () => {
    if (!token) return
    
    setStatus('loading')
    try {
      await acceptInvitation.mutateAsync(token)
      setStatus('success')
      // Redirect to dashboard after a delay
      setTimeout(() => navigate('/'), 2000)
    } catch (err: any) {
      setStatus('error')
      setErrorMsg(err.message || 'No se pudo aceptar la invitación')
    }
  }

  if (!user) return null

  return (
    <div className="min-h-screen bg-surface-50 dark:bg-surface-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white dark:bg-surface-900 rounded-3xl shadow-xl p-8 text-center border border-surface-200 dark:border-surface-800">
        <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400 mb-6">
          <Users size={32} />
        </div>

        {status === 'idle' && (
          <>
            <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 mb-3">
              ¡Has sido invitado!
            </h1>
            <p className="text-surface-600 dark:text-surface-400 mb-8">
              Has recibido una invitación para acceder a una carpeta compartida. Al aceptar, podrás ver su contenido en tu panel principal.
            </p>
            <div className="flex flex-col gap-3">
              <Button size="lg" className="w-full" onClick={handleAccept}>
                Aceptar Invitación
              </Button>
              <Button size="lg" variant="outline" className="w-full" onClick={() => navigate('/')}>
                Ahora no
              </Button>
            </div>
          </>
        )}

        {status === 'loading' && (
          <div className="py-8 flex flex-col items-center">
            <Loader2 className="h-10 w-10 animate-spin text-brand-600 mb-4" />
            <p className="text-surface-600 dark:text-surface-400">Procesando invitación...</p>
          </div>
        )}

        {status === 'success' && (
          <div className="py-8 flex flex-col items-center">
            <CheckCircle className="h-12 w-12 text-green-500 mb-4" />
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-50 mb-2">¡Invitación aceptada!</h2>
            <p className="text-surface-600 dark:text-surface-400">Redirigiendo al dashboard...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="py-8 flex flex-col items-center">
            <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-50 mb-2">Ocurrió un error</h2>
            <p className="text-red-600 dark:text-red-400 mb-6">{errorMsg}</p>
            <Button variant="outline" onClick={() => setStatus('idle')}>
              Reintentar
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
