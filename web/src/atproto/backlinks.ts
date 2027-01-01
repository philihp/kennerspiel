import { map } from 'ramda'
import { atUri, AtUri, MOVE } from './records'
import { Http, query } from './source'

// A PDS can list the records of one account, but not the replies of other accounts to a record.
// Constellation (https://constellation.microcosm.blue) is a public index of the links between all records of the
// network. It answers "which records point to this record?", which is what a reader needs to find new replies.
// The index is a cache of public data: a different index, or our own, can replace it.

export const CONSTELLATION = 'https://constellation.microcosm.blue'

// where a move names the first record of its game, and where it names its parent
export const TO_ROOT = `${MOVE}:reply.root.uri`
export const TO_PARENT = `${MOVE}:reply.parent.uri`

const PAGE = 100
const MAX_PAGES = 20

type Backlinks = { total?: number; records?: AtUri[]; cursor?: string | null }

export const backlinksUrl = (base: string, subject: string, source: string, cursor?: string): string =>
  `${base}/xrpc/blue.microcosm.links.getBacklinks?${query({ subject, source, limit: String(PAGE), cursor })}`

/** The addresses of the records that point to a record. */
export const backlinks =
  (http: Http, base = CONSTELLATION) =>
  async (subject: string, source: string, cursor?: string, pages = MAX_PAGES): Promise<string[]> => {
    const page = (await http(backlinksUrl(base, subject, source, cursor))) as Backlinks
    const found = map(atUri, page.records ?? [])
    return pages <= 1 || !page.cursor
      ? found
      : [...found, ...(await backlinks(http, base)(subject, source, page.cursor, pages - 1))]
  }
