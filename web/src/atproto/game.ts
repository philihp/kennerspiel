import { filter, map, uniq, values } from 'ramda'
import { TO_ROOT } from './backlinks'
import { Node, rootOf } from './records'
import { repliesBy, Source } from './source'
import { addNodes, Tree } from './tree'

// Reads all the records of one game. The website and the server both use this.
//
// 1. The line from a record to the first record of the game. A reply names its parent, thus this needs no index.
// 2. The other records of the game: from the index of the network, and from the repos of the accounts in the game.

/** The addresses of the records that point to a record (see backlinks.ts). */
export type Links = (subject: string, source: string) => Promise<string[]>

/** The accounts that have a record in the game. */
export const authorsIn = (rootUri: string, tree: Tree): string[] =>
  uniq(
    map(
      (node: Node) => node.did,
      filter((node: Node) => rootOf(node).uri === rootUri, values(tree))
    )
  )

/**
 * The records of the game that the index or the repos of its accounts have. With no index, the reader finds only
 * the replies of the accounts that it knows.
 */
export const otherRecords =
  (source: Source, links?: Links) =>
  async (rootUri: string, known: Tree): Promise<Node[]> => {
    const indexed = links
      ? await links(rootUri, TO_ROOT)
          .then(source.nodes)
          .catch(() => [])
      : []
    const polled = await repliesBy(source, 1)(rootUri, authorsIn(rootUri, addNodes(known, indexed)))
    return [...indexed, ...polled]
  }

/** The game that has the record at `uri`: all its records that the reader can find. */
export const readGame =
  (source: Source, links?: Links) =>
  async (uri: string): Promise<Tree> => {
    const line = addNodes({}, await source.line(uri))
    const [first] = values(line)
    return first === undefined ? line : addNodes(line, await otherRecords(source, links)(rootOf(first).uri, line))
  }
