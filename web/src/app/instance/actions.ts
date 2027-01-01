'use server'

import { irelandFlag } from '@/app/flags'
import { configOf } from '@/mcp/lobby'
import { loadGame } from '@/utils/savedGame'
import { createClient } from '@/utils/supabase/server'
import { PostgrestError } from '@supabase/supabase-js'

export type FormState = { error?: PostgrestError; id?: string }

export const createInstance = async (prevState: FormState, formData: FormData): Promise<FormState> => {
  const supabase = await createClient()
  const { data, error } = await supabase.from('instance').insert([{}]).select()
  if (error) {
    console.error(`createInstance ${error.code} ${error.message}`)
    return { error }
  }
  return { id: data?.[0]?.id }
}

export type LoadState = { error?: string; id?: string }

// makes a new instance from a saved game, and gives the seats of all players to the user who loads it
export const loadInstance = async (_prevState: LoadState, formData: FormData): Promise<LoadState> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Log in to load a game.' }

  const { game, error: loadError } = loadGame(`${formData.get('commands') ?? ''}`)
  if (game === undefined) return { error: loadError }
  if (configOf(game.commands)?.country === 'ireland' && !(await irelandFlag()))
    return { error: 'The Ireland variant is not available during the beta.' }

  const updated_at = new Date().toISOString()
  const { data: instance, error } = await supabase
    .from('instance')
    .insert({ commands: game.commands, updated_at })
    .select('id')
    .single()
  if (error) {
    console.error(`loadInstance ${error.code} ${error.message}`)
    return { error: error.message }
  }

  const { error: seatError } = await supabase
    .from('entrant')
    .insert(game.colors.map((color) => ({ instance_id: instance.id, profile_id: user.id, color, updated_at })))
  if (seatError) {
    console.error(`loadInstance ${seatError.code} ${seatError.message}`)
    // a game without players is of no use, so do not keep it
    await supabase.from('instance').delete().eq('id', instance.id)
    return { error: seatError.message }
  }
  return { id: instance.id }
}
