import { redirect } from 'next/navigation'

// the list of atproto games is a part of the one list of games
const AtPage = () => redirect('/games')

export default AtPage
