'use client'

import { completions, control, GameState } from '@kennerspiel/ora'
import {
  createContext,
  createElement,
  Dispatch,
  ReactNode,
  SetStateAction,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { REALTIME_LISTEN_TYPES, REALTIME_SUBSCRIBE_STATES, User } from '@supabase/supabase-js'
import { Enums, Tables } from '@/supabase.types'
import {
  BuildingEnum,
  Controls,
  Frame,
  GameCommandConfigParams,
  GameCommandEnum,
  GameStatusEnum,
  PlayerColor,
  Rondel,
  Tableau,
} from '@kennerspiel/ora/dist/types'

type GameStatePlaying = GameState & {
  config: GameCommandConfigParams
  rondel: Rondel
  wonders: number
  players: Tableau[]
  buildings: BuildingEnum[]
  plotPurchasePrices: number[]
  districtPurchasePrices: number[]
  frame: Frame
}
import { match } from 'ts-pattern'
import { equals, last } from 'ramda'
import { gameStates, moveColors } from '@/components/moveColors'
import { automaMoves } from '@/components/automaMoves'
import { serverMove } from './actions'
import { useSupabaseContext } from './SupabaseContext'

// stable reference, so a dropped partial does not invalidate the controls memo every render
const NO_PARTIAL: string[] = []

const engineColorToEntrantColor = (c?: PlayerColor): Enums<'color'> | undefined =>
  match<PlayerColor | undefined, Enums<'color'> | undefined>(c)
    .with(PlayerColor.Red, () => 'red')
    .with(PlayerColor.Green, () => 'green')
    .with(PlayerColor.Blue, () => 'blue')
    .with(PlayerColor.White, () => 'white')
    .with(undefined, () => undefined)
    .exhaustive()

export type InstanceContextType = {
  instance: Tables<'instance'>
  entrants: Tables<'entrant'>[]
  flags: Record<string, any>
  user?: User
  rawState?: GameState
  state?: GameStatePlaying
  currentPlayer?: Tableau
  partial: string[]
  controls?: Controls
  // the next tokens after any partial, by the engine of this game. A payment screen asks it if the engine accepts a
  // payment: the completions only list a sample of the payments when there are many ways to pay
  completionsFor: (partial: string[]) => string[]
  commands: string[]
  // for each command after CONFIG and START, the color of the player who made it
  moveColors: (PlayerColor | undefined)[]
  // for each command after CONFIG and START, the moves which the neutral player made because of it
  automaMoves: string[][]
  active: boolean
  setInstance: Dispatch<SetStateAction<Tables<'instance'>>>
  setEntrants: Dispatch<SetStateAction<Tables<'entrant'>[]>>
  addPartial: (command: string) => void
  setPartial: (commands: string[]) => void
  move: () => Promise<void>
  commit: () => Promise<void>
  undo?: () => void
  redo?: () => void
}

type InstanceContextProviderProps = {
  user: User | null
  instance: Tables<'instance'>
  entrants: Tables<'entrant'>[]
  flags: Record<string, any>
  children: ReactNode | ReactNode[]
}

export const InstanceContext = createContext<InstanceContextType>(
  {} as InstanceContextType
  // the "as InstanceContextType" here means it is possible instance might have an unchecked undefined
  // however since the InstanceContextProviderProps will always be setting this, it should be fine
)

export const InstanceContextProvider = ({
  children,
  user,
  instance: providedInstance,
  entrants: providedEntrants,
  flags,
}: InstanceContextProviderProps) => {
  const { supabase } = useSupabaseContext()
  const [instance, setInstance] = useState<Tables<'instance'>>(providedInstance)
  const [entrants, setEntrants] = useState<Tables<'entrant'>[]>(providedEntrants)
  const [commands, setCommands] = useState<string[]>(providedInstance.commands)
  const [debounced, setDebounced] = useState(false)

  // a partial only means something against the commands it was composed on. when those change underneath it,
  // e.g. our own move echoing back over realtime before serverMove returns, it is dropped in the same render
  // rather than replayed against a state it was not built for (which reopens building dialogs)
  const [draft, setDraft] = useState<{ base: string[]; partial: string[] }>({
    base: providedInstance.commands,
    partial: NO_PARTIAL,
  })
  const partial = equals(draft.base, commands) ? draft.partial : NO_PARTIAL
  const setPartial = (next: string[]) => setDraft({ base: commands, partial: next })

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCommands(instance.commands)
  }, [instance.commands, setCommands])

  useEffect(() => {
    if (supabase === undefined) return
    const channel = supabase?.channel(`instance:${instance?.id}`)
    channel.on(REALTIME_LISTEN_TYPES.BROADCAST, { event: 'sync' }, ({ payload }) => {
      const { id, ...payloadWIthoutId } = payload
      setInstance((oldPayload) => ({ ...oldPayload, ...payloadWIthoutId }))
    })
    channel.subscribe(async (status: REALTIME_SUBSCRIBE_STATES, err?: Error) => {
      if (err) {
        console.error({ err })
        return
      }
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
      }
    })

    return () => {
      channel?.unsubscribe()
      channel && supabase?.removeChannel(channel)
    }
  }, [supabase, user?.id, instance?.id])

  const states = useMemo(() => gameStates(commands), [commands])
  const gameState = last(states)
  const colors = useMemo(() => moveColors(states), [states])
  const automa = useMemo(() => automaMoves(states), [states])

  const controls = useMemo(() => {
    if (gameState?.status === GameStatusEnum.SETUP) return undefined
    return control(gameState as GameStatePlaying, partial)
  }, [gameState, partial])

  const completionsFor = (next: string[]): string[] =>
    gameState === undefined || gameState.status === GameStatusEnum.SETUP ? [] : completions(gameState, next)

  const send = async (next: string[]) => {
    setDebounced(true)
    const { error, commands: newCommands } = await serverMove(instance.id, [...commands, next.join(' ')])
    setDebounced(false)
    if (error) return console.error(error)
    setCommands(newCommands ?? commands)
    setPartial([])
  }

  const move = () => send(partial)

  // COMMIT ends the turn, so it goes to the server with one click. all other moves wait for Send.
  // the partial is set first, so it stays for a retry with Send if the server fails
  const commit = () => {
    const next = [GameCommandEnum.COMMIT]
    setPartial(next)
    return send(next)
  }

  const addPartial = (command: string) => {
    setPartial([...partial, ...command.split(' ').filter((s) => s)])
  }

  const undo =
    commands.length <= 2
      ? undefined
      : () => {
          setCommands(instance.commands.slice(0, Math.max(2, commands.length - 1)))
          setPartial([])
        }

  const redo =
    commands.length === instance.commands.length
      ? undefined
      : () => {
          setCommands(instance.commands.slice(0, commands.length + 1))
          setPartial([])
        }

  const activeColor = gameState?.players?.[(gameState as GameStatePlaying)?.frame?.activePlayerIndex]?.color
  const entrant = entrants.find((e) => e.color === engineColorToEntrantColor(activeColor))
  const active = !!user && entrant?.profile_id === user?.id && !debounced

  return createElement(
    InstanceContext.Provider,
    {
      value: {
        user: user === null ? undefined : user,
        instance,
        entrants,
        rawState: gameState,
        state: gameState as GameStatePlaying,
        partial,
        controls,
        completionsFor,
        commands,
        moveColors: colors,
        automaMoves: automa,
        active,
        flags,
        currentPlayer: gameState?.players?.[(gameState as GameStatePlaying)?.frame?.currentPlayerIndex],
        setInstance,
        setEntrants,
        addPartial,
        setPartial,
        move,
        commit,
        undo,
        redo,
      },
    },
    children
  )
}

export const useInstanceContext = () => useContext(InstanceContext)
