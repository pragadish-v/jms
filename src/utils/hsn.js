// HSN/SAC default helpers for bill and estimate item rows. Settings values are
// used, never hardcoded codes. An empty value, or the automatic default of the
// old category, is replaced when the category changes. A value typed by the
// user is kept as it is.

const clean = (value) => String(value ?? '').trim()

// Goods (spare parts) use the HSN code; every service category uses the SAC code.
export function defaultHsnForCategory(tax, category) {
  const t = tax || {}
  const isSpares = String(category || '').toLowerCase() === 'spares'
  return clean(isSpares ? t.hsnGoods : t.sacServices)
}

// True when the value is empty or equal to the automatic default for the
// category, so it can follow a category change.
export function isAutoHsnValue(value, tax, category) {
  const text = clean(value)
  return text === '' || text === defaultHsnForCategory(tax, category)
}

// HSN/SAC value after a category change. A user-edited value is preserved.
export function nextHsnForCategory(currentValue, tax, previousCategory, nextCategory) {
  if (!isAutoHsnValue(currentValue, tax, previousCategory)) return clean(currentValue)
  return defaultHsnForCategory(tax, nextCategory)
}
