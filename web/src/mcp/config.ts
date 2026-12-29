import { any, find, startsWith } from 'ramda'

// The CONFIG command, read without the game engine. Client components can import this file
// and not add the engine to their bundle.

export type LobbyCountry = 'france' | 'ireland'
export type LobbyLength = 'long' | 'short'
export type LobbyVariant = 'robbins' | 'robbins!'

export type LobbySetup = {
  country: LobbyCountry
  length: LobbyLength
  variant?: LobbyVariant
}

export type LobbyConfig = LobbySetup & { players: number }

export const isConfig = startsWith('CONFIG ')
const isStart = startsWith('START ')

export const hasStarted = (commands: string[]): boolean => any(isStart, commands)

export const parseConfig = (command: string | undefined): LobbyConfig | undefined => {
  const [verb, players, country, length, variant] = (command ?? '').split(' ')
  return verb === 'CONFIG' && players !== undefined && country !== undefined && length !== undefined
    ? {
        players: Number(players),
        country: country as LobbyCountry,
        length: length as LobbyLength,
        ...(variant ? { variant: variant as LobbyVariant } : {}),
      }
    : undefined
}

export const configOf = (commands: string[]): LobbyConfig | undefined => parseConfig(find(isConfig, commands))
