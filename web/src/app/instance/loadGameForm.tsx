'use client'

import { User } from '@supabase/supabase-js'
import { redirect, RedirectType } from 'next/navigation'
import { ChangeEvent, useActionState, useEffect, useState } from 'react'
import { loadInstance, LoadState } from './actions'

type Params = {
  user: User | null
}

export const LoadGameForm = ({ user }: Params) => {
  const [{ error, id }, formAction, isPending] = useActionState(loadInstance, {} as LoadState)
  const [text, setText] = useState('')

  useEffect(() => {
    if (id) redirect(`/instance/${id}`, RedirectType.push)
  }, [id])

  const handleFile = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0]
    if (file) setText(await file.text())
  }

  return (
    <form action={formAction}>
      <p>
        Choose a file that you saved from a game, or paste its commands. This makes a new instance, and you have the
        seats of all players.
      </p>
      <input type="file" accept=".txt,text/plain" aria-label="Saved game file" onChange={handleFile} />
      <br />
      <textarea
        name="commands"
        aria-label="Commands of the saved game"
        rows={8}
        cols={40}
        placeholder={'CONFIG 2 france long\nSTART 12345 R G\n...'}
        value={text}
        onChange={({ target }) => setText(target.value)}
      />
      <br />
      <button type="submit" disabled={user === null || isPending || text.trim() === ''}>
        Load Game
      </button>{' '}
      {error && (
        <span role="alert" style={{ color: '#FF0000' }}>
          {error}
        </span>
      )}
    </form>
  )
}
