'use server'

import { createClient } from '@/utils/supabase/server'

export const emailUsed = async (email: string) =>
  (await (await createClient()).from('profile').select('count').eq('email', email).maybeSingle()).data?.count !== 0

export const register = async (formData: FormData, captchaToken?: string) => {
  const email = formData.get('email') as string
  const password = formData.get('password') as string
  const confirm = formData.get('confirm') as string

  if (password !== confirm) {
    return 'Passwords do not match.'
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.signUp({ email, password, options: { captchaToken } })

  if (authError || !user) {
    return authError?.message
  }

  // The database makes the profile row, with a trigger on auth.users. This code cannot, because
  // there is no session until the person confirms the email address, and so the row-level security
  // on profile rejects the write.
}
