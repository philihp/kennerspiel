import { useInstanceContext } from '@/context/InstanceContext'
import { Tables } from '@/supabase.types'
import { builders, GameState, GameStatusEnum } from 'hathora-et-labora-game'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { chain, head, map } from 'ramda'
import { useMemo } from 'react'
import { match } from 'ts-pattern'
import { Erection } from './erection'
import { endGamePhase, EndGamePhase } from './endGame'
import { buildersLabel, otherBuilders } from './otherBuilders'
import { PlayerDot } from './playerDot'

const roundOrTurn = (length?: string) => (length === 'long' ? 'round' : 'turn')

// Only 2-player games end this way, so this note only shows up in them.
const EndGameNote = ({ phase, length }: { phase: EndGamePhase; length?: string }) => (
  <p style={{ fontSize: 'smaller', fontStyle: 'italic', margin: '4px 0' }}>
    {phase.lastRound
      ? `Final ${roundOrTurn(length)}: the game ends at the end of this ${roundOrTurn(length)}.`
      : `End game: with ${phase.threshold} or fewer buildings unbuilt at the end of a ${roundOrTurn(length)}, the game ends. ${phase.unbuilt} unbuilt now.`}
  </p>
)

const entrantColor = ({ color }: Tables<'entrant'>): PlayerColor[] =>
  match(color)
    .with('red', () => [PlayerColor.Red])
    .with('green', () => [PlayerColor.Green])
    .with('blue', () => [PlayerColor.Blue])
    .with('white', () => [PlayerColor.White])
    .otherwise(() => [])

const buildersOf = (state?: GameState) => (state?.status === GameStatusEnum.PLAYING ? builders(state) : {})

// Dots in the colors of the players who could build this building on their turn.
// The row keeps its height when it is empty, so that the cards do not move.
const Builders = ({ colors }: { colors: PlayerColor[] }) => (
  <div
    role={colors.length > 0 ? 'img' : undefined}
    aria-label={buildersLabel(colors) || undefined}
    title={buildersLabel(colors) || undefined}
    style={{ height: 14, lineHeight: '14px', textAlign: 'center' }}
  >
    {map(
      (color) => (
        <PlayerDot key={color} color={color} />
      ),
      colors
    )}
  </div>
)

export const UnbuiltBuildings = () => {
  const { state, rawState, partial, controls, addPartial, entrants, user } = useInstanceContext()
  const canBuild = useMemo(() => buildersOf(rawState), [rawState])
  if (state === undefined) return <></>
  const { buildings, config, frame, players } = state
  const phase = endGamePhase(config, frame, buildings, players)
  const seats = chain(
    (entrant) => (user !== undefined && entrant.profile_id === user.id ? entrantColor(entrant) : []),
    entrants
  )

  return (
    <div style={{ minHeight: 450 }}>
      {phase && <EndGameNote phase={phase} length={config.length} />}
      {map(
        (building) => (
          <span key={building} style={{ display: 'inline-block', verticalAlign: 'top', marginRight: 10 }}>
            <Erection
              primary={head(partial) === 'BUILD' && partial.length === 1}
              id={building}
              disabled={!controls?.completion?.includes(building)}
              onClick={() => {
                addPartial(`${building}`)
              }}
            />
            <Builders colors={otherBuilders(seats, canBuild[building])} />
          </span>
        ),
        buildings
      )}
    </div>
  )
}
