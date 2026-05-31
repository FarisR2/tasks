import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { insforge } from '../lib/insforge'
import { useAuthStore } from './useAuthStore'
import type { Category } from '../types/index'

export function useCategories() {
  const queryClient = useQueryClient()
  const userId = useAuthStore((s) => s.user?.id)

  const query = useQuery({
    queryKey: ['categories', userId],
    queryFn: async () => {
      if (!userId) return []

      // 1. Obtener mis categorías
      const { data: myCats, error: myError } = await insforge
        .database.from('categories')
        .select('*')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('name')

      if (myError) throw myError

      // 2. Obtener IDs de categorías compartidas conmigo
      const { data: shares } = await insforge
        .database.from('category_shares')
        .select('category_id')
        .eq('user_id', userId)

      const sharedIds = shares?.map(s => s.category_id) || []

      if (sharedIds.length === 0) return myCats as Category[]

      // 3. Obtener las categorías compartidas (incluyendo hijos si es necesario)
      // Nota: Gracias al SELECT USING (true), esto traerá las compartidas sin error 403
      const { data: sharedCats } = await insforge
        .database.from('categories')
        .select('*')
        .in('id', sharedIds)
        .is('deleted_at', null)

      // Unimos y removemos duplicados por si acaso
      const allCats = [...(myCats || []), ...(sharedCats || [])]
      const uniqueCats = Array.from(new Map(allCats.map(c => [c.id, c])).values())

      return uniqueCats as Category[]
    },
    enabled: !!userId,
  })

  const createCategory = useMutation({
    mutationFn: async (input: { name: string; color?: string; parent_id?: string | null; type?: 'folder' | 'list' }) => {
      const { data, error } = await insforge
        .database.from('categories')
        .insert([{ type: 'list', ...input, user_id: userId }])
        .select()
        .single()

      if (error) throw error
      return data as Category
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
    },
  })

  const updateCategory = useMutation({
    mutationFn: async ({ id, ...input }: { id: string; name?: string; color?: string | null; parent_id?: string | null }) => {
      const { data, error } = await insforge
        .database.from('categories')
        .update(input)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single()

      if (error) throw error
      return data as Category
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
    },
  })

  const deleteCategory = useMutation({
    mutationFn: async (input: {
      ids: string[]
      rootId: string
      deletedAs: 'tree' | 'folder' | 'list'
    }) => {
      if (input.ids.length === 0) return

      const { error } = await insforge
        .database.from('categories')
        .update({
          deleted_at: new Date().toISOString(),
          deleted_root_id: input.rootId,
          deleted_as: input.deletedAs,
        })
        .in('id', input.ids)
        .eq('user_id', userId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
      queryClient.invalidateQueries({ queryKey: ['trash-categories'] })
    },
  })

  return { ...query, createCategory, updateCategory, deleteCategory }
}

export function useTrashCategories() {
  const queryClient = useQueryClient()
  const userId = useAuthStore((s) => s.user?.id)

  const query = useQuery({
    queryKey: ['trash-categories', userId],
    queryFn: async () => {
      if (!userId) return []
      const { data, error } = await insforge
        .database.from('categories')
        .select('*')
        .eq('user_id', userId)
        .order('deleted_at', { ascending: false })

      if (error) throw error
      return (data as Category[]).filter((category) => category.deleted_at)
    },
    enabled: !!userId,
  })

  const restoreCategory = useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return

      const { error } = await insforge
        .database.from('categories')
        .update({
          deleted_at: null,
          deleted_root_id: null,
          deleted_as: null,
        })
        .in('id', ids)
        .eq('user_id', userId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      queryClient.invalidateQueries({ queryKey: ['trash-categories'] })
    },
  })

  return { ...query, restoreCategory }
}

export function buildCategoryTree(categories: Category[]): Category[] {
  const map = new Map<string, Category & { children: any[] }>()
  const roots: any[] = []

  for (const cat of categories) {
    map.set(cat.id, { ...cat, children: [] })
  }

  for (const cat of map.values()) {
    if (cat.parent_id && map.has(cat.parent_id)) {
      map.get(cat.parent_id)!.children.push(cat)
    } else {
      roots.push(cat)
    }
  }

  return roots
}
