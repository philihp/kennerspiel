import { ResourceEnum } from '@kennerspiel/ora'
import { filter, includes, pick, reject, values } from 'ramda'
import { describe, expect, it } from '../../testHelpers'
import { isBasicResource, resourceStyle } from '../resourceStyle'

describe('resourceStyle', () => {
  it('finds only the six basic goods', () => {
    expect(filter(isBasicResource, values(ResourceEnum)).sort()).toStrictEqual(['Cl', 'Gn', 'Pn', 'Pt', 'Sh', 'Wo'])
  })

  it('gives the white glow only to the advanced goods', () => {
    const hasGlow = (type: string) => includes('drop-shadow', resourceStyle(type).filter ?? '')
    expect(reject(hasGlow, values(ResourceEnum))).toStrictEqual(filter(isBasicResource, values(ResourceEnum)))
  })

  it('gives all goods the same border', () => {
    const border = pick(['borderWidth', 'borderColor', 'borderStyle', 'borderRadius'])
    expect(border(resourceStyle(ResourceEnum.Peat))).toStrictEqual(border(resourceStyle(ResourceEnum.Coal)))
  })
})
