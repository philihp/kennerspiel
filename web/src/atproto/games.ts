import { descend, groupBy, head, map, prop, sortWith, values } from 'ramda'
import { GAME, MOVE, Node, rootOf } from './records'
import { Source } from './source'

// The games of one account. A repo has the games that its account made, and the replies of its account to all games.

export type GameEntry = {
  // the address of the first record of the game
  root: string
  // the newest record of the account in the game
  latest: Node
}

const newestFirst = sortWith<Node>([descend(prop('createdAt'))])

/** One entry for each game, with the newest record of the account in it. The newest game is first. */
export const gamesOf = (records: Node[]): GameEntry[] => {
  const byGame = groupBy((node: Node) => rootOf(node).uri, records)
  const entries = map((nodes) => head(newestFirst(nodes ?? [])) as Node, values(byGame))
  return map((latest) => ({ root: rootOf(latest).uri, latest }), newestFirst(entries))
}

/** The games that have a record in the repo of an account, from its newest records. */
export const gamesIn = async (source: Source, did: string): Promise<GameEntry[]> => {
  const [games, moves] = await Promise.all([source.recent(did, GAME, 1), source.recent(did, MOVE, 3)])
  return gamesOf([...games, ...moves])
}
