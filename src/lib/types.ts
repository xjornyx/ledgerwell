export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export type SystemAccount =
  | 'ar'
  | 'ap'
  | 'retained'
  | 'uncatIncome'
  | 'uncatExpense'
  | 'wages'
  | 'payrollTax'
  | 'payrollLiab'
  | 'ownerEquity';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  subtype: string;
  code?: string;
  description?: string;
  /** Payment account: can hold transactions, receive payments, be reconciled. */
  isPayment?: boolean;
  system?: SystemAccount;
  /** For payment accounts: masked number shown in Banking, e.g. "•••• 7548" */
  mask?: string;
  institution?: string;
  lastImportAt?: string;
  archived?: boolean;
  openingBalance?: number;
  openingDate?: string;
}

export interface SalesTax {
  id: string;
  name: string;
  abbreviation: string;
  rate: number; // percent
  taxNumber?: string;
  description?: string;
  /** Print the tax number on invoices and estimates. */
  showTaxNumber?: boolean;
  /** Charged on the item price plus the other (non-compound) taxes on the same item. */
  compound?: boolean;
  recoverable: boolean;
  accountId: string;
  archived?: boolean;
}

export interface Address {
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postal?: string;
  country?: string;
}

export interface Contact {
  id: string;
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: Address;
  notes?: string;
  accountNumber?: string;
  /** Vendors: independent contractor who needs a 1099 */
  contractor?: boolean;
  archived?: boolean;
}

export type Customer = Contact;
export type Vendor = Contact;

export interface Product {
  id: string;
  name: string;
  description?: string;
  price: number;
  sell: boolean;
  buy: boolean;
  incomeAccountId?: string;
  expenseAccountId?: string;
  taxIds: string[];
  archived?: boolean;
}

export interface LineItem {
  id: string;
  productId?: string;
  description: string;
  qty: number;
  price: number;
  accountId: string;
  taxIds: string[];
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
  addedAt: string;
}
/** Custom column headings for an invoice or estimate ("Edit columns"). */
export interface DocColumns {
  items?: string;
  quantity?: string;
  price?: string;
  amount?: string;
  hideQuantity?: boolean;
  hidePrice?: boolean;
  hideAmount?: boolean;
}
export type TemplateKey = 'invoice' | 'reminder' | 'recurring' | 'receipt' | 'statement' | 'estimate';
export interface PayrollSetup {
  signatory?: { name: string; title?: string; email?: string; phone?: string };
  frequency?: 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';
  nextPayDate?: string;
  fundingAccountId?: string;
  ein?: string;
  stateTaxId?: string;
  defaultWithholdingRate?: number;
  defaultEmployerTaxRate?: number;
}
export interface Payment {
  id: string;
  date: string;
  amount: number;
  accountId: string;
  method: string;
  memo?: string;
}

export type InvoiceStatus = 'draft' | 'unsent' | 'sent' | 'void';

export interface Invoice {
  id: string;
  number: string;
  /** Document template (Settings → Invoice & quote templates); empty = the business default. */
  templateId?: string;
  customerId: string;
  date: string;
  dueDate: string;
  poNumber?: string;
  title?: string;
  summary?: string;
  items: LineItem[];
  discount?: number; // flat amount
  notes?: string;
  footer?: string;
  status: InvoiceStatus;
  payments: Payment[];
  sentAt?: string;
  viewedAt?: string;
  recurringId?: string;
  estimateId?: string;
  tagIds?: string[];
  lastReminderAt?: string;
  columns?: DocColumns;
  attachments?: Attachment[];
  /** Show the online "Pay now" link on this invoice. Undefined follows the business setting. */
  onlinePayments?: boolean;
  createdAt: string;
}

export type EstimateStatus = 'draft' | 'saved' | 'sent' | 'accepted' | 'declined' | 'converted';

export interface Estimate {
  id: string;
  number: string;
  /** Document template (Settings → Invoice & quote templates); empty = the business default. */
  templateId?: string;
  customerId: string;
  date: string;
  expiryDate: string;
  poNumber?: string;
  title?: string;
  summary?: string;
  items: LineItem[];
  discount?: number;
  notes?: string;
  footer?: string;
  status: EstimateStatus;
  invoiceId?: string;
  columns?: DocColumns;
  attachments?: Attachment[];
  deposit?: { kind: 'percent' | 'amount'; value: number };
  depositInvoiceId?: string;
  /** Copy these notes to the invoice when the estimate is converted. */
  keepNotes?: boolean;
  createdAt: string;
}

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';

export interface RecurringInvoice {
  id: string;
  customerId: string;
  items: LineItem[];
  title?: string;
  notes?: string;
  footer?: string;
  frequency: Frequency;
  startDate: string;
  endDate?: string;
  nextDate: string;
  termsDays: number;
  autoSend: boolean;
  active: boolean;
  createdAt: string;
}

export interface Bill {
  id: string;
  number: string;
  vendorId: string;
  date: string;
  dueDate: string;
  poNumber?: string;
  items: LineItem[];
  notes?: string;
  payments: Payment[];
  tagIds?: string[];
  attachments?: Attachment[];
  createdAt: string;
}

export interface Transaction {
  id: string;
  date: string;
  description: string;
  accountId: string; // payment account
  /** positive = deposit (money in), negative = withdrawal (money out) */
  amount: number;
  /** category account; undefined -> uncategorized. A payment account here means transfer. */
  categoryId?: string;
  taxIds?: string[];
  customerId?: string;
  vendorId?: string;
  notes?: string;
  reviewed: boolean;
  receiptId?: string;
  importedFrom?: string;
  tagIds?: string[];
  ruleId?: string;
  /** Split across several categories. Amounts are positive and add up to |amount|. */
  splits?: TransactionSplit[];
  /** Photo or PDF of the receipt. */
  attachments?: Attachment[];
}
export interface TransactionSplit {
  id: string;
  categoryId?: string;
  amount: number;
  taxIds?: string[];
  description?: string;
}

export interface JournalLine {
  id: string;
  accountId: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  lines: JournalLine[];
  notes?: string;
  tagIds?: string[];
}

export interface Receipt {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  accountId: string;
  categoryId?: string;
  taxIds?: string[];
  imageDataUrl?: string;
  notes?: string;
  transactionId?: string;
  createdAt: string;
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  address?: Address;
  title?: string;
  payType: 'hourly' | 'salary';
  /** hourly rate, or annual salary */
  rate: number;
  payFrequency: 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';
  withholdingRate: number; // percent of gross withheld (employee taxes)
  employerTaxRate: number; // percent of gross employer contribution
  deductions: number; // fixed per-pay deduction
  hireDate?: string;
  active: boolean;
}

export interface PayrollLine {
  employeeId: string;
  hours: number;
  gross: number;
  withholding: number;
  deductions: number;
  employerTax: number;
  net: number;
}

export interface PayrollRun {
  id: string;
  payDate: string;
  periodStart: string;
  periodEnd: string;
  accountId: string;
  lines: PayrollLine[];
  createdAt: string;
}

export interface Reconciliation {
  id: string;
  accountId: string;
  statementDate: string;
  statementBalance: number;
  clearedIds: string[];
  completed: boolean;
  completedAt?: string;
}

/** What a document template shows; every switch defaults to on. */
export interface DocTemplateShow {
  businessAddress?: boolean;
  businessContact?: boolean;
  customerAddress?: boolean;
  customerContact?: boolean;
  reference?: boolean;
  itemDescriptions?: boolean;
  taxNumbers?: boolean;
  paymentBox?: boolean;
  notes?: boolean;
  footer?: boolean;
  signature?: boolean;
}

export type DocLayout = 'contemporary' | 'classic' | 'modern' | 'minimal' | 'bold';
export type DocFont = 'sans' | 'serif' | 'mono' | 'rounded';

/** A reusable look for invoices and/or estimates (quotes), designed in Settings. */
export interface DocTemplate {
  id: string;
  name: string;
  usedFor: 'invoice' | 'estimate' | 'both';
  layout: DocLayout;
  accentColor: string;
  font: DocFont;
  logoPosition: 'left' | 'center' | 'right';
  logoSize: 'sm' | 'md' | 'lg';
  /** Replaces "Invoice" / "Estimate" as the document heading, e.g. "Quote" or "Tax invoice". */
  title?: string;
  subheading?: string;
  show: DocTemplateShow;
  columns?: DocColumns;
  /** Default notes / terms and footer for new documents that use this template. */
  notes?: string;
  footer?: string;
  /** Text under a signature line, e.g. "Accepted by (name, date)". */
  signatureLabel?: string;
}

export interface BusinessSettings {
  name: string;
  type: string;
  address: Address;
  phone?: string;
  email?: string;
  website?: string;
  currency: string;
  fiscalYearStartMonth: number; // 1-12
  invoicePrefix: string;
  nextInvoiceNumber: number;
  estimatePrefix: string;
  nextEstimateNumber: number;
  defaultTermsDays: number;
  defaultEstimateDays: number;
  invoiceTitle: string;
  invoiceNotes: string;
  invoiceFooter: string;
  estimateTitle: string;
  accentColor: string;
  template: 'contemporary' | 'classic' | 'modern';
  logoDataUrl?: string;
  showItemDescription: boolean;
  lateReminders: boolean;
  /** Online payments: a link where customers pay (Stripe/PayPal/Square payment link). {amount} and {invoice} are replaced. */
  paymentLink?: string;
  paymentInstructions?: string;
  paymentsEnabled?: boolean;
  acceptedMethods?: string[];
  hiddenWidgets?: string[];
  displayLogo?: boolean;
  invoiceSubheading?: string;
  estimateSubheading?: string;
  estimateNotes?: string;
  estimateFooter?: string;
  /** Days after the due date to remind customers (0 = on the due date). */
  reminderAfter?: number[];
  /** Days before the due date to remind customers. */
  reminderBefore?: number[];
  templates?: Partial<Record<TemplateKey, { subject: string; body: string }>>;
  payroll?: PayrollSetup;
  docTemplates?: DocTemplate[];
  defaultInvoiceTemplateId?: string;
  defaultEstimateTemplateId?: string;
}

export interface Tag {
  id: string;
  name: string;
  description?: string;
  group?: string;
  archived?: boolean;
}

export type RuleOp = 'contains' | 'equals' | 'startsWith';

export interface Rule {
  id: string;
  name: string;
  active: boolean;
  op: RuleOp;
  value: string;
  direction: 'any' | 'in' | 'out';
  accountId?: string;
  minAmount?: number;
  maxAmount?: number;
  set: {
    categoryId?: string;
    description?: string;
    vendorId?: string;
    customerId?: string;
    tagIds?: string[];
    reviewed?: boolean;
  };
}

export interface Checkout {
  id: string;
  name: string;
  description?: string;
  price: number;
  taxIds: string[];
  incomeAccountId?: string;
  /** external payment link (Stripe/PayPal/Square). {amount} is replaced. */
  paymentUrl?: string;
  buttonLabel?: string;
  active: boolean;
  createdAt: string;
}

export interface BizData {
  id: string;
  settings: BusinessSettings;
  accounts: Account[];
  taxes: SalesTax[];
  customers: Customer[];
  vendors: Vendor[];
  products: Product[];
  invoices: Invoice[];
  estimates: Estimate[];
  recurring: RecurringInvoice[];
  bills: Bill[];
  transactions: Transaction[];
  journals: JournalEntry[];
  receipts: Receipt[];
  employees: Employee[];
  payrollRuns: PayrollRun[];
  reconciliations: Reconciliation[];
  tags: Tag[];
  rules: Rule[];
  checkouts: Checkout[];
}

export type CollectionKey = {
  [K in keyof BizData]: BizData[K] extends Array<{ id: string }> ? K : never;
}[keyof BizData];

export type ItemOf<K extends CollectionKey> = BizData[K][number];
