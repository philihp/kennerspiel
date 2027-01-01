'use client'

import { useState } from 'react'

import { register } from './actions'

const RegisterPage = () => {
  const [disabled, setDisabled] = useState(false)
  const [color, setColor] = useState('#000000')
  const [response, setResponse] = useState('')

  const signupAndReturn = async (formData: FormData) => {
    setResponse('')
    setDisabled(true)
    const error = await register(formData)
    if (error) {
      setDisabled(false)
      setResponse(error)
      setColor('#FF0000')
      return
    }

    // Supabase gives the same answer when the address already has an account, so that a stranger cannot
    // find out who plays here. This text tells the owner of the address what to do.
    setResponse(
      'A perfect time to check your email inbox. If no email arrives, you may already have an account: log in, or reset your password.'
    )
    setColor('#00AF00')
  }

  const handleEmailChange = () => {
    setDisabled(false)
  }

  return (
    <form action={signupAndReturn}>
      <h1>Register</h1>
      <p>Create an account to create or join an instance. </p>
      <label htmlFor="email">Email:</label>
      <br />
      <input id="email" name="email" type="email" required onChange={handleEmailChange} autoComplete="email" />
      <br />
      <label htmlFor="password">Password:</label>
      <br />
      <input id="password" name="password" type="password" required autoComplete="new-password" />
      <br />
      <label htmlFor="confirm">Confirm:</label>
      <br />
      <input id="confirm" name="confirm" type="password" required autoComplete="new-password" />
      <br />
      <br />
      <button className="primary" type="submit" disabled={disabled}>
        Register
      </button>
      {response && (
        <>
          <svg height="10" width="20">
            <circle cx="10" cy="5" r="5" fill={color} />
          </svg>
          {response}
        </>
      )}
    </form>
  )
}

export default RegisterPage
