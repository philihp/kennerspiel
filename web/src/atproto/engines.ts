import * as workspace from '@kennerspiel/ora'
import * as ora_0_22_0 from 'kennerspiel-ora-0.22.0'
import * as ora_0_23_0 from 'kennerspiel-ora-0.23.0'
import { GameState } from '@kennerspiel/ora'
import { CURRENT_RULES, rulesOf } from './rules'

// The game engine of each version of the rules that this website can replay.
//
// A game record names its rules (`kennerspiel/ora@0.22.0`). The website replays the game with the engine of that
// version, thus a change to the rules does not change a game that started before it. Each published version is a
// dependency with an npm alias in web/package.json:
//
//     "kennerspiel-ora-0.22.0": "npm:@kennerspiel/ora@0.22.0"
//
// To add a version after it is on npm: add the alias, import it here, and add it to PUBLISHED.
// The engine of this repository (game/) is used only for CURRENT_RULES when that version is not in PUBLISHED: a
// version that is not on npm yet. A published version always wins, because the code in game/ can change after a
// version is published and before its number changes.

type CommandReducer = (state: GameState | undefined, command: string[]) => GameState | undefined

/** What the website needs from a version of the engine. The state types of all the versions are the same shape. */
export type Engine = {
  rules: string
  reducer: CommandReducer
  initialState: GameState
  control: typeof workspace.control
  completions: typeof workspace.completions
}

// the parts of a module of the engine that the website uses
type EngineModule = Pick<typeof workspace, 'reducer' | 'initialState' | 'control' | 'completions'>

const engineOf = (rules: string, module: EngineModule): Engine => ({
  rules,
  reducer: module.reducer as CommandReducer,
  initialState: module.initialState,
  control: module.control,
  completions: module.completions,
})

const PUBLISHED: Record<string, Engine> = {
  'kennerspiel/ora@0.22.0': engineOf('kennerspiel/ora@0.22.0', ora_0_22_0 as unknown as EngineModule),
  'kennerspiel/ora@0.23.0': engineOf('kennerspiel/ora@0.23.0', ora_0_23_0 as unknown as EngineModule),
}

const ENGINES: Record<string, Engine> = { [CURRENT_RULES]: engineOf(CURRENT_RULES, workspace), ...PUBLISHED }

/** The rules that this website can replay. */
export const KNOWN_RULES: string[] = Object.keys(ENGINES)

/** The engine for the rules of a game. A record with no rules uses the first rules. Unknown rules give undefined. */
export const engineFor = (rules?: string): Engine | undefined => ENGINES[rulesOf(rules)]

/** The engine of new games. */
export const currentEngine = (): Engine => ENGINES[CURRENT_RULES]

// the reducer throws on commands it cannot parse, thus these give undefined for that and for an illegal move

/** The state after a list of commands. */
export const replayWith =
  (engine: Engine) =>
  (commands: string[]): GameState | undefined => {
    try {
      return commands.map((s) => s.split(' ')).reduce<GameState | undefined>(engine.reducer, engine.initialState)
    } catch {
      return undefined
    }
  }

/** The state after one more command. */
export const applyWith =
  (engine: Engine) =>
  (state: GameState, command: string[]): GameState | undefined => {
    try {
      return engine.reducer(state, command)
    } catch {
      return undefined
    }
  }
