import { version } from '@kennerspiel/ora/package.json'

// Each game record names the rules module and the version whose rules it uses: `kennerspiel/<module>@<version>`,
// for example `kennerspiel/ora@0.22.0`. The rules module `ora` is the npm package `@kennerspiel/ora`.
// A change to the rules must not change the outcome of a game that started before it.
//
// The website replays each game with the engine of its rules (see engines.ts).

export const RULES_MODULE = 'kennerspiel/ora'

/** The rules that this website plays: the version of its game engine. New games get this value. */
export const CURRENT_RULES = `${RULES_MODULE}@${version}`

/** The rules of a game record that was made before records had the field `rules`. */
export const FIRST_RULES = `${RULES_MODULE}@0.22.0`

const RULES = /^([a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

export type Rules = { module: string; version: string }

export const parseRules = (rules?: string): Rules | undefined => {
  const [, module, semver] = RULES.exec(rules ?? '') ?? []
  return module === undefined ? undefined : { module, version: semver }
}

/** The npm package of a rules module: `kennerspiel/ora` is `@kennerspiel/ora`. */
export const packageOf = (rules: Rules): string => `@${rules.module}`

/** The rules of a game: its field `rules`, or the first rules for an old record. */
export const rulesOf = (rules?: string): string => rules ?? FIRST_RULES
