import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getPart } from '../services/firebase/parts.js'
import { partErrorMessage } from '../utils/parts.js'
import PartForm from '../components/records/PartForm.jsx'
import LoadError from '../components/records/LoadError.jsx'
import LoadingCard from '../components/records/LoadingCard.jsx'
import { t } from '../i18n/index.js'

const text = (value) => (value === null || value === undefined ? '' : String(value))

export default function PartEditPage() {
  const { partId } = useParams()
  const [part, setPart] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    getPart(partId)
      .then((result) => {
        if (!active) return
        setPart(result)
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

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl">
        <LoadingCard label={t('records.loading')} />
      </div>
    )
  }
  if (error) {
    return (
      <div className="mx-auto max-w-2xl">
        <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      </div>
    )
  }
  if (!part) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl bg-white p-6 shadow-card ring-1 ring-slate-200">
          <p className="text-sm font-medium text-slate-900">{t('parts.notFound')}</p>
          <Link
            to="/parts"
            className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-800 px-5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            {t('parts.backToList')}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <PartForm
      key={part.id}
      partId={part.id}
      initial={{
        name: text(part.name),
        brand: text(part.brand),
        partNumber: text(part.partNumber),
        compatibility: text(part.compatibility),
        purchasePrice: text(part.purchasePrice),
        sellingPrice: text(part.sellingPrice),
        minQty: text(part.minQty ?? 0),
        qty: text(part.qty ?? 0),
      }}
    />
  )
}
