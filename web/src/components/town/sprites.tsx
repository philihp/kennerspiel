'use client'

import { memo, useEffect, useMemo, useState } from 'react'
import { map, values } from 'ramda'
import classes from './town.module.css'

// The tile pictures are in one sprite file for each level of detail. The page gets a file one time and puts it into
// the document, and each cell is a <use> of one group. Thus `currentColor` in a tile takes the colour of the seat.
type Sheets = Record<number, string>

const requests = new Map<number, Promise<string>>()

const request = (lod: number): Promise<string> => {
  const made = requests.get(lod) ?? fetch(`/town/lod${lod}.svg`).then((response) => response.text())
  requests.set(lod, made)
  return made
}

export const useSprites = (lods: number[]): { sheets: Sheets; ids: Set<string> } => {
  const [sheets, setSheets] = useState<Sheets>({})
  const wanted = lods.join(',')
  useEffect(() => {
    let live = true
    wanted
      .split(',')
      .map(Number)
      .forEach((lod) =>
        request(lod).then((text) => live && setSheets((have) => (have[lod] ? have : { ...have, [lod]: text })))
      )
    return () => {
      live = false
    }
  }, [wanted])
  const ids = useMemo(
    () => new Set(values(sheets).flatMap((text) => map((found) => found[1], [...text.matchAll(/<g id="([^"]+)"/g)]))),
    [sheets]
  )
  return { sheets, ids }
}

export const SpriteSheets = memo(({ sheets }: { sheets: Sheets }) => (
  <div aria-hidden="true" className={classes.sprites}>
    {map(
      ([lod, text]) => (
        <div key={lod} dangerouslySetInnerHTML={{ __html: text }} />
      ),
      Object.entries(sheets)
    )}
  </div>
))
SpriteSheets.displayName = 'SpriteSheets'
