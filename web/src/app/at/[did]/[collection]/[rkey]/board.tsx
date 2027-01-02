'use client'

import { User } from '@supabase/supabase-js'
import { GameCommandEnum, GameState, GameStatusEnum } from '@kennerspiel/ora'
import type { Engine } from '@/atproto/engines'
import { equals, last, map } from 'ramda'
import { useMemo, useState } from 'react'
import { parseAtUri } from '@/atproto/records'
import { canMove, Seat, Thread } from '@/atproto/thread'
import { automaMoves } from '@/components/automaMoves'
import { gameStatesWith, moveColors } from '@/components/moveColors'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { InstanceContext, InstanceContextType } from '@/context/InstanceContext'
import { engineColorToEntrantColor } from '@/mcp/engine'
import { Tables } from '@/supabase.types'
import { GameFinished } from '../../../../instance/[slug]/gameFinished'
import { GamePlaying } from '../../../../instance/[slug]/gamePlaying'

// stable reference, so a dropped partial does not invalidate the controls memo every render
const NO_PARTIAL: string[] = []

const noop = () => undefined

type Props = {
  thread: Thread
  onSend: (command: string) => Promise<void>
  // to the record before this one, and to the reply after it
  onBack?: () => void
  onForward?: () => void
}

// The board components read the game from the instance context. For a game on a PDS, the context comes from the
// thread: the seats are the entrants, the DID of the account is the user, and a move is a reply.
const entrantOf =
  (instanceId: string, at: string) =>
  ({ color, did }: Seat): Tables<'entrant'> =>
    ({
      id: `${instanceId}:${color}`,
      instance_id: instanceId,
      profile_id: did,
      color: engineColorToEntrantColor(color),
      created_at: at,
      updated_at: at,
    }) as Tables<'entrant'>

export const AtBoard = ({ thread, onSend, onBack, onForward }: Props) => {
  const { did } = useAtprotoContext()
  const { commands, nodes, seats } = thread
  const state = thread.state as GameState
  const [busy, setBusy] = useState(false)

  // a partial only means something against the commands it was composed on
  const [draft, setDraft] = useState<{ base: string[]; partial: string[] }>({ base: commands, partial: NO_PARTIAL })
  const partial = equals(draft.base, commands) ? draft.partial : NO_PARTIAL
  const setPartial = (next: string[]) => setDraft({ base: commands, partial: next })

  // the engine of the rules of this game (see engines.ts). A game that started has one: the judge sets it first.
  // All the states come from it: the engine of this repository can refuse a move that the rules of the game accept
  const engine = thread.engine as Engine
  const states = useMemo(() => gameStatesWith(engine.reducer, engine.initialState)(commands), [engine, commands])
  const colors = useMemo(() => moveColors(states), [states])
  const automa = useMemo(() => automaMoves(states), [states])
  const controls = useMemo(() => engine.control(state, partial), [engine, state, partial])

  const [first] = nodes
  const tip = last(nodes) ?? first
  const instance = useMemo<Tables<'instance'>>(
    () => ({
      id: parseAtUri(first.uri)?.rkey ?? first.uri,
      owner_id: first.did,
      commands,
      hidden: false,
      created_at: first.createdAt,
      updated_at: tip.createdAt,
    }),
    [first, tip, commands]
  )
  const entrants = useMemo(() => map(entrantOf(instance.id, first.createdAt), seats), [instance.id, first, seats])
  const user = useMemo(() => (did === undefined ? undefined : ({ id: did } as User)), [did])

  const send = async (next: string[]) => {
    setBusy(true)
    await onSend(next.join(' '))
      .then(() => setPartial([]))
      .catch(console.error)
    setBusy(false)
  }

  // COMMIT ends the turn, so it goes to the PDS with one click. all other moves wait for Send.
  // the partial is set first, so it stays for a retry with Send if the PDS fails
  const commit = () => {
    const next = [GameCommandEnum.COMMIT]
    setPartial(next)
    return send(next)
  }

  const addPartial = (command: string) => {
    setPartial([...partial, ...command.split(' ').filter((s) => s)])
  }

  type Playing = NonNullable<InstanceContextType['state']>
  const value: InstanceContextType = {
    user,
    instance,
    entrants,
    flags: { ireland: true, isometric: false },
    rawState: state,
    state: state as Playing,
    currentPlayer: state.players?.[state.frame?.currentPlayerIndex ?? -1],
    partial,
    controls,
    completionsFor: (next: string[]) => engine.completions(state, next),
    commands,
    moveColors: colors,
    automaMoves: automa,
    active: did !== undefined && canMove(thread, did) && !busy,
    setInstance: noop,
    setEntrants: noop,
    addPartial,
    setPartial,
    move: () => send(partial),
    commit,
    // in a tree, a step back is the record before, and a step forward is the reply
    undo: onBack,
    redo: onForward,
  }

  return (
    <InstanceContext.Provider value={value}>
      {state.status === GameStatusEnum.FINISHED ? <GameFinished /> : <GamePlaying />}
    </InstanceContext.Provider>
  )
}
