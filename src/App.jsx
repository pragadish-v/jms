import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext.jsx'
import { ToastProvider } from './contexts/ToastContext.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import AppLayout from './layouts/AppLayout.jsx'
import SetupPage from './pages/SetupPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import AccessDeniedPage from './pages/AccessDeniedPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import CustomersPage from './pages/CustomersPage.jsx'
import CustomerNewPage from './pages/CustomerNewPage.jsx'
import CustomerDetailPage from './pages/CustomerDetailPage.jsx'
import CustomerActivityPage from './pages/CustomerActivityPage.jsx'
import CustomerEditPage from './pages/CustomerEditPage.jsx'
import VehicleNewPage from './pages/VehicleNewPage.jsx'
import VehicleDetailPage from './pages/VehicleDetailPage.jsx'
import VehicleEditPage from './pages/VehicleEditPage.jsx'
import JobCardsPage from './pages/JobCardsPage.jsx'
import JobCardNewPage from './pages/JobCardNewPage.jsx'
import JobCardDetailPage from './pages/JobCardDetailPage.jsx'
import JobCardEditPage from './pages/JobCardEditPage.jsx'
import EstimatesPage from './pages/EstimatesPage.jsx'
import EstimateNewPage from './pages/EstimateNewPage.jsx'
import EstimateDetailPage from './pages/EstimateDetailPage.jsx'
import EstimateEditPage from './pages/EstimateEditPage.jsx'
import PartsPage from './pages/PartsPage.jsx'
import PartNewPage from './pages/PartNewPage.jsx'
import PartDetailPage from './pages/PartDetailPage.jsx'
import PartEditPage from './pages/PartEditPage.jsx'
import ServicesPage from './pages/ServicesPage.jsx'
import InvoicesPage from './pages/InvoicesPage.jsx'
import InvoiceNewPage from './pages/InvoiceNewPage.jsx'
import InvoiceDetailPage from './pages/InvoiceDetailPage.jsx'
import ReportsPage from './pages/ReportsPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/access-denied" element={<AccessDeniedPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/customers/new" element={<CustomerNewPage />} />
              <Route path="/customers/:customerId" element={<CustomerDetailPage />} />
              <Route path="/customers/:customerId/activity" element={<CustomerActivityPage />} />
              <Route path="/customers/:customerId/edit" element={<CustomerEditPage />} />
              <Route path="/vehicles/new" element={<VehicleNewPage />} />
              <Route path="/vehicles/:vehicleId" element={<VehicleDetailPage />} />
              <Route path="/vehicles/:vehicleId/edit" element={<VehicleEditPage />} />
              <Route path="/jobs" element={<JobCardsPage />} />
              <Route path="/jobs/new" element={<JobCardNewPage />} />
              <Route path="/jobs/:jobCardId" element={<JobCardDetailPage />} />
              <Route path="/jobs/:jobCardId/edit" element={<JobCardEditPage />} />
              <Route path="/estimates" element={<EstimatesPage />} />
              <Route path="/estimates/new" element={<EstimateNewPage />} />
              <Route path="/estimates/:estimateId" element={<EstimateDetailPage />} />
              <Route path="/estimates/:estimateId/edit" element={<EstimateEditPage />} />
              <Route path="/parts" element={<PartsPage />} />
              <Route path="/parts/new" element={<PartNewPage />} />
              <Route path="/parts/:partId" element={<PartDetailPage />} />
              <Route path="/parts/:partId/edit" element={<PartEditPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/invoices/new" element={<InvoiceNewPage />} />
              <Route path="/invoices/:invoiceId" element={<InvoiceDetailPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
