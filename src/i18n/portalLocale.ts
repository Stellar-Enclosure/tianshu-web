import {
  getPortalLocaleHost as getSharedPortalLocaleHost,
  type TianshuLocaleHost as SharedTianshuLocaleHost,
} from '@stellar-enclosure/stellar-enclosure-web-shared'

// The Portal supplies this bridge per mounted Tianshu instance. It contains language
// preferences only; translations still load through the authenticated Tianshu API.
export interface TianshuLocaleHost extends SharedTianshuLocaleHost {
  getPreferredLocale: () => string | undefined
  connect: (options: {
    locale: string
    locales: readonly string[]
    changeLocale: (locale: string) => Promise<boolean>
  }) => () => void
}

export function getPortalLocaleHost(): TianshuLocaleHost | undefined {
  return getSharedPortalLocaleHost() as TianshuLocaleHost | undefined
}
