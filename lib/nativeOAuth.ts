import type { SupabaseClient } from '@supabase/supabase-js'
import type { WebBrowserAuthSessionResult } from 'expo-web-browser'

type OAuthAuthClient = Pick<SupabaseClient['auth'], 'signInWithOAuth' | 'setSession'>
type OpenAuthSession = (url: string, redirectTo: string) => Promise<WebBrowserAuthSessionResult>

export async function completeNativeOAuthSignIn(
  provider: 'google' | 'apple',
  redirectTo: string,
  auth: OAuthAuthClient,
  openAuthSession: OpenAuthSession,
): Promise<void> {
  const { data, error } = await auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: true },
  })
  if (error) throw error
  if (!data.url) throw new Error('No OAuth URL returned.')

  let result: WebBrowserAuthSessionResult
  try {
    result = await openAuthSession(data.url, redirectTo)
  } catch {
    throw new Error('Could not finish sign-in. Please try again.')
  }
  if (result.type !== 'success') return

  const suffix = result.url.startsWith(redirectTo)
    ? result.url.slice(redirectTo.length)
    : ''
  if (!suffix || (suffix[0] !== '#' && suffix[0] !== '?') || /%(?![0-9a-fA-F]{2})/.test(suffix)) {
    throw new Error('Could not finish sign-in. Please try again.')
  }

  let query: URLSearchParams
  let fragment: URLSearchParams
  try {
    const hashIndex = suffix.indexOf('#')
    query = new URLSearchParams(suffix[0] === '?'
      ? suffix.slice(1, hashIndex < 0 ? undefined : hashIndex)
      : '')
    fragment = new URLSearchParams(hashIndex < 0 ? '' : suffix.slice(hashIndex + 1))
  } catch {
    throw new Error('Could not finish sign-in. Please try again.')
  }

  if (query.has('error') || fragment.has('error')) {
    throw new Error('Sign in was not completed. Please try again.')
  }

  const accessToken = fragment.get('access_token')
  const refreshToken = fragment.get('refresh_token')
  if (!accessToken || !refreshToken) {
    throw new Error('Could not finish sign-in. Please try again.')
  }

  try {
    const { data: sessionData, error: sessionError } = await auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    })
    if (sessionError || !sessionData.session) {
      throw new Error('Could not finish sign-in. Please try again.')
    }
  } catch {
    throw new Error('Could not finish sign-in. Please try again.')
  }
}
