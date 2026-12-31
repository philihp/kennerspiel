'use client'

import { PlayerColor } from 'hathora-et-labora-game'
import { map, range } from 'ramda'
import { useState } from 'react'
import { match } from 'ts-pattern'
import { canStart, configOf, freeColors, isFull, seatCount, seatLine, startLine, Thread } from '@/atproto/thread'
import { CopyPathButton } from '@/components/copyPathButton'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { pathOfUri } from '@/atproto/records'
import { Who } from '../../../who'

const colorName = (color: PlayerColor): string =>
  match(color)
    .with(PlayerColor.Red, () => 'Red')
    .with(PlayerColor.Green, () => 'Green')
    .with(PlayerColor.Blue, () => 'Blue')
    .with(PlayerColor.White, () => 'White')
    .exhaustive()

const newSeed = (): number => Math.floor(Math.random() * 100000)

type Props = {
  thread: Thread
  onSend: (command: string) => Promise<void>
}

// The game before its start. Each reply to the thread takes one seat, until all the seats are taken.
export const Lobby = ({ thread, onSend }: Props) => {
  const { did } = useAtprotoContext()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const config = configOf(thread)
  const tip = thread.nodes[thread.nodes.length - 1]

  const send = async (command: string) => {
    setBusy(true)
    setError(undefined)
    await onSend(command).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
    setBusy(false)
  }

  return (
    <>
      <h1>Game Setup</h1>
      <p>
        <code>{thread.commands[0]}</code> by <Who did={thread.nodes[0].did} />
      </p>
      <p>
        {config?.players} {config?.players === 1 ? 'player' : 'players'}, {config?.country}, {config?.length}
        {config?.variant && `, ${config.variant}`}
      </p>
      <p>
        Share this link to invite a player. The first replies take the seats.{' '}
        <CopyPathButton path={pathOfUri(tip.uri)} />
      </p>
      <h2>Seats</h2>
      <ol>
        {map(
          (n) => {
            const seat = thread.seats[n]
            return (
              <li key={n}>
                {seat ? (
                  <>
                    {colorName(seat.color)}: <Who did={seat.did} />
                  </>
                ) : (
                  <i>Open</i>
                )}
              </li>
            )
          },
          range(0, seatCount(thread))
        )}
      </ol>
      {!isFull(thread) && (
        <p>
          {map(
            (color) => (
              <button
                key={color}
                type="button"
                disabled={did === undefined || busy}
                onClick={() => send(seatLine(color))}
              >
                Take a seat as {colorName(color)}
              </button>
            ),
            freeColors(thread)
          )}
          {did === undefined && <i> Sign in to take a seat.</i>}
        </p>
      )}
      {isFull(thread) && (
        <p>
          <button
            type="button"
            disabled={did === undefined || busy || !canStart(thread, did)}
            onClick={() => send(startLine(thread, newSeed()))}
          >
            Start Game
          </button>
          {(did === undefined || !canStart(thread, did)) && <i> A player with a seat can start the game.</i>}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
