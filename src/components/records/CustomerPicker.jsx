import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import useDebouncedValue from '../../hooks/useDebouncedValue.js'
import { searchCustomers } from '../../services/firebase/customers.js'
import { recordErrorMessage } from '../../utils/customerVehicle.js'
import { inputClass } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

// Find one customer by name or mobile number (prefix search).
// selected is { id, name } or null. onChange receives the same shape or null.
export default function CustomerPicker({ id = 'customer-picker', selected, onChange }) {
  const [term, setTerm] = useState('')
  const debounced = useDebouncedValue(term, 350)
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (selected) return undefined
    const text = debounced.trim()
    if (!text) {
      setResults([])
      setLoading(false)
      setError('')
      return undefined
    }
    let active = true
    setLoading(true)
    setError('')
    searchCustomers(text)
      .then((items) => {
        if (!active) return
        setResults(items.slice(0, 5))
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(recordErrorMessage(err))
        setResults([])
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [debounced, selected])

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200">
        <p className="min-w-0 truncate text-sm font-medium text-slate-900">{selected.name}</p>
        <button
          type="button"
          onClick={() => {
            onChange(null)
            setTerm('')
            setResults([])
          }}
          className="min-h-10 shrink-0 rounded-lg px-3 text-sm font-medium text-brand-800 ring-1 ring-brand-200 hover:bg-brand-50"
        >
          {t('vehicles.form.customerChange')}
        </button>
      </div>
    )
  }

  return (
    <div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id={id}
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={t('vehicles.form.customerSearch')}
          aria-label={t('vehicles.form.customerSearch')}
          autoComplete="off"
          className={`${inputClass(false)} pl-9`}
        />
      </div>
      {loading && <p className="mt-2 text-xs text-slate-500">{t('records.loading')}</p>}
      {error && (
        <p className="mt-2 text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && debounced.trim() && results.length === 0 && (
        <p className="mt-2 text-xs text-slate-500">{t('customers.noResults')}</p>
      )}
      {results.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
          {results.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onClick={() => {
                  onChange({ id: customer.id, name: customer.name })
                  setResults([])
                }}
                className="flex min-h-12 w-full flex-col items-start justify-center px-3.5 py-2 text-left hover:bg-slate-50"
              >
                <span className="text-sm font-medium text-slate-900">{customer.name}</span>
                <span className="text-xs text-slate-500">
                  {customer.mobile}
                  {customer.address ? ` · ${customer.address}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-slate-500">
        {t('vehicles.form.customerAddHint')}{' '}
        <Link to="/customers/new" className="py-1.5 font-medium text-brand-700 underline">
          {t('customers.new')}
        </Link>
      </p>
    </div>
  )
}
