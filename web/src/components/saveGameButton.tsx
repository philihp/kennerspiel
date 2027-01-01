import { DownloadIcon } from 'lucide-react'
import { useInstanceContext } from '@/context/InstanceContext'
import { savedGameName, saveGame } from '@/utils/savedGame'

const LABEL = 'Save game to a file'

// saves the game at the move that shows now, thus a player can rewind and save an earlier position
export const SaveGameButton = () => {
  const { instance, commands } = useInstanceContext()

  const handleSave = () => {
    const url = URL.createObjectURL(new Blob([saveGame(commands)], { type: 'text/plain' }))
    Object.assign(document.createElement('a'), { href: url, download: savedGameName(instance.id, commands) }).click()
    // the browser reads the URL after the click
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <button type="button" title={LABEL} aria-label={LABEL} onClick={handleSave}>
      <DownloadIcon size={16} />
    </button>
  )
}
