import {readFileSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

const manifestOption = process.argv.indexOf('--manifest')
if (manifestOption < 0 || !process.argv[manifestOption + 1]) throw new Error('--manifest must identify a compiled Tianshu source manifest')
const manifest = JSON.parse(readFileSync(resolve(process.argv[manifestOption + 1]), 'utf8'))
if (manifest.producer?.id !== 'tianshu-java') throw new Error('Expected the tianshu-service source manifest')
const catalogs = {}
for (const message of manifest.messages) {
  if (message.pageCode === 'tianshu.permissions') continue
  catalogs[message.pageCode] ??= {}
  for (const [locale, value] of Object.entries(message.defaults)) {
    catalogs[message.pageCode][locale] ??= {}
    catalogs[message.pageCode][locale][message.key] = value
  }
}
// The front-end source declarations are static JSON arguments, just like the backend source catalogs.
const declarations = readFileSync(resolve(import.meta.dirname, '../src/permissions/messages.ts'), 'utf8')
const messages = JSON.parse(declarations.split('defineMessages(')[1].split(' as const)')[0])
for (const message of messages) {
  catalogs[message.pageCode] ??= {}
  for (const [locale, value] of Object.entries(message.defaults)) {
    catalogs[message.pageCode][locale] ??= {}
    catalogs[message.pageCode][locale][message.key] = value
  }
}
const valuesFor = option => process.argv.flatMap((value, index) => {
  if (value !== option) return []
  const next = process.argv[index + 1]
  if (!next || next.startsWith('--')) throw new Error(option + ' requires a value')
  return [next]
})
const pages = valuesFor('--page')
const messagesToSync = valuesFor('--message')
const output = resolve(import.meta.dirname, '../src/test/i18nCatalogs.json')
const previous = JSON.parse(readFileSync(output, 'utf8'))
const preserveOrder = (value, prior = {}) => Object.fromEntries([
  ...Object.keys(prior).filter(key => Object.hasOwn(value, key)),
  ...Object.keys(value).filter(key => !Object.hasOwn(prior, key)).sort(),
].map(key => [key, typeof value[key] === 'object' ? preserveOrder(value[key], prior[key]) : value[key]]))
let selected = catalogs
if (pages.length || messagesToSync.length) {
  selected = JSON.parse(JSON.stringify(previous))
  for (const page of pages) {
    const source = manifest.messages.filter(message => message.pageCode === page)
    if (!source.length) throw new Error('Source manifest has no page ' + page)
    selected[page] = {}
    for (const message of source) {
      for (const [locale, value] of Object.entries(message.defaults)) {
        selected[page][locale] ??= {}
        selected[page][locale][message.key] = value
      }
    }
  }
  for (const identity of messagesToSync) {
    const [page, key, extra] = identity.split(':')
    if (!page || !key || extra) throw new Error('--message must be pageCode:key')
    const source = manifest.messages.filter(message => message.pageCode === page && message.key === key)
    if (source.length !== 1) throw new Error('Source manifest must have exactly one message ' + identity)
    selected[page] ??= {}
    for (const language of Object.values(selected[page])) delete language[key]
    for (const [locale, value] of Object.entries(source[0].defaults)) {
      selected[page][locale] ??= {}
      selected[page][locale][key] = value
    }
  }
}
const content = JSON.stringify(preserveOrder(selected, previous), null, 2) + '\n'
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== content) throw new Error('Translation test fixtures are out of sync with the server catalog')
} else {
  writeFileSync(output, content)
}
