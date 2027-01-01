'use client'

import { useRouter } from 'next/navigation'
import { map, range } from 'ramda'
import { FormEvent, useState } from 'react'
import { pathOfUri } from '@/atproto/records'
import { useAtprotoContext } from '@/context/AtprotoContext'
import {
  configCommand,
  isLegalSetup,
  LobbyCountry,
  LobbyLength,
  LobbySetup,
  LobbyVariant,
  normalize,
} from '@/mcp/lobby'

const VARIANTS: { value: LobbyVariant | ''; label: string }[] = [
  { value: '', label: 'Standard' },
  { value: 'robbins', label: 'Robbins' },
  { value: 'robbins!', label: 'Robbins (aggressive)' },
]

// The first record of a game has its CONFIG command, and the number of players in it does not change:
// that number is how many replies can take a seat.
export const NewGame = ({ ireland }: { ireland: boolean }) => {
  const router = useRouter()
  const { did, createGame } = useAtprotoContext()
  const [players, setPlayers] = useState(2)
  const [country, setCountry] = useState<LobbyCountry>('france')
  const [length, setLength] = useState<LobbyLength>('long')
  const [variant, setVariant] = useState<LobbyVariant | ''>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const setup: LobbySetup = normalize(players, { country, length, ...(variant ? { variant } : {}) })
  const command = configCommand(players, setup)
  const legal = isLegalSetup(players, setup)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    await createGame(command)
      .then((node) => router.push(pathOfUri(node.uri)))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
    setBusy(false)
  }

  return (
    <form onSubmit={handleSubmit}>
      <p>
        <label>
          Players{' '}
          <select name="players" value={players} onChange={(event) => setPlayers(Number(event.target.value))}>
            {map(
              (n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ),
              range(1, 5)
            )}
          </select>
        </label>{' '}
        <label>
          Country{' '}
          <select name="country" value={country} onChange={(event) => setCountry(event.target.value as LobbyCountry)}>
            <option value="france">France</option>
            {ireland && <option value="ireland">Ireland</option>}
          </select>
        </label>{' '}
        {players > 1 && (
          <label>
            Length{' '}
            <select name="length" value={length} onChange={(event) => setLength(event.target.value as LobbyLength)}>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          </label>
        )}
        {players === 1 && (
          <label>
            Variant{' '}
            <select
              name="variant"
              value={variant}
              onChange={(event) => setVariant(event.target.value as LobbyVariant | '')}
            >
              {map(
                ({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
                VARIANTS
              )}
            </select>
          </label>
        )}
      </p>
      <p>
        <code>{command}</code>
      </p>
      <button type="submit" disabled={did === undefined || busy || !legal}>
        Make the game
      </button>
      {did === undefined && <i> Sign in to make a game.</i>}
      {!legal && <i> The game engine does not have this setup.</i>}
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}
