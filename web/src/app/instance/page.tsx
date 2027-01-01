import { redirect } from 'next/navigation'

// the list of instances is a part of the one list of games
const InstancePage = () => redirect('/games')

export default InstancePage
