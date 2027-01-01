import { createClient } from '@/utils/supabase/server'
import { irelandFlag } from '../flags'
import { CreateButton } from '../instance/createButton'
import { LoadGameForm } from '../instance/loadGameForm'
import styles from './games.module.css'
import { NewGame } from './newGame'
import { YourGames } from './yourGames'

// One page for the games of the two platforms. A new game starts on one platform and stays there.
const GamesPage = async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const ireland = await irelandFlag()
  return (
    <>
      <section>
        <h1>Your games</h1>
        <YourGames user={user} />
      </section>
      <section>
        <h2>New game</h2>
        <div className={styles.platforms}>
          <div>
            <h3>
              On <span className={styles.atproto}>atproto</span>
            </h3>
            <p>
              Each move is a record in the data store (PDS) of the player who made it. A reply to an earlier move starts
              a new line of the game.
            </p>
            <NewGame ireland={ireland} />
          </div>
          <div>
            <h3>
              On <span className={styles.server}>this server</span>
            </h3>
            <p>The game is an instance in the Kennerspiel database. An AI can join it through the connector.</p>
            <CreateButton user={user} />
            <details>
              <summary>Load a saved game</summary>
              <LoadGameForm user={user} />
            </details>
          </div>
        </div>
      </section>
    </>
  )
}

export default GamesPage
