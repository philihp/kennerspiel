import { ResourceEnum } from 'hathora-et-labora-game'
import { filter, values } from 'ramda'
import { describe, expect, it } from '../../testHelpers'
import { isBasicResource, resourceStyle } from '../resourceStyle'

describe('resourceStyle', () => {
  it('finds only the six basic goods', () => {
    expect(filter(isBasicResource, values(ResourceEnum)).sort()).toStrictEqual(['Cl', 'Gn', 'Pn', 'Pt', 'Sh', 'Wo'])
  })

  it('gives a basic good a different border from its processed good', () => {
    expect(resourceStyle(ResourceEnum.Peat)).toMatchObject({ borderWidth: 3, borderColor: '#1f6fd6' })
    expect(resourceStyle(ResourceEnum.Coal)).toMatchObject({ borderWidth: 0.5, borderColor: '#000' })
  })
})
