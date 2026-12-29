import { basicResources } from 'hathora-et-labora-game/dist/board/resource'
import { always, flip, ifElse, includes } from 'ramda'
import type { CSSProperties } from 'react'

const tileStyle: CSSProperties = {
  display: 'inline',
  margin: 0.5,
  borderWidth: 0.5,
  borderRadius: 4,
  borderColor: '#000',
  borderStyle: 'solid',
}

// Blue, because no resource picture has a blue background. The page uses border-box, so the tile keeps its size.
const basicTileStyle: CSSProperties = {
  ...tileStyle,
  borderWidth: 3,
  borderColor: '#1f6fd6',
}

export const isBasicResource: (type: string) => boolean = flip(includes)(basicResources as string[])

export const resourceStyle: (type: string) => CSSProperties = ifElse(
  isBasicResource,
  always(basicTileStyle),
  always(tileStyle)
)
