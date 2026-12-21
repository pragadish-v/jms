import PartForm from '../components/records/PartForm.jsx'

const EMPTY_PART = {
  name: '',
  brand: '',
  partNumber: '',
  compatibility: '',
  purchasePrice: '',
  sellingPrice: '',
  minQty: '0',
  qty: '0',
}

export default function PartNewPage() {
  return <PartForm initial={EMPTY_PART} />
}
