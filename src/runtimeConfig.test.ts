import {readFileSync} from 'node:fs'
import {afterEach, describe, expect, it} from 'vitest'
import {runtimeOAuthConfig} from './runtimeConfig'

afterEach(() => { delete window.__STELLAR_CONFIG__ })

describe('deployment OAuth configuration', () => {
  it('uses the runtime object before the build-time fallback', () => {
    const oauthConfig = {activeResource: 'runtime', registrations: []}
    window.__STELLAR_CONFIG__ = {oauthConfig}
    expect(runtimeOAuthConfig('build-time')).toBe(JSON.stringify(oauthConfig))
  })

  it('uses a runtime JSON string directly', () => {
    window.__STELLAR_CONFIG__ = {oauthConfig: '{"activeResource":"runtime"}'}
    expect(runtimeOAuthConfig('build-time')).toBe('{"activeResource":"runtime"}')
  })

  it.each([undefined, null, '', '  '])('falls back when the runtime value is %s', oauthConfig => {
    window.__STELLAR_CONFIG__ = {oauthConfig}
    expect(runtimeOAuthConfig('build-time')).toBe('build-time')
  })

  it('falls back when the deployment has no runtime configuration', () => {
    expect(runtimeOAuthConfig('build-time')).toBe('build-time')
    expect(runtimeOAuthConfig(undefined)).toBeUndefined()
  })

  it.each([false, 42, []])('rejects an unsupported configured value %s', oauthConfig => {
    window.__STELLAR_CONFIG__ = {oauthConfig}
    expect(() => runtimeOAuthConfig('build-time')).toThrow('STELLAR_OAUTH_CONFIG_INVALID')
  })

  it('loads the runtime script before the application module', () => {
    const html = readFileSync('index.html', 'utf8')
    const runtime = html.indexOf('<script src="%BASE_URL%config.js" vite-ignore></script>')
    expect(runtime).toBeGreaterThan(-1)
    expect(runtime).toBeLessThan(html.indexOf('<script type="module"'))
  })
})
