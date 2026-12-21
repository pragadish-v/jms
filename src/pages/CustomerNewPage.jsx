import CustomerForm from '../components/records/CustomerForm.jsx'

const EMPTY_CUSTOMER = { name: '', mobile: '', address: '', gstin: '' }

export default function CustomerNewPage() {
  return <CustomerForm initial={EMPTY_CUSTOMER} />
}
