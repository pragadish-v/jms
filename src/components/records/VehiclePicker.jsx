import { useMemo, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { filterVehiclesByTerm } from '../../utils/customerVehicle.js'
import { inputClass } from '../settings/Fields.jsx'
import { t } from '../../i18n/index.js'

// Find a vehicle from the selected customer's list by any part of the
// registration number, make, model or year. Filtering is local, so results
// update as the user types and need no extra reads. selectedId is the saved
// vehicle ID. onSelect receives the vehicle record.
export default function VehiclePicker({
  id = 'vehicle-picker',
  vehicles = [],
  loading = false,
  disabled = false,
  selectedId = '',
  onSelect,
  hasError = false,
}) {
  const [term, setTerm] = useState('')
  const matches = useMemo(() => filterVehiclesByTerm(vehicles, term), [vehicles, term])

  if (!disabled && !loading && vehicles.length === 0) return null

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
          disabled={disabled || loading}
          placeholder={
            disabled
              ? t('jobs.form.chooseVehicle')
              : loading
                ? t('records.loading')
                : t('vehicles.form.searchPlaceholder')
          }
          aria-label={t('vehicles.form.searchPlaceholder')}
          autoComplete="off"
          className={`${inputClass(hasError)} pl-9 disabled:bg-slate-100 disabled:text-slate-500`}
        />
      </div>
      {!disabled && !loading && term.trim() && matches.length === 0 && (
        <p className="mt-2 text-xs text-slate-500" role="status">{t('vehicles.form.noMatch')}</p>
      )}
      {!disabled && !loading && matches.length > 0 && (
        <ul className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl bg-white ring-1 ring-slate-200">
          {matches.map((vehicle) => {
            const isSelected = vehicle.id === selectedId
            const detail = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ')
            return (
              <li key={vehicle.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (onSelect) onSelect(vehicle)
                    setTerm('')
                  }}
                  aria-pressed={isSelected}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2 text-left hover:bg-slate-50 ${
                    isSelected ? 'bg-brand-50' : ''
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium tracking-wide text-slate-900">
                      {vehicle.regNo}
                    </span>
                    {detail && <span className="block truncate text-xs text-slate-500">{detail}</span>}
                  </span>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-brand-800" aria-label={t('vehicles.form.selected')} />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
