import { completeNativeOAuthSignIn } from '@/lib/nativeOAuth'

const redirectTo = 'myapp://auth/callback'

function setup(callback: { type: string; url?: string } = {
  type: 'success',
  url: `${redirectTo}#access_token=access%2Btoken%2Fvalue&refresh_token=refresh%2Btoken%3D`,
}) {
  const auth = {
    signInWithOAuth: jest.fn().mockResolvedValue({ data: { url: 'https://example.supabase.co/auth/v1/authorize' }, error: null }),
    setSession: jest.fn().mockResolvedValue({ data: { session: { access_token: 'access+token/value' } }, error: null }),
    exchangeCodeForSession: jest.fn().mockResolvedValue({ error: null }),
  }
  const openAuthSession = jest.fn().mockResolvedValue(callback)
  const signIn = (provider: 'google' | 'apple' = 'google') =>
    completeNativeOAuthSignIn(
      provider,
      redirectTo,
      auth as unknown as Parameters<typeof completeNativeOAuthSignIn>[2],
      openAuthSession,
    )
  return { auth, openAuthSession, signIn }
}

describe('native OAuth session', () => {
  it.each(['google', 'apple'] as const)('establishes a %s session from encoded fragment tokens', async (provider) => {
    const { auth, openAuthSession, signIn } = setup()

    await signIn(provider)

    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider,
      options: { redirectTo, skipBrowserRedirect: true },
    })
    expect(openAuthSession).toHaveBeenCalledWith('https://example.supabase.co/auth/v1/authorize', redirectTo)
    expect(auth.setSession).toHaveBeenCalledWith({
      access_token: 'access+token/value',
      refresh_token: 'refresh+token=',
    })
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled()
  })

  it.each(['cancel', 'dismiss'])(`ignores a %s browser result`, async (type) => {
    const { auth, signIn } = setup({ type })

    await expect(signIn()).resolves.toBeUndefined()
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it.each([
    `${redirectTo}#access_token=only-access`,
    `${redirectTo}#refresh_token=only-refresh`,
    'not-a-valid-url',
    'otherapp://auth/callback#access_token=access&refresh_token=refresh',
    'myapp://other/callback#access_token=access&refresh_token=refresh',
    'myapp://auth/other#access_token=access&refresh_token=refresh',
    'myapp://auth/callback-evil#access_token=access&refresh_token=refresh',
    `${redirectTo}#access_token=%ZZ&refresh_token=refresh`,
  ])('rejects a malformed callback without starting a session: %s', async (url) => {
    const { auth, signIn } = setup({ type: 'success', url })

    await expect(signIn()).rejects.toThrow('Could not finish sign-in. Please try again.')
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it('handles an OAuth provider rejection before opening the browser', async () => {
    const { auth, openAuthSession, signIn } = setup()
    auth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: new Error('Provider unavailable') })

    await expect(signIn()).rejects.toThrow('Provider unavailable')
    expect(openAuthSession).not.toHaveBeenCalled()
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it.each([
    `${redirectTo}?error=access_denied&error_description=Provider%20denied`,
    `${redirectTo}#error=access_denied&error_description=Provider%20denied`,
  ])('handles a provider error without starting a session: %s', async (url) => {
    const { auth, signIn } = setup({ type: 'success', url })

    await expect(signIn()).rejects.toThrow('Sign in was not completed. Please try again.')
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it('reports a session establishment failure without exposing tokens', async () => {
    const { auth, signIn } = setup()
    auth.setSession.mockResolvedValue({ data: { session: null }, error: new Error('session failed') })

    await expect(signIn()).rejects.toThrow('Could not finish sign-in. Please try again.')
  })

  it('handles a rejected session request without exposing tokens', async () => {
    const { auth, signIn } = setup()
    auth.setSession.mockRejectedValue(new Error('request failed'))

    await expect(signIn()).rejects.toThrow('Could not finish sign-in. Please try again.')
  })

  it('does not expose a callback URL from a browser error', async () => {
    const { openAuthSession, signIn } = setup()
    openAuthSession.mockRejectedValue(new Error(`${redirectTo}#access_token=sensitive&refresh_token=sensitive`))

    await expect(signIn()).rejects.toThrow('Could not finish sign-in. Please try again.')
  })
})
