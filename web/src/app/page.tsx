import Image, { getImageProps } from 'next/image'
import Link from 'next/link'
import { Fragment, ReactNode } from 'react'
import { Clergy } from '@/components/clergy'
import styles from './home.module.css'

const ORA_ET_LABORA = 'https://amzn.to/3P1UYDe'
const STRATEGY_SKILL = 'https://github.com/philihp/kennerspiel/blob/main/docs/ora-et-labora-strategy-SKILL.md'
const SOURCE = 'https://github.com/philihp/kennerspiel'

// The pictures in /home are drawings of our own. A tile is a vector drawing, thus the site sends it as it is.
// A tile is 268 wide. Its height is 210, or 276 for a high building.
type Tile = { file: string; alt?: string; height?: number }

const TilePicture = ({ file, alt = '', height = 210 }: Tile) => (
  <Image src={`/home/${file}.svg`} alt={alt} width={268} height={height} unoptimized />
)

const TOWN_ALT =
  'A town of the game, seen from above. A cloister is in the middle, with houses and workshops around it. Mountains are behind the town and boats sail on the sea.'

// The town has a wide picture, and a picture for a narrow screen that shows the middle of the town.
const townProps = (src: string, width: number, height: number) =>
  getImageProps({ src, width, height, alt: TOWN_ALT, sizes: '100vw', fetchPriority: 'high', loading: 'eager' }).props

const Town = () => {
  const { srcSet: narrow } = townProps('/home/town-small.webp', 1420, 1100)
  const wide = townProps('/home/town.webp', 2880, 1260)
  return (
    <picture>
      <source media="(max-width: 760px)" srcSet={narrow} sizes="100vw" width={1420} height={1100} />
      {/* oxlint-disable-next-line nextjs/no-img-element -- a picture element needs an img, and next/image made its sources */}
      <img {...wide} alt={TOWN_ALT} className={styles.town} />
    </picture>
  )
}

type Way = Tile & {
  title: string
  // the clergy at the table: PRI is a prior, LB1 and LB2 are lay brothers, and the last letter is the color
  seats: string[]
  text: ReactNode
}

const WAYS: Way[] = [
  {
    title: 'Alone',
    file: 'forest-hut',
    alt: 'A hut in a forest',
    seats: ['PRIR', 'LB1R', 'LB2R'],
    text: 'Play the solo game, or the Robbins solo variant, at your own speed.',
  },
  {
    title: 'With friends',
    file: 'market-town',
    alt: 'A small town with market stalls',
    seats: ['PRIR', 'PRIG', 'PRIB', 'PRIW'],
    text: 'Make a game and share its link. Each person takes a color. You take your turn when you have time.',
  },
  {
    title: 'With an AI',
    file: 'chamber-of-wonders',
    alt: 'The Chamber of Wonders, a small building with six sides',
    seats: ['PRIR', 'PRIG', 'PRIW'],
    text: (
      <>
        Connect Claude or ChatGPT to this site and give it the link of your game. It can play one color or more.{' '}
        <Link href="#ai">How to connect an AI</Link>
      </>
    ),
  },
]

const Seats = ({ seats }: { seats: string[] }) => (
  <span className={styles.seats} aria-hidden="true">
    {seats.map((id) => (
      <Clergy key={id} id={id} />
    ))}
  </span>
)

// A step of a chain is a good (a square tile in /home/goods), or the building that makes the next good.
type Step = { name: string; good?: string; building?: Tile }

// Each chain starts with a good from the land.
const CHAINS: Step[][] = [
  [
    { name: 'Grain', good: 'grain' },
    { name: 'Windmill', building: { file: 'windmill', height: 276 } },
    { name: 'Flour', good: 'flour' },
    { name: 'Bakery', building: { file: 'bakery' } },
    { name: 'Bread', good: 'bread' },
  ],
  [
    { name: 'Grapes', good: 'grapes' },
    { name: 'Winery', building: { file: 'winery' } },
    { name: 'Wine', good: 'wine' },
  ],
]

// The name below the picture says what the picture shows, thus the picture has no text of its own.
const StepPicture = ({ name, good, building }: Step) => (
  <span className={good ? styles.good : styles.building}>
    {good && <Image src={`/home/goods/${good}.svg`} alt="" width={100} height={100} unoptimized />}
    {building && <TilePicture {...building} />}
    {name}
  </span>
)

// The arrow has the height of a goods tile, so that the two stay in a line at each size of the page.
const Arrow = () => (
  <span className={styles.arrow} aria-hidden="true">
    <svg viewBox="0 0 24 64">
      <path d="M3 32h17m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
    &nbsp;
  </span>
)

// The chains are the rows of one grid, so that a short chain has the same scale as a long chain.
const Chain = ({ steps }: { steps: Step[] }) => (
  <div className={styles.chain}>
    {steps.map((step, index) => (
      <Fragment key={step.name}>
        {index > 0 && <Arrow />}
        <StepPicture {...step} />
      </Fragment>
    ))}
  </div>
)

const Home = () => {
  return (
    <main className={styles.home}>
      <section className={styles.hero}>
        <Town />
        <div className={styles.welcome}>
          <h1>Want to play a game?</h1>
          <p>
            Hi! This is a place to play Uwe Rosenberg&apos;s game <Link href={ORA_ET_LABORA}>Ora et Labora</Link> in
            your browser. You can play alone, with friends, or with an AI. It&apos;s a work in progress, but playable
            right now.
          </p>
          <p className={styles.actions}>
            <Link href="/games" className={`primary ${styles.start}`}>
              Start a game
            </Link>
            <Link href="#game">What is the game?</Link>
          </p>
        </div>
      </section>

      <section id="ways">
        <h2>Three ways to play</h2>
        <div className={styles.ways}>
          {WAYS.map(({ title, seats, text, ...tile }) => (
            <div key={title} className={styles.way}>
              <TilePicture {...tile} />
              <div className={styles.title}>
                <h3>{title}</h3>
                <Seats seats={seats} />
              </div>
              <p>{text}</p>
            </div>
          ))}
        </div>
        <p>
          <Link href="/games">Go to your games</Link> to start one.
        </p>
      </section>

      <hr />
      <section id="game">
        <h2>The game</h2>
        <p className={styles.lead}>
          <Link href={ORA_ET_LABORA}>Ora et Labora</Link> is a game by Uwe Rosenberg for 1 to 4 players. Each player is
          the head of a monastery in the Middle Ages. It uses a similar tileset to Le Havre, and the rondel device would
          go on to be used in Glass Road and Black Forest.
        </p>
        <div className={styles.figures}>
          <figure>
            <Image
              className={styles.wheel}
              src="/home/wheel.svg"
              alt="The rondel: a wheel with 13 parts. Goods tokens lie on the parts, and an arm shows a number for each part."
              width={428}
              height={428}
              unoptimized
            />
            <figcaption>
              The rondel. The arm moves one step each round. Then each good that stays on the wheel gives more.
            </figcaption>
          </figure>
          <figure>
            <div className={styles.chains}>
              {CHAINS.map((steps) => (
                <Chain key={steps[0].name} steps={steps} />
              ))}
            </div>
            <figcaption>
              Each building does one job. The windmill makes flour from grain, and the bakery makes bread from flour.
              The winery makes wine from grapes.
            </figcaption>
          </figure>
        </div>
      </section>

      <hr />
      <section id="ai" className={styles.ai}>
        <TilePicture file="scriptorium" />
        <h2>Connect AI to Kennerspiel</h2>
        <p className={styles.lead}>
          I&apos;ve been having fun teaching Claude how to play with me. You can do the same.
        </p>
        <ul>
          <li>
            <strong>(Claude)</strong> Customize → Connectors → Add Custom Connector.
          </li>
          <li>
            <strong>(ChatGPT)</strong> Settings → Apps (or Apps & connectors) → Enable Developer mode if prompted. →
            Click Create App (or Add custom connector on some accounts).
          </li>
          <li>
            <strong>(Claude CLI)</strong>{' '}
            <code>claude mcp add --transport http kennerspiel https://kennerspiel.com/api/mcp</code>
          </li>
        </ul>

        <h3>Play a game with AI</h3>
        <p>
          Create an instance on this server from <Link href="/games">your games</Link>, and during setup give your AI
          the instance ID. You can say something like
        </p>
        {/* the red player speaks to the AI, which then plays green and white */}
        <div className={styles.talk}>
          <Seats seats={['PRIR']} />
          <blockquote>
            Please join https://kennerspiel.com/instance/ff801bac-4070-4870-93d2-b80190be9000 and play as green and
            white
          </blockquote>
          <Seats seats={['PRIG', 'PRIW']} />
        </div>
        <p>
          Your AI can play as multiple players, and should play according to an internally developed{' '}
          <Link href={STRATEGY_SKILL}>skill</Link>, which your AI can access through the connector.
        </p>
      </section>

      <hr />
      <section>
        <h2>Where your games live</h2>
        <p className={styles.lead}>
          There are two ways to play, and they are two different platforms. A game starts on one platform and stays
          there. The Sign in button at the top of the page shows the two.
        </p>
        <div className={styles.platforms}>
          <div>
            <TilePicture file="cottage" />
            <h3>
              On <span className={styles.atproto}>atproto</span>
            </h3>
            <p>
              Sign in with a Bluesky handle or a handle on a different PDS. Each move is a record in the data store of
              the player who made it, and this site keeps no copy.
            </p>
          </div>
          <div>
            <TilePicture file="castle" height={276} />
            <h3>
              On <span className={styles.server}>this server</span>
            </h3>
            <p>
              Log in with an email and a password. Your games are instances in the Kennerspiel database. This is the
              platform that the AI connector uses.
            </p>
          </div>
        </div>
      </section>

      <hr />
      <p className={styles.lead}>
        Kennerspiel is a place to play turn-based open-information and deterministic board games on virtual tables with
        minimal client overhead. I started out with Ora et Labora. Source code is available at{' '}
        <Link href={SOURCE}>github.com/philihp/kennerspiel</Link>
      </p>
    </main>
  )
}

export default Home
