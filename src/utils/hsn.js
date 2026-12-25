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

// The item kind for a category. Goods use HSN, services use SAC.
//
// Goods are the parts categories: spares and machineries. Labour, tinkering
// and painting are work done in the workshop, so they are services. The old
// code checked only 'spares', so every machineries line printed SAC even when
// it was a part. That is the reported PDF bug.
// Unknown or missing categories default to services (SAC).
export const GOODS_CATEGORIES = new Set(['spares', 'machineries'])
export const SERVICE_CATEGORIES_SET = new Set(['labour', 'tinkering', 'painting'])

export function isGoodsCategory(category) {
  return GOODS_CATEGORIES.has(String(category || '').trim().toLowerCase())
}

export function itemClassification(category) {
  return isGoodsCategory(category) ? 'goods' : 'services'
}

// Does a saved code belong to this item? We never guess from the code alone:
// a code can be a valid 6-digit HSN and a valid 6-digit SAC at once. The
// category decides. Return true only for an empty or missing code.
export function isCodeForCategory(code, category) {
  const value = String(code ?? '').trim()
  return value === ''
}

// HSN/SAC value after a category change. A user-edited value is preserved.
export function nextHsnForCategory(currentValue, tax, previousCategory, nextCategory) {
  if (!isAutoHsnValue(currentValue, tax, previousCategory)) return clean(currentValue)
  return defaultHsnForCategory(tax, nextCategory)
}
