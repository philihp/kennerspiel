import { version } from 'hathora-et-labora-game/package.json'

// Each game record names the version of the game engine (the npm package) whose rules it uses, as
// `<package>@<version>`. A change to the rules must not change the outcome of a game that started before it.
//
// This website replays all the games with the one engine that it has. A game that names a different version
// is shown with a warning (see `rulesDiffer`). Records made before the field existed have no `rules`.

export const ENGINE_PACKAGE = 'hathora-et-labora-game'

/** The rules that this website plays: the version of its game engine. New games get this value. */
export const CURRENT_RULES = `${ENGINE_PACKAGE}@${version}`

const RULES = /^([a-z0-9@/._-]+)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

export type Rules = { name: string; version: string }

export const parseRules = (rules?: string): Rules | undefined => {
  const [, name, semver] = RULES.exec(rules ?? '') ?? []
  return name === undefined ? undefined : { name, version: semver }
}

/** True when a game names rules other than the rules of this website. A game with no `rules` is not different. */
export const rulesDiffer = (rules?: string): boolean => rules !== undefined && rules !== CURRENT_RULES
