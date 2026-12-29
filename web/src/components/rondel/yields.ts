import { chain } from 'ramda'
import { match, P } from 'ts-pattern'
import { GameCommandConfigParams, Rondel } from 'hathora-et-labora-game'
import { BuildingEnum } from 'hathora-et-labora-game/dist/types'
import { TokenKey } from './tokenPositions'
import { take } from './values'

export type RondelYield = {
  token: TokenKey
  amount: number
}

// the tokens a player can choose from when they use the building. the Shipping Company and the Cooperage only
// ever go by the joker, everything else can go by its own token or by the joker
const rondelTokens = (id?: string): TokenKey[] =>
  match<string | undefined, TokenKey[]>(id)
    .with(BuildingEnum.Forest, () => ['wood', 'joker'])
    .with(BuildingEnum.Moor, () => ['peat', 'joker'])
    .with(
      P.union(BuildingEnum.ClayMoundR, BuildingEnum.ClayMoundG, BuildingEnum.ClayMoundB, BuildingEnum.ClayMoundW),
      () => ['clay', 'joker']
    )
    .with(
      P.union(BuildingEnum.FarmYardR, BuildingEnum.FarmYardG, BuildingEnum.FarmYardB, BuildingEnum.FarmYardW),
      () => ['sheep', 'grain', 'joker']
    )
    .with(
      P.union(
        BuildingEnum.CloisterOfficeR,
        BuildingEnum.CloisterOfficeG,
        BuildingEnum.CloisterOfficeB,
        BuildingEnum.CloisterOfficeW
      ),
      () => ['coin', 'joker']
    )
    .with(P.union(BuildingEnum.GrapevineA, BuildingEnum.GrapevineB), () => ['grape', 'joker'])
    .with(P.union(BuildingEnum.QuarryA, BuildingEnum.QuarryB), () => ['stone', 'joker'])
    .with(P.union(BuildingEnum.ShippingCompany, BuildingEnum.Cooperage), () => ['joker'])
    .otherwise(() => [])

// how much each token on the rondel would give right now. tokens that are not on the rondel are left out
export const rondelYields = (id?: string, rondel?: Rondel, config?: GameCommandConfigParams): RondelYield[] =>
  rondel === undefined || config === undefined
    ? []
    : chain((token) => {
        const position = rondel[token]
        return position === undefined ? [] : [{ token, amount: take(rondel.pointingBefore, position, config) }]
      }, rondelTokens(id))
