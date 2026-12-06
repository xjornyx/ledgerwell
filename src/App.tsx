import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { useStore } from './lib/store';
import Dashboard from './pages/Dashboard';
import { InvoiceEditor, InvoiceList, InvoiceView } from './pages/Invoices';
import { EstimateEditor, EstimateList, EstimateView } from './pages/Estimates';
import { RecurringEditor, RecurringList } from './pages/Recurring';
import { Statements } from './pages/Statements';
import { ContactDetail, ContactsPage } from './pages/Contacts';
import { ProductsPage } from './pages/Products';
import { BillEditor, BillList, BillView } from './pages/Bills';
import { Receipts } from './pages/Receipts';
import { Transactions } from './pages/Transactions';
import { ReconciliationDetail, ReconciliationList } from './pages/Reconciliation';
import { ChartOfAccounts } from './pages/ChartOfAccounts';
import { Employees, PayrollHistory, PayrollRunView, PayrollSetupPage, RunPayroll } from './pages/Payroll';
import { ReportView, ReportsIndex } from './pages/Reports';
import { Settings } from './pages/Settings';
import { Empty } from './components/ui';
import { Tags } from './pages/Tags';
import { Banking } from './pages/Banking';
import { Checkouts, PaymentsSetup } from './pages/Payments';
import { AuthGate } from './pages/Auth';

export default function App() {
  const hydrated = useStore((s) => s.hydrated);
  if (!hydrated) return <div className="empty">Loading your books…</div>;
  return (
    <AuthGate>
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="sales/invoices" element={<InvoiceList />} />
          <Route path="sales/invoices/new" element={<InvoiceEditor />} />
          <Route path="sales/invoices/:id" element={<InvoiceView />} />
          <Route path="sales/invoices/:id/edit" element={<InvoiceEditor />} />
          <Route path="sales/estimates" element={<EstimateList />} />
          <Route path="sales/estimates/new" element={<EstimateEditor />} />
          <Route path="sales/estimates/:id" element={<EstimateView />} />
          <Route path="sales/estimates/:id/edit" element={<EstimateEditor />} />
          <Route path="sales/recurring" element={<RecurringList />} />
          <Route path="sales/recurring/new" element={<RecurringEditor />} />
          <Route path="sales/recurring/:id" element={<RecurringEditor />} />
          <Route path="sales/payments-setup" element={<PaymentsSetup />} />
          <Route path="sales/checkouts" element={<Checkouts />} />
          <Route path="sales/statements" element={<Statements />} />
          <Route path="sales/customers" element={<ContactsPage kind="customers" />} />
          <Route path="sales/customers/:id" element={<ContactDetail kind="customers" />} />
          <Route path="sales/products" element={<ProductsPage mode="sell" />} />
          <Route path="purchases/bills" element={<BillList />} />
          <Route path="purchases/bills/new" element={<BillEditor />} />
          <Route path="purchases/bills/:id" element={<BillView />} />
          <Route path="purchases/bills/:id/edit" element={<BillEditor />} />
          <Route path="purchases/receipts" element={<Receipts />} />
          <Route path="purchases/vendors" element={<ContactsPage kind="vendors" />} />
          <Route path="purchases/vendors/:id" element={<ContactDetail kind="vendors" />} />
          <Route path="purchases/products" element={<ProductsPage mode="buy" />} />
          <Route path="accounting/transactions" element={<Transactions />} />
          <Route path="accounting/reconciliation" element={<ReconciliationList />} />
          <Route path="accounting/reconciliation/:id" element={<ReconciliationDetail />} />
          <Route path="accounting/tags" element={<Tags />} />
          <Route path="banking" element={<Banking />} />
          <Route path="accounting/chart-of-accounts" element={<ChartOfAccounts />} />
          <Route path="payroll/setup" element={<PayrollSetupPage />} />
          <Route path="payroll/run" element={<RunPayroll />} />
          <Route path="payroll/employees" element={<Employees />} />
          <Route path="payroll/history" element={<PayrollHistory />} />
          <Route path="payroll/runs/:id" element={<PayrollRunView />} />
          <Route path="reports" element={<ReportsIndex />} />
          <Route path="reports/:key" element={<ReportView />} />
          <Route path="settings" element={<Settings />} />
          {/* Public addresses (landing page links) lead to the dashboard once signed in. */}
          <Route path="login" element={<Navigate to="/" replace />} />
          <Route path="signin" element={<Navigate to="/" replace />} />
          <Route path="signup" element={<Navigate to="/" replace />} />
          <Route path="register" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Empty title="Page not found" />} />
        </Route>
      </Routes>
    </HashRouter>
    </AuthGate>
  );
}
