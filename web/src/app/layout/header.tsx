import Link from 'next/link'
import { createClient } from '@/utils/supabase/server'
import { Accounts } from './accounts'
import styles from './header.module.css'
import { Presence } from './presence'

const Header = async () => {
  const supabase = await createClient()

  const {
    data: { user },
    // error,
  } = await supabase.auth.getUser()

  // an anonymous user has no email to show
  const server = user?.email === undefined ? undefined : user.is_anonymous ? 'a guest' : user.email

  return (
    <header className={styles.header}>
      <span>
        <Presence user={user} />
        <Link href="/" className={styles.wordmark}>
          {process.env.NODE_ENV === 'development' ? process.env.NODE_ENV : 'Kennerspiel'}
        </Link>
      </span>
      <Link href="/games">Games</Link>
      <span className={styles.spacer} />
      <Accounts server={server} />
    </header>
  )
}
export default Header
