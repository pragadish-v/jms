import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, Pencil, Plus } from 'lucide-react'
import { getPartOverview, listMovements } from '../services/firebase/parts.js'
import { isLowStock, partErrorMessage } from '../utils/parts.js'
import { formatCurrency, formatDateTime } from '../utils/format.js'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import StockMovementForm from '../components/records/StockMovementForm.jsx'
import { t } from '../i18n/index.js'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-slate-50'

function SectionCard({ title, children }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
      <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold uppercase tracking-wide text-slate-500 sm:px-5">
        {title}
      </h2>
      {children}
    </section>
  )
}

function signedDelta(value) {
  const num = Number(value) || 0
  return num > 0 ? `+${num}` : String(num)
}

// Part page: details, stock level, stock in / stock out form and the movement
// log. One-time reads only, each list limited to 20.
export default function PartDetailPage() {
  const { partId } = useParams()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [showMovement, setShowMovement] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const moreLock = useRef(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setNotFound(false)
    getPartOverview(partId)
      .then((result) => {
        if (!active) return
        if (!result) {
          setNotFound(true)
          setData(null)
        } else {
          setData(result)
        }
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(partErrorMessage(err))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [partId, reloadKey])

  const loadMore = async () => {
    if (moreLock.current || loadingMore || !data || !data.cursor) return
    moreLock.current = true
    setLoadingMore(true)
    setError('')
    try {
      const page = await listMovements(partId, { cursor: data.cursor })
      setData((current) => ({
        ...current,
        movements: [...current.movements, ...page.items],
        cursor: page.cursor,
      }))
    } catch (err) {
      setError(partErrorMessage(err))
    } finally {
      moreLock.current = false
      setLoadingMore(false)
    }
  }

  if (loading) {
    return (
      <div>
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }
  if (error && !data) {
    return (
      <div>
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    )
  }
  if (notFound || !data) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
        <p className="text-sm font-medium text-slate-900">{t('parts.notFound')}</p>
        <Link to="/parts" className={`${PRIMARY} mt-4`}>
          {t('parts.backToList')}
        </Link>
      </div>
    )
  }

  const { part, movements, cursor } = data
  const low = isLowStock(part)

  return (
    <div>
      <Link
        to="/parts"
        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('parts.backToList')}
      </Link>

      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">
            {part.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {[part.brand, part.partNumber].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/parts/${part.id}/edit`} className={`${SECONDARY} flex-1 sm:flex-none`}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t('parts.edit')}
          </Link>
          <button
            type="button"
            onClick={() => setShowMovement((open) => !open)}
            className={`${PRIMARY} flex-1 sm:flex-none`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('parts.movement.open')}
          </button>
        </div>
      </div>

      {showMovement && (
        <div className="mt-5">
          <StockMovementForm
            partId={part.id}
            onCancel={() => setShowMovement(false)}
            onSaved={(movement) => {
              setShowMovement(false)
              if (!movement) return
              setData((current) => {
                if (!current) return current
                const already = current.movements.some((item) => item.id === movement.id)
                return {
                  ...current,
                  part: { ...current.part, qty: movement.qtyAfter },
                  movements: already ? current.movements : [movement, ...current.movements],
                }
              })
            }}
          />
        </div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200 sm:p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            {t('parts.details')}
          </h2>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">{t('parts.form.brand')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{part.brand || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('parts.form.partNumber')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{part.partNumber || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">{t('parts.form.compatibility')}</dt>
              <dd className="mt-0.5 whitespace-pre-line text-sm text-slate-900">
                {part.compatibility || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('parts.form.purchasePrice')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {formatCurrency(part.purchasePrice ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('parts.form.sellingPrice')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">
                {formatCurrency(part.sellingPrice ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">{t('parts.form.minQty')}</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{part.minQty ?? 0}</dd>
            </div>
          </dl>
        </div>
        <div className="rounded-2xl bg-brand-800 p-5 text-white shadow-card">
          <p className="text-sm text-brand-100">{t('parts.form.qty')}</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight">{part.qty ?? 0}</p>
          {low && (
            <span className="mt-3 inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
              {t('parts.lowStock')}
            </span>
          )}
        </div>
      </div>

      <div className="mt-5">
        <SectionCard title={t('parts.movements')}>
          {movements.length === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500 sm:px-5">{t('parts.movementsEmpty')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {movements.map((movement) => {
                const positive = (Number(movement.delta) || 0) > 0
                return (
                  <li key={movement.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            positive ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                          }`}
                          aria-hidden="true"
                        >
                          {positive ? (
                            <ArrowDownLeft className="h-5 w-5" />
                          ) : (
                            <ArrowUpRight className="h-5 w-5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            {t(`parts.movement.type.${movement.type}`)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatDateTime(movement.createdAt || movement.date)}
                            {movement.reference ? ` · ${movement.reference}` : ''}
                          </p>
                          {movement.reason ? (
                            <p className="mt-1 text-sm text-slate-600">{movement.reason}</p>
                          ) : null}
                          <p className="mt-1 text-xs text-slate-500">
                            {t('parts.movement.qtyAfter')}: {movement.qtyAfter ?? '—'}
                            {movement.createdBy ? ` · ${movement.createdBy}` : ''}
                          </p>
                        </div>
                      </div>
                      <p
                        className={`shrink-0 text-sm font-semibold ${
                          positive ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {signedDelta(movement.delta)}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {cursor && (
            <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className={SECONDARY}
              >
                {loadingMore ? t('records.loading') : t('records.loadMore')}
              </button>
            </div>
          )}
        </SectionCard>
        {error && (
          <div className="mt-3">
            <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
          </div>
        )}
      </div>
    </div>
  )
}
