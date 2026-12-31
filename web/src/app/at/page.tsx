import { irelandFlag } from '../flags'
import { NewGame } from './newGame'
import { YourGames } from './yourGames'

const AtPage = async () => {
  const ireland = await irelandFlag()
  return (
    <>
      <section>
        <h1>Games on atproto</h1>
        <p>
          A game here is a thread of records in the data store (PDS) of each player. The first record has the config of
          the game. The first replies take the seats, and each reply after them is a move that points to the move before
          it. A reply to an earlier move starts a new line of the game, thus a game is a tree.
        </p>
      </section>
      <section>
        <h2>New game</h2>
        <NewGame ireland={ireland} />
      </section>
      <section>
        <h2>Your games</h2>
        <YourGames />
      </section>
    </>
  )
}

export default AtPage
