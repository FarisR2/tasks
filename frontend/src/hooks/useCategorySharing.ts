import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { insforge } from '../lib/insforge'
import { useAuthStore } from './useAuthStore'
import type { Invitation, CategoryShare, Category } from '../types/index'

export function useCategorySharing() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()

  // List shared categories for the current user
  const sharedWithMe = useQuery({
    queryKey: ['categories', 'shared', user?.id],
    queryFn: async () => {
      if (!user) return []
      
      try {
        // 1. Get the shares
        const { data: shares, error: sharesError } = await insforge
          .database.from('category_shares')
          .select('category_id')
          .eq('user_id', user.id)

        // Si hay un error de permisos o la tabla no existe aún, devolvemos vacío sin romper nada
        if (sharesError) {
          console.warn('Sharing system initializing or no access:', sharesError.message)
          return []
        }
        
        if (!shares || shares.length === 0) return []

        // 2. Get the actual category details
        const categoryIds = shares.map(s => s.category_id)
        const { data: categories, error: catError } = await insforge
          .database.from('categories')
          .select('*')
          .in('id', categoryIds)

        if (catError) {
          console.error('Error fetching shared category details:', catError.message)
          return []
        }

        return categories as Category[]
      } catch (err) {
        // Fallback total para evitar errores en consola en el primer inicio
        return []
      }
    },
    enabled: !!user,
    // Evitamos re-intentos agresivos si falla al inicio
    retry: 1 
  })

  // Create an invitation
  const inviteUser = useMutation({
    mutationFn: async ({ categoryId, email }: { categoryId: string, email: string }) => {
      if (!user) throw new Error('Not authenticated')
      
      const token = crypto.randomUUID()
      
      // 1. Create the invitation record in DB
      const { data: invitation, error } = await insforge
        .database.from('invitations')
        .insert([{
          category_id: categoryId,
          email,
          token,
          invited_by: user.id
        }])
        .select()
        .single()

      if (error) throw error

      // 2. Try to send the email via InsForge Function
      // Note: This requires a "send-invitation" function deployed in your backend
      try {
        const inviteLink = `${window.location.origin}/invite/${token}`
        
        // Obtenemos el nombre de la categoría para el email
        const { data: category } = await insforge.database
          .from('categories')
          .select('name')
          .eq('id', categoryId)
          .single()

        await insforge.functions.invoke('send-invitation', {
          to: email,
          inviterName: user.email, // Podrías usar user.profile.full_name si existiera
          categoryName: category?.name || 'una carpeta',
          inviteLink
        })
      } catch (emailErr) {
        console.warn('Invitación creada pero falló el envío de email:', emailErr)
        // No lanzamos error para que el usuario vea que al menos se creó el registro
        // y pueda copiar el link manualmente si es necesario
      }

      return invitation as Invitation
    }
  })

  // Accept an invitation
  const acceptInvitation = useMutation({
    mutationFn: async (token: string) => {
      if (!user) throw new Error('Not authenticated')

      // 1. Find the invitation
      const { data: invitation, error: invError } = await insforge
        .database.from('invitations')
        .select('*')
        .eq('token', token)
        .eq('status', 'pending')
        .single()

      if (invError || !invitation) throw new Error('Invitación inválida o ya aceptada')

      // 2. Create or update the share (using upsert to avoid duplicate key errors)
      const { error: shareError } = await insforge
        .database.from('category_shares')
        .upsert([{
          category_id: invitation.category_id,
          user_id: user.id,
          invited_by: invitation.invited_by,
          role: 'viewer'
        }], { onConflict: 'category_id,user_id' })

      if (shareError) {
        // Si por alguna razón el upsert falla con violación de unicidad (código 23505),
        // significa que el usuario ya tiene acceso. Lo tratamos como un éxito silente.
        if (shareError.code === '23505') {
          console.log('El acceso ya existía, continuando...');
        } else {
          console.error('Error al crear el acceso:', shareError);
          throw new Error('Hubo un problema al otorgarte los permisos de acceso.');
        }
      }

      // 3. Mark invitation as accepted
      const { error: updateError } = await insforge
        .database.from('invitations')
        .update({ status: 'accepted' })
        .eq('id', invitation.id)

      if (updateError) {
         console.error('Error al marcar invitación como aceptada:', updateError);
         // Si llegamos acá, el acceso ya se dio. No bloqueamos al usuario, pero logueamos.
      }

      return invitation
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      queryClient.invalidateQueries({ queryKey: ['categories', 'shared'] })
    }
  })

  return {
    sharedWithMe,
    inviteUser,
    acceptInvitation
  }
}
