import { basicResources } from '@kennerspiel/ora/dist/board/resource'
import { always, flip, ifElse, includes, join, repeat } from 'ramda'
import type { CSSProperties } from 'react'

const tileStyle: CSSProperties = {
  display: 'inline',
  margin: 0.5,
  borderWidth: 0.5,
  borderRadius: 4,
  borderColor: '#000',
  borderStyle: 'solid',
}

// On top, so that the glow of the next tile does not cover the edge of a basic good.
const basicTileStyle: CSSProperties = {
  ...tileStyle,
  position: 'relative',
  zIndex: 1,
}

// Three layers, because one white shadow is almost invisible on the light grey page.
const advancedTileStyle: CSSProperties = {
  ...tileStyle,
  filter: join(' ', repeat('drop-shadow(0 0 2px #fff)', 3)),
}

export const isBasicResource: (type: string) => boolean = flip(includes)(basicResources as string[])

export const resourceStyle: (type: string) => CSSProperties = ifElse(
  isBasicResource,
  always(basicTileStyle),
  always(advancedTileStyle)
)
