import type { Account, AccountType, BizData, BusinessSettings, LineItem, Payment } from './types';
import { addDays, addMonths, round2, today, uid } from './utils';

export const SUBTYPES: Record<AccountType, string[]> = {
  asset: [
    'Cash and Bank',
    'Money in Transit',
    'Expected Payments from Customers',
    'Inventory',
    'Property, Plant, Equipment',
    'Depreciation and Amortization',
    'Vendor Prepayments and Vendor Credits',
    'Other Short-Term Asset',
    'Other Long-Term Asset',
  ],
  liability: [
    'Credit Card',
    'Loan and Line of Credit',
    'Expected Payments to Vendors',
    'Sales Taxes',
    'Due For Payroll',
    'Due to You and Other Business Owners',
    'Customer Prepayments and Customer Credits',
    'Other Short-Term Liability',
    'Other Long-Term Liability',
  ],
  equity: ['Business Owner Contribution and Drawing', 'Retained Earnings: Profit'],
  income: ['Income', 'Discount', 'Other Income', 'Uncategorized Income', 'Gain On Foreign Exchange'],
  expense: [
    'Operating Expense',
    'Cost of Goods Sold',
    'Payment Processing Fee',
    'Payroll Expense',
    'Uncategorized Expense',
    'Loss On Foreign Exchange',
  ],
};

export const TYPE_LABEL: Record<AccountType, string> = {
  asset: 'Assets',
  liability: 'Liabilities & Credit Cards',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expenses',
};

/** Subtypes whose accounts are payment accounts (hold bank/card transactions). */
export const PAYMENT_SUBTYPES = ['Cash and Bank', 'Money in Transit', 'Credit Card', 'Loan and Line of Credit'];

function a(
  id: string,
  name: string,
  type: AccountType,
  subtype: string,
  extra: Partial<Account> = {},
): Account {
  return { id, name, type, subtype, isPayment: PAYMENT_SUBTYPES.includes(subtype), ...extra };
}

export function defaultAccounts(): Account[] {
  return [
    a('acc_cash', 'Cash on Hand', 'asset', 'Cash and Bank'),
    a('acc_checking', 'Business Checking', 'asset', 'Cash and Bank'),
    a('acc_savings', 'Business Savings', 'asset', 'Cash and Bank'),
    a('acc_ar', 'Accounts Receivable', 'asset', 'Expected Payments from Customers', { system: 'ar' }),
    a('acc_inventory', 'Inventory', 'asset', 'Inventory'),
    a('acc_equipment', 'Computer Equipment', 'asset', 'Property, Plant, Equipment'),
    a('acc_card', 'Business Credit Card', 'liability', 'Credit Card'),
    a('acc_ap', 'Accounts Payable', 'liability', 'Expected Payments to Vendors', { system: 'ap' }),
    a('acc_payroll_liab', 'Payroll Liabilities', 'liability', 'Due For Payroll', { system: 'payrollLiab' }),
    a('acc_loan', 'Business Loan', 'liability', 'Loan and Line of Credit'),
    a('acc_owner', 'Owner Investment / Drawings', 'equity', 'Business Owner Contribution and Drawing', {
      system: 'ownerEquity',
    }),
    a('acc_retained', 'Owner’s Equity (Retained Earnings)', 'equity', 'Retained Earnings: Profit', {
      system: 'retained',
    }),
    a('acc_sales', 'Sales', 'income', 'Income'),
    a('acc_services', 'Consulting Income', 'income', 'Income'),
    a('acc_interest_inc', 'Interest Income', 'income', 'Other Income'),
    a('acc_uncat_inc', 'Uncategorized Income', 'income', 'Uncategorized Income', { system: 'uncatIncome' }),
    a('acc_cogs', 'Cost of Goods Sold', 'expense', 'Cost of Goods Sold'),
    a('acc_advertising', 'Advertising & Promotion', 'expense', 'Operating Expense'),
    a('acc_bank_fees', 'Bank Service Charges', 'expense', 'Operating Expense'),
    a('acc_meals', 'Meals and Entertainment', 'expense', 'Operating Expense'),
    a('acc_office', 'Office Supplies', 'expense', 'Operating Expense'),
    a('acc_rent', 'Rent Expense', 'expense', 'Operating Expense'),
    a('acc_utilities', 'Utilities', 'expense', 'Operating Expense'),
    a('acc_software', 'Computer – Software', 'expense', 'Operating Expense'),
    a('acc_phone', 'Telephone – Wireless', 'expense', 'Operating Expense'),
    a('acc_travel', 'Travel Expense', 'expense', 'Operating Expense'),
    a('acc_insurance', 'Insurance', 'expense', 'Operating Expense'),
    a('acc_professional', 'Professional Fees', 'expense', 'Operating Expense'),
    a('acc_repairs', 'Repairs & Maintenance', 'expense', 'Operating Expense'),
    a('acc_processing', 'Payment Processing Fees', 'expense', 'Payment Processing Fee'),
    a('acc_wages', 'Payroll – Salary & Wages', 'expense', 'Payroll Expense', { system: 'wages' }),
    a('acc_payroll_tax', 'Payroll – Employer Taxes', 'expense', 'Payroll Expense', { system: 'payrollTax' }),
    a('acc_uncat_exp', 'Uncategorized Expense', 'expense', 'Uncategorized Expense', { system: 'uncatExpense' }),
  ];
}

export function defaultSettings(name = 'My Business'): BusinessSettings {
  return {
    name,
    type: 'Consulting & Professional Services',
    address: {},
    currency: 'USD',
    fiscalYearStartMonth: 1,
    invoicePrefix: 'INV-',
    nextInvoiceNumber: 1,
    estimatePrefix: 'EST-',
    nextEstimateNumber: 1,
    defaultTermsDays: 30,
    defaultEstimateDays: 30,
    invoiceTitle: 'Invoice',
    invoiceNotes: 'Thank you for your business!',
    invoiceFooter: '',
    estimateTitle: 'Estimate',
    accentColor: '#0e7c6b',
    template: 'contemporary',
    showItemDescription: true,
    lateReminders: true,
    paymentsEnabled: false,
    paymentInstructions: '',
    acceptedMethods: ['Bank transfer', 'Check'],
    hiddenWidgets: [],
    displayLogo: true,
    reminderAfter: [0, 3, 7, 14],
    reminderBefore: [],
    estimateNotes: '',
    estimateFooter: '',
  };
}

export function emptyBusiness(name = 'My Business'): BizData {
  return {
    id: crypto.randomUUID(),
    settings: defaultSettings(name),
    accounts: defaultAccounts(),
    taxes: [],
    customers: [],
    vendors: [],
    products: [],
    invoices: [],
    estimates: [],
    recurring: [],
    bills: [],
    transactions: [],
    journals: [],
    receipts: [],
    employees: [],
    payrollRuns: [],
    reconciliations: [],
    tags: [],
    rules: [],
    checkouts: [],
  };
}

/** Fill in fields added in later versions so older saved data keeps working. */
export function normalizeBusiness(b: BizData): BizData {
  const base = emptyBusiness();
  const rec = b as unknown as Record<string, unknown>;
  for (const k of Object.keys(base) as (keyof BizData)[]) if (rec[k] === undefined) rec[k] = structuredClone(base[k]);
  b.settings = { ...defaultSettings(b.settings?.name), ...b.settings };
  return b;
}

/** Builds a business populated with ~12 months of realistic sample activity. */
export function demoBusiness(): BizData {
  const b = emptyBusiness('Northwind Studio (Demo)');
  const s = b.settings;
  s.address = { line1: '120 Market Street', city: 'Springfield', region: 'IL', postal: '62701', country: 'United States' };
  s.email = 'hello@northwind.example';
  s.phone = '(555) 010-2020';
  b.accounts.find((x) => x.id === 'acc_checking')!.openingBalance = 12000;
  b.accounts.find((x) => x.id === 'acc_checking')!.openingDate = addMonths(today(), -12);

  const taxAcc: Account = {
    id: 'acc_tax_state',
    name: 'State Sales Tax Payable',
    type: 'liability',
    subtype: 'Sales Taxes',
  };
  b.accounts.push(taxAcc);
  b.taxes.push({ id: 'tax_state', name: 'State Sales Tax', abbreviation: 'ST', rate: 6.25, recoverable: true, accountId: taxAcc.id });

  const customers = ['Acme Corp', 'Blue Harbor LLC', 'Cedar & Pine', 'Delta Logistics', 'Evergreen Clinic'];
  for (const name of customers) {
    b.customers.push({
      id: uid(),
      name,
      contactName: 'Accounts Team',
      email: `billing@${name.toLowerCase().replace(/[^a-z]/g, '')}.example`,
      phone: '(555) 01' + Math.floor(10 + Math.random() * 89) + '-' + Math.floor(1000 + Math.random() * 8999),
      address: { line1: Math.floor(10 + Math.random() * 900) + ' Main St', city: 'Springfield', region: 'IL', country: 'United States' },
    });
  }
  const vendors = ['Office Depot Supply', 'CloudHost Inc', 'City Power & Light', 'Downtown Properties', 'PrintWorks'];
  for (const name of vendors) b.vendors.push({ id: uid(), name, email: `ar@${name.toLowerCase().replace(/[^a-z]/g, '')}.example` });

  b.products.push(
    { id: uid(), name: 'Design Consultation (hour)', description: 'Hourly design consulting', price: 120, sell: true, buy: false, incomeAccountId: 'acc_services', taxIds: [] },
    { id: uid(), name: 'Brand Identity Package', description: 'Logo, palette and guidelines', price: 2400, sell: true, buy: false, incomeAccountId: 'acc_sales', taxIds: ['tax_state'] },
    { id: uid(), name: 'Website Build', description: 'Responsive marketing site', price: 4800, sell: true, buy: false, incomeAccountId: 'acc_sales', taxIds: ['tax_state'] },
    { id: uid(), name: 'Monthly Retainer', description: 'Ongoing design support', price: 1500, sell: true, buy: false, incomeAccountId: 'acc_services', taxIds: [] },
    { id: uid(), name: 'Printed Materials', description: 'Business cards & flyers', price: 350, sell: true, buy: true, incomeAccountId: 'acc_sales', expenseAccountId: 'acc_cogs', taxIds: ['tax_state'] },
  );

  const t = today();
  const rand = (n: number) => Math.floor(Math.random() * n);
  const li = (pIdx: number, qty = 1): LineItem => {
    const p = b.products[pIdx];
    return { id: uid(), productId: p.id, description: p.description || '', qty, price: p.price, accountId: p.incomeAccountId!, taxIds: [...p.taxIds] };
  };
  const pay = (date: string, amount: number): Payment => ({ id: uid(), date, amount, accountId: 'acc_checking', method: 'Bank transfer' });

  // invoices over the last 12 months
  for (let m = 11; m >= 0; m--) {
    const monthStart = addMonths(t, -m);
    const count = 2 + rand(3);
    for (let i = 0; i < count; i++) {
      const date = addDays(monthStart, -rand(25));
      if (date > t) continue;
      const items = [li(rand(5), 1 + (rand(3) === 0 ? rand(4) : 0))];
      if (rand(2)) items.push(li(0, 2 + rand(10)));
      const due = addDays(date, 30);
      const sub = items.reduce((x, l) => x + l.qty * l.price, 0);
      const taxable = items.filter((l) => l.taxIds.length).reduce((x, l) => x + l.qty * l.price, 0);
      const total = round2(sub + taxable * 0.0625);
      const payments: Payment[] = [];
      const age = m * 30;
      if (age > 45 || (age > 10 && rand(3) > 0)) payments.push(pay(addDays(date, 5 + rand(30)), total));
      else if (rand(4) === 0) payments.push(pay(addDays(date, 7), round2(total / 2)));
      for (const p of payments) if (p.date > t) p.date = t;
      b.invoices.push({
        id: uid(),
        number: s.invoicePrefix + s.nextInvoiceNumber++,
        customerId: b.customers[rand(5)].id,
        date,
        dueDate: due,
        items,
        status: 'sent',
        sentAt: date,
        payments,
        notes: s.invoiceNotes,
        createdAt: date,
      });
    }
    // monthly bills
    const billDate = addDays(monthStart, -rand(20));
    if (billDate <= t) {
      const amount = 140 + rand(120);
      b.bills.push({
        id: uid(),
        number: 'B-' + (1000 + b.bills.length),
        vendorId: b.vendors[1].id,
        date: billDate,
        dueDate: addDays(billDate, 15),
        items: [{ id: uid(), description: 'Hosting & SaaS', qty: 1, price: amount, accountId: 'acc_software', taxIds: [] }],
        payments: m > 0 ? [pay(addDays(billDate, 10), amount)] : [],
        createdAt: billDate,
      });
      const rentDate = startOfMonthISO(monthStart);
      b.bills.push({
        id: uid(),
        number: 'R-' + (500 + b.bills.length),
        vendorId: b.vendors[3].id,
        date: rentDate,
        dueDate: addDays(rentDate, 5),
        items: [{ id: uid(), description: 'Studio rent', qty: 1, price: 1800, accountId: 'acc_rent', taxIds: [] }],
        payments: rentDate <= addDays(t, -5) ? [pay(addDays(rentDate, 3), 1800)] : [],
        createdAt: rentDate,
      });
    }
    // card / bank transactions
    const txs: [string, number, string, string?][] = [
      ['Coffee meeting', -(18 + rand(30)), 'acc_meals', 'acc_card'],
      ['Office supplies', -(40 + rand(120)), 'acc_office', 'acc_card'],
      ['Mobile phone plan', -85, 'acc_phone', 'acc_checking'],
      ['Electric bill', -(90 + rand(80)), 'acc_utilities', 'acc_checking'],
      ['Bank fee', -12, 'acc_bank_fees', 'acc_checking'],
      ['Social media ads', -(150 + rand(250)), 'acc_advertising', 'acc_card'],
    ];
    for (const [desc, amt, cat, accId] of txs) {
      const d = addDays(monthStart, -rand(27));
      if (d > t) continue;
      b.transactions.push({ id: uid(), date: d, description: desc, amount: amt, accountId: accId || 'acc_checking', categoryId: cat, reviewed: m > 0, vendorId: undefined });
    }
    const ccPay = addDays(monthStart, -2);
    if (ccPay <= t)
      b.transactions.push({ id: uid(), date: ccPay, description: 'Credit card payment', amount: -350, accountId: 'acc_checking', categoryId: 'acc_card', reviewed: true });
  }
  // a few uncategorized imports for review
  b.transactions.push(
    { id: uid(), date: addDays(t, -3), description: 'POS PURCHASE STAPLES #221', amount: -64.18, accountId: 'acc_card', reviewed: false, importedFrom: 'csv' },
    { id: uid(), date: addDays(t, -2), description: 'DEPOSIT MOBILE CHECK', amount: 450, accountId: 'acc_checking', reviewed: false, importedFrom: 'csv' },
    { id: uid(), date: addDays(t, -1), description: 'UBER TRIP', amount: -23.4, accountId: 'acc_card', reviewed: false, importedFrom: 'csv' },
  );
  b.journals.push({
    id: uid(),
    date: addMonths(t, -11),
    description: 'Purchase of laptop financed by owner',
    lines: [
      { id: uid(), accountId: 'acc_equipment', debit: 2200, credit: 0 },
      { id: uid(), accountId: 'acc_owner', debit: 0, credit: 2200 },
    ],
  });

  // employees + payroll
  b.employees.push(
    { id: uid(), firstName: 'Jamie', lastName: 'Rivera', email: 'jamie@northwind.example', title: 'Designer', payType: 'salary', rate: 52000, payFrequency: 'monthly', withholdingRate: 18, employerTaxRate: 7.65, deductions: 0, active: true, hireDate: addMonths(t, -14) },
    { id: uid(), firstName: 'Sam', lastName: 'Patel', email: 'sam@northwind.example', title: 'Assistant', payType: 'hourly', rate: 22, payFrequency: 'monthly', withholdingRate: 12, employerTaxRate: 7.65, deductions: 25, active: true, hireDate: addMonths(t, -8) },
  );
  for (let m = 6; m >= 1; m--) {
    const end = endOfMonthISO(addMonths(t, -m));
    const lines = b.employees.map((e) => {
      const hours = e.payType === 'hourly' ? 60 + rand(30) : 0;
      const gross = round2(e.payType === 'salary' ? e.rate / 12 : hours * e.rate);
      const withholding = round2((gross * e.withholdingRate) / 100);
      const employerTax = round2((gross * e.employerTaxRate) / 100);
      return { employeeId: e.id, hours, gross, withholding, deductions: e.deductions, employerTax, net: round2(gross - withholding - e.deductions) };
    });
    b.payrollRuns.push({ id: uid(), payDate: end, periodStart: startOfMonthISO(end), periodEnd: end, accountId: 'acc_checking', lines, createdAt: end });
  }

  b.accounts.find((x) => x.id === 'acc_checking')!.mask = '•••• 7548';
  b.accounts.find((x) => x.id === 'acc_checking')!.institution = 'First Community Bank';
  b.accounts.find((x) => x.id === 'acc_card')!.mask = '•••• 9254';
  b.accounts.find((x) => x.id === 'acc_card')!.institution = 'First Community Bank';
  b.vendors[4].contractor = true;
  b.tags.push(
    { id: 'tag_brand', name: 'Branding projects', group: 'Project' },
    { id: 'tag_web', name: 'Web projects', group: 'Project' },
    { id: 'tag_downtown', name: 'Downtown studio', group: 'Location' },
  );
  for (const i of b.invoices) {
    const pid = i.items[0]?.productId;
    if (pid === b.products[1].id) i.tagIds = ['tag_brand'];
    if (pid === b.products[2].id) i.tagIds = ['tag_web'];
  }
  for (const x of b.bills) if (x.items[0]?.accountId === 'acc_rent') x.tagIds = ['tag_downtown'];
  b.rules.push(
    { id: uid(), name: 'Coffee & meals', active: true, op: 'contains', value: 'coffee', direction: 'out', set: { categoryId: 'acc_meals', reviewed: true } },
    { id: uid(), name: 'Rideshare', active: true, op: 'contains', value: 'uber', direction: 'out', set: { categoryId: 'acc_travel' } },
  );
  b.checkouts.push({ id: uid(), name: 'Design consultation (1 hour)', description: 'Book a one-hour design session.', price: 120, taxIds: [], incomeAccountId: 'acc_services', paymentUrl: '', buttonLabel: 'Pay now', active: true, createdAt: t });
  s.paymentInstructions = 'Bank transfer: First Community Bank, routing 000000000, account 0000007548.\nChecks payable to Northwind Studio.';

  // estimates & recurring
  b.estimates.push({
    id: uid(),
    number: s.estimatePrefix + s.nextEstimateNumber++,
    customerId: b.customers[2].id,
    date: addDays(t, -4),
    expiryDate: addDays(t, 26),
    items: [li(2), li(0, 6)],
    status: 'sent',
    createdAt: addDays(t, -4),
  });
  b.recurring.push({
    id: uid(),
    customerId: b.customers[0].id,
    items: [li(3)],
    frequency: 'monthly',
    startDate: addMonths(t, -2),
    nextDate: addDays(t, 6),
    termsDays: 15,
    autoSend: false,
    active: true,
    createdAt: addMonths(t, -2),
  });
  return b;
}

function startOfMonthISO(s: string) {
  return s.slice(0, 8) + '01';
}
function endOfMonthISO(s: string) {
  const [y, m] = s.split('-').map(Number);
  const d = new Date(y, m, 0);
  return `${y}-${String(m).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
