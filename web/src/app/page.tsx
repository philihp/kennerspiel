import Link from 'next/link'
import styles from './home.module.css'

const ORA_ET_LABORA = 'https://amzn.to/3P1UYDe'

const Home = () => {
  return (
    <main>
      <h1>Play Ora et Labora in your browser</h1>
      <p className={styles.lead}>
        Hi! This is a place to play turn-based open-information and deterministic board games on virtual tables with
        minimal client overhead. I started out with Uwe Rosenberg&apos;s game{' '}
        <Link href={ORA_ET_LABORA}>Ora et Labora</Link>, and I&apos;ve been having fun teaching Claude how to play it
        with me. It&apos;s a work in progress, but playable right now.
      </p>

      <h2>The game</h2>
      <p className={styles.lead}>
        <Link href={ORA_ET_LABORA}>Ora et Labora</Link> is a game for 1 to 4 players. Each player is the head of a
        monastery in the Middle Ages. You send your prior and your lay brothers to buildings, you collect goods from a
        production wheel, and you build out your land. There is no luck and no hidden information. You can play the
        France or the Ireland set of buildings, as a long or a short game.
      </p>
      <p className={styles.lead}>
        This site is not a replacement for the box. If you like the game,{' '}
        <Link href={ORA_ET_LABORA}>buy Ora et Labora</Link>.
      </p>

      <hr />
      <h2>How to play here</h2>
      <div className={styles.ways}>
        <div>
          <h3>Alone</h3>
          <p>Play the solo game, or the Robbins solo variant, at your own speed.</p>
        </div>
        <div>
          <h3>With friends</h3>
          <p>Make a game and share its link. Each person takes a color. You take your turn when you have time.</p>
        </div>
        <div>
          <h3>With an AI</h3>
          <p>
            Connect Claude or ChatGPT to this site and give it the link of your game. It can play one color or more.{' '}
            <Link href="#ai">How to connect an AI</Link>
          </p>
        </div>
      </div>
      <p>
        <Link href="/games">Go to your games</Link> to start one.
      </p>

      <hr />
      <h2>Where your games live</h2>
      <p className={styles.lead}>
        There are two ways to play, and they are two different platforms. A game starts on one platform and stays there.
        The Sign in button at the top of the page shows the two.
      </p>
      <div className={styles.ways}>
        <div>
          <h3>
            On <span className={styles.atproto}>atproto</span>
          </h3>
          <p>
            Sign in with a Bluesky handle or a handle on a different PDS. Each move is a record in the data store of the
            player who made it, and this site keeps no copy.
          </p>
        </div>
        <div>
          <h3>
            On <span className={styles.server}>this server</span>
          </h3>
          <p>
            Log in with an email and a password. Your games are instances in the Kennerspiel database. This is the
            platform that the AI connector uses.
          </p>
        </div>
      </div>

      <hr />
      <h2 id="ai">Connect AI to Kennerspiel</h2>
      <ul>
        <li>
          <strong>(Claude)</strong> Customize → Connectors → Add Custom Connector.
        </li>
        <li>
          <strong>(ChatGPT)</strong> Settings → Apps (or Apps & connectors) → Enable Developer mode if prompted. → Click
          Create App (or Add custom connector on some accounts).
        </li>
        <li>
          <strong>(Claude CLI)</strong>{' '}
          <code>claude mcp add --transport http kennerspiel https://kennerspiel.com/api/mcp</code>
        </li>
      </ul>

      <h3>Play a game with AI</h3>
      <p>
        Create an instance on this server from <Link href="/games">your games</Link>, and during setup give your AI the
        instance ID. You can say something like
      </p>
      <blockquote>
        Please join https://kennerspiel.com/instance/ff801bac-4070-4870-93d2-b80190be9000 and play as green and white
      </blockquote>
      <p>
        Your AI can play as multiple players, and should play according to an internally developed{' '}
        <Link href="https://github.com/philihp/kennerspiel/blob/main/docs/ora-et-labora-strategy-SKILL.md">skill</Link>,
        which your AI can access through the connector.
      </p>

      <p>
        Source code is available at{' '}
        <Link href="https://github.com/philihp/kennerspiel">github.com/philihp/kennerspiel</Link>
      </p>
    </main>
  )
}

export default Home
