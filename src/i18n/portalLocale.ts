// The Portal supplies this bridge per mounted Tianshu instance. It contains language
// preferences only; translations still load through the authenticated Tianshu API.
export type TianshuLocaleHost = {
  getPreferredLocale: () => string | undefined
  connect: (options: {
    locale: string
    locales: readonly string[]
    changeLocale: (locale: string) => Promise<boolean>
  }) => () => void
}

export function getPortalLocaleHost(): TianshuLocaleHost | undefined {
  return (window as Window & {
    $wujie?: {props?: {tianshuLocaleHost?: TianshuLocaleHost}}
  }).$wujie?.props?.tianshuLocaleHost
}
