import en from './en.js'

const dictionaries = { en }

let current = 'en'

export function setLanguage(code) {
  if (dictionaries[code]) current = code
}

export function t(key, vars) {
  const dict = dictionaries[current] || en
  let text = dict[key] ?? en[key] ?? key
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value))
    }
  }
  return text
}
