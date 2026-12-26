import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Download, Printer } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, Field, inputClass, KpiCard, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import {
  computeCustomerLedger,
  computeSupplierLedger,
  exportToCSV,
  formatDate,
  formatINR,
  getLinkedReason,
  numberToIndianWords,
  round2,
  todayISO,
} from '../../utils/calculations.js';

export function PaymentsPage() {
  const {
    db,
    kpis,
    recordCustomerReceipt,
    recordSupplierPayment,
    saveRecord,
    deleteRecord,
    askConfirm,
    toast,
  } = useErp();

  const [tab, setTab] = useState('receipts');
  const [rcpOpen, setRcpOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [expOpen, setExpOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [viewReceipt, setViewReceipt] = useState(null);

  const [ledgerType, setLedgerType] = useState('customer');
  const [ledgerPartyId, setLedgerPartyId] = useState(db.customers[0]?.id || '');

  const [rcpForm, setRcpForm] = useState({ date: todayISO(), customerId: db.customers[0]?.id || '', invoiceId: '', amount: 0, mode: 'UPI', reference: '', notes: '' });
  const [payForm, setPayForm] = useState({ date: todayISO(), supplierId: db.suppliers[0]?.id || '', purchaseId: '', amount: 0, mode: 'NEFT', reference: '', notes: '' });
  const [expForm, setExpForm] = useState({ date: todayISO(), categoryId: db.expenseCategories[0]?.id || '', vendor: '', amount: '', mode: 'NEFT', reference: '', notes: '' });
  const [catForm, setCatForm] = useState({ name: '', description: '' });

  const openCustInvoices = useMemo(
    () =>
      db.salesInvoices.filter(
        (i) =>
          i.status !== 'Cancelled' &&
          i.customerId === rcpForm.customerId &&
          round2(i.grandTotal - (i.paidAmount || 0)) > 0
      ),
    [db.salesInvoices, rcpForm.customerId]
  );

  const openSupBills = useMemo(
    () =>
      db.purchases.filter(
        (p) =>
          p.status !== 'Cancelled' &&
          p.supplierId === payForm.supplierId &&
          round2(p.grandTotal - (p.paidAmount || 0)) > 0
      ),
    [db.purchases, payForm.supplierId]
  );

  const outstandingReceivables = useMemo(
    () =>
      db.salesInvoices
        .filter((i) => i.status !== 'Cancelled' && round2(i.grandTotal - (i.paidAmount || 0)) > 0)
        .map((i) => ({ ...i, due: round2(i.grandTotal - (i.paidAmount || 0)) })),
    [db.salesInvoices]
  );

  const outstandingPayables = useMemo(
    () =>
      db.purchases
        .filter((p) => p.status !== 'Cancelled' && round2(p.grandTotal - (p.paidAmount || 0)) > 0)
        .map((p) => ({ ...p, due: round2(p.grandTotal - (p.paidAmount || 0)) })),
    [db.purchases]
  );

  const ledgerRows = useMemo(() => {
    if (!ledgerPartyId) return [];
    return ledgerType === 'customer'
      ? computeCustomerLedger(ledgerPartyId, db)
      : computeSupplierLedger(ledgerPartyId, db);
  }, [ledgerType, ledgerPartyId, db]);

  const activeLedgerParty =
    ledgerType === 'customer'
      ? db.customers.find((c) => c.id === ledgerPartyId)
      : db.suppliers.find((s) => s.id === ledgerPartyId);

  const tabs = [
    { id: 'receipts', label: 'Customer Receipts', count: db.customerReceipts.length },
    { id: 'supplierPayments', label: 'Supplier Payments', count: db.supplierPayments.length },
    { id: 'outstanding', label: 'Outstanding', count: outstandingReceivables.length + outstandingPayables.length },
    { id: 'expenses', label: 'Expenses', count: db.expenses.length },
    { id: 'expenseCategories', label: 'Expense Categories', count: db.expenseCategories.length },
    { id: 'ledgers', label: 'Party Ledgers' },
  ];

  const handleSaveReceipt = (e) => {
    e.preventDefault();
    if (recordCustomerReceipt(rcpForm)) {
      setRcpOpen(false);
    }
  };

  const handleSavePay = (e) => {
    e.preventDefault();
    if (recordSupplierPayment(payForm)) {
      setPayOpen(false);
    }
  };

  const handleSaveExpense = (e) => {
    e.preventDefault();
    if (Number(expForm.amount) <= 0) return toast('Enter a valid expense amount.', 'error');
    const cat = db.expenseCategories.find((c) => c.id === expForm.categoryId);
    saveRecord(
      'expenses',
      {
        ...expForm,
        categoryName: cat?.name || 'General',
        amount: round2(Number(expForm.amount)),
      },
      'Payments & Expenses',
      'Expense'
    );
    setExpOpen(false);
  };

  const handleSaveCat = (e) => {
    e.preventDefault();
    if (!catForm.name.trim()) return toast('Category name is required.', 'error');
    saveRecord('expenseCategories', catForm, 'Payments & Expenses', 'Expense Category');
    setCatOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payments & Expenses"
        subtitle="Record full, partial, or advance receipts, supplier payments, operating expenses, and party ledgers."
        actions={
          <>
            <Button variant="secondary" onClick={() => { setExpForm({ date: todayISO(), categoryId: db.expenseCategories[0]?.id || '', vendor: '', amount: '', mode: 'NEFT', reference: '', notes: '' }); setExpOpen(true); }}>
              Add Expense
            </Button>
            <Button variant="secondary" onClick={() => { setPayForm({ date: todayISO(), supplierId: db.suppliers[0]?.id || '', purchaseId: '', amount: 0, mode: 'NEFT', reference: '', notes: '' }); setPayOpen(true); }}>
              Pay Supplier
            </Button>
            <Button variant="primary" onClick={() => { setRcpForm({ date: todayISO(), customerId: db.customers[0]?.id || '', invoiceId: '', amount: 0, mode: 'UPI', reference: '', notes: '' }); setRcpOpen(true); }}>
              <Plus className="w-4 h-4" />
              Receive Payment
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Customer Receivables" value={formatINR(kpis.totalReceivable)} subtext={`${outstandingReceivables.length} pending invoices`} tone={kpis.totalReceivable > 0 ? 'warning' : 'accent'} />
        <KpiCard label="Supplier Payables" value={formatINR(kpis.totalPayable)} subtext={`${outstandingPayables.length} pending bills`} />
        <KpiCard label="Total Operating Expenses" value={formatINR(kpis.totalExpenses)} subtext={`${db.expenses.length} recorded entries`} />
        <KpiCard label="Total Receipts Collected" value={formatINR(db.customerReceipts.reduce((s, r) => s + Number(r.amount || 0), 0))} subtext={`${db.customerReceipts.length} receipts`} tone="accent" />
      </div>

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'receipts' && (
        <DataTable
          columns={[
            { key: 'receiptNo', label: 'Receipt No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'customerName', label: 'Customer', render: (r) => <span className="font-medium text-[#0F1E36]">{r.customerName}</span> },
            { key: 'invoiceNo', label: 'Allocated Invoice', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'mode', label: 'Mode' },
            { key: 'reference', label: 'Ref / UTR', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatINR(r.amount)}</span> },
            {
              key: 'actions',
              label: 'Receipt',
              align: 'right',
              render: (r) => (
                <Button variant="secondary" size="sm" onClick={() => setViewReceipt(r)}>
                  View
                </Button>
              ),
            },
          ]}
          data={db.customerReceipts}
          searchKeys={['receiptNo', 'customerName', 'invoiceNo', 'reference']}
          searchPlaceholder="Search receipts..."
        />
      )}

      {tab === 'supplierPayments' && (
        <DataTable
          columns={[
            { key: 'paymentNo', label: 'Payment No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'supplierName', label: 'Supplier', render: (r) => <span className="font-medium text-[#0F1E36]">{r.supplierName}</span> },
            { key: 'purchaseNo', label: 'Allocated Bill', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'mode', label: 'Mode' },
            { key: 'reference', label: 'Ref / UTR', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'amount', label: 'Amount Paid', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#0F1E36]">{formatINR(r.amount)}</span> },
          ]}
          data={db.supplierPayments}
          searchKeys={['paymentNo', 'supplierName', 'purchaseNo', 'reference']}
          searchPlaceholder="Search supplier payments..."
        />
      )}

      {tab === 'outstanding' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#0F1E36]">Pending Receivables (Customers)</h3>
            <DataTable
              columns={[
                { key: 'number', label: 'Invoice', cellClassName: 'font-mono text-[12.5px] font-semibold' },
                { key: 'customerName', label: 'Customer' },
                { key: 'dueDate', label: 'Due', render: (r) => formatDate(r.dueDate) },
                { key: 'due', label: 'Balance', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-amber-700">{formatINR(r.due)}</span> },
                {
                  key: 'actions',
                  label: 'Action',
                  align: 'right',
                  render: (r) => (
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        setRcpForm({ date: todayISO(), customerId: r.customerId, invoiceId: r.id, amount: r.due, mode: 'UPI', reference: '', notes: '' });
                        setRcpOpen(true);
                      }}
                    >
                      Collect
                    </Button>
                  ),
                },
              ]}
              data={outstandingReceivables}
              searchKeys={['number', 'customerName']}
              pageSize={6}
              emptyTitle="All customer invoices settled"
            />
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#0F1E36]">Pending Payables (Suppliers)</h3>
            <DataTable
              columns={[
                { key: 'number', label: 'Bill No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
                { key: 'supplierName', label: 'Supplier' },
                { key: 'date', label: 'Bill Date', render: (r) => formatDate(r.date) },
                { key: 'due', label: 'Balance', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-red-700">{formatINR(r.due)}</span> },
                {
                  key: 'actions',
                  label: 'Action',
                  align: 'right',
                  render: (r) => (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setPayForm({ date: todayISO(), supplierId: r.supplierId, purchaseId: r.id, amount: r.due, mode: 'NEFT', reference: '', notes: '' });
                        setPayOpen(true);
                      }}
                    >
                      Pay
                    </Button>
                  ),
                },
              ]}
              data={outstandingPayables}
              searchKeys={['number', 'supplierName']}
              pageSize={6}
              emptyTitle="All supplier bills settled"
            />
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <DataTable
          columns={[
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'categoryName', label: 'Category', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.categoryName}</span> },
            { key: 'vendor', label: 'Paid To / Vendor' },
            { key: 'mode', label: 'Mode' },
            { key: 'reference', label: 'Ref', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'notes', label: 'Remarks' },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-red-700">{formatINR(r.amount)}</span> },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await askConfirm({ title: 'Delete Expense?', message: `Remove ${r.categoryName} entry of ${formatINR(r.amount)}?`, confirmLabel: 'Delete', danger: true });
                    if (ok) deleteRecord('expenses', r.id, 'Payments & Expenses', 'Expense');
                  }}
                  className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ),
            },
          ]}
          data={db.expenses}
          searchKeys={['categoryName', 'vendor', 'reference', 'notes']}
          searchPlaceholder="Search expenses..."
          filters={[
            {
              key: 'categoryId',
              label: 'Categories',
              options: db.expenseCategories.map((c) => ({ value: c.id, label: c.name })),
            },
          ]}
        />
      )}

      {tab === 'expenseCategories' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={() => { setCatForm({ name: '', description: '' }); setCatOpen(true); }}>
              <Plus className="w-3.5 h-3.5" /> Add Category
            </Button>
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Category Name', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
              { key: 'description', label: 'Description' },
              {
                key: 'spent',
                label: 'Total Spent',
                align: 'right',
                sortValue: (r) => db.expenses.filter((e) => e.categoryId === r.id).reduce((s, e) => s + Number(e.amount || 0), 0),
                render: (r) => {
                  const total = db.expenses.filter((e) => e.categoryId === r.id).reduce((s, e) => s + Number(e.amount || 0), 0);
                  return <span className="tabular-nums font-medium">{formatINR(total)}</span>;
                },
              },
              {
                key: 'actions',
                label: 'Action',
                align: 'right',
                render: (r) => (
                  <button
                    type="button"
                    onClick={async () => {
                      const linked = getLinkedReason('expenseCategory', r.id, db);
                      if (linked) return toast(`Cannot delete category: it is ${linked}.`, 'error');
                      const ok = await askConfirm({ title: 'Delete Category?', message: `Delete "${r.name}"?`, confirmLabel: 'Delete', danger: true });
                      if (ok) deleteRecord('expenseCategories', r.id, 'Payments & Expenses', 'Expense Category');
                    }}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ),
              },
            ]}
            data={db.expenseCategories}
            searchKeys={['name', 'description']}
          />
        </div>
      )}

      {tab === 'ledgers' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E7EE] rounded-lg p-4 flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Ledger Type">
                <select
                  className={selectClass}
                  value={ledgerType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setLedgerType(nextType);
                    setLedgerPartyId(nextType === 'customer' ? db.customers[0]?.id || '' : db.suppliers[0]?.id || '');
                  }}
                >
                  <option value="customer">Customer Ledger</option>
                  <option value="supplier">Supplier Ledger</option>
                </select>
              </Field>
              <Field label="Select Party">
                <select className={`${selectClass} min-w-[240px]`} value={ledgerPartyId} onChange={(e) => setLedgerPartyId(e.target.value)}>
                  {(ledgerType === 'customer' ? db.customers : db.suppliers).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportToCSV(
                  `ledger_${activeLedgerParty?.name || 'party'}.csv`,
                  ['Date', 'Reference', 'Type', 'Debit', 'Credit', 'Balance'],
                  ledgerRows.map((r) => [r.date, r.ref, r.type, r.debit, r.credit, r.balance])
                );
                toast('Ledger exported as CSV.', 'success');
              }}
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </Button>
          </div>

          <DataTable
            columns={[
              { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
              { key: 'ref', label: 'Reference', cellClassName: 'font-mono text-[12.5px] font-semibold' },
              { key: 'type', label: 'Transaction Type' },
              { key: 'debit', label: 'Debit (₹)', align: 'right', render: (r) => (r.debit > 0 ? <span className="tabular-nums">{formatINR(r.debit)}</span> : '—') },
              { key: 'credit', label: 'Credit (₹)', align: 'right', render: (r) => (r.credit > 0 ? <span className="tabular-nums text-[#1E5E4B]">{formatINR(r.credit)}</span> : '—') },
              { key: 'balance', label: 'Running Balance', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#0F1E36]">{formatINR(r.balance)}</span> },
            ]}
            data={ledgerRows}
            searchKeys={['ref', 'type']}
            emptyTitle="No ledger transactions yet"
          />
        </div>
      )}

      {/* Receive Payment Modal */}
      <Modal
        open={rcpOpen}
        onClose={() => setRcpOpen(false)}
        title="Record Customer Receipt"
        subtitle="Supports full, partial, or advance payment allocation."
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRcpOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="rcp-form">Save Receipt</Button>
          </>
        }
      >
        <form id="rcp-form" onSubmit={handleSaveReceipt} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Customer" required className="sm:col-span-2">
            <select className={selectClass} value={rcpForm.customerId} onChange={(e) => setRcpForm({ ...rcpForm, customerId: e.target.value, invoiceId: '' })}>
              {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Allocate to Invoice" className="sm:col-span-2">
            <select
              className={selectClass}
              value={rcpForm.invoiceId}
              onChange={(e) => {
                const inv = openCustInvoices.find((i) => i.id === e.target.value);
                setRcpForm({
                  ...rcpForm,
                  invoiceId: e.target.value,
                  amount: inv ? round2(inv.grandTotal - (inv.paidAmount || 0)) : rcpForm.amount,
                });
              }}
            >
              <option value="">Advance / On Account</option>
              {openCustInvoices.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.number} — Due: {formatINR(round2(i.grandTotal - (i.paidAmount || 0)))}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount Received (₹)" required>
            <input type="number" step="0.01" min="0.01" className={inputClass} value={rcpForm.amount} onChange={(e) => setRcpForm({ ...rcpForm, amount: e.target.value })} />
          </Field>
          <Field label="Receipt Date" required>
            <input type="date" className={inputClass} value={rcpForm.date} onChange={(e) => setRcpForm({ ...rcpForm, date: e.target.value })} />
          </Field>
          <Field label="Payment Mode">
            <select className={selectClass} value={rcpForm.mode} onChange={(e) => setRcpForm({ ...rcpForm, mode: e.target.value })}>
              {['UPI', 'NEFT', 'RTGS', 'Cheque', 'Cash'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="UTR / Reference">
            <input className={inputClass} value={rcpForm.reference} onChange={(e) => setRcpForm({ ...rcpForm, reference: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <input className={inputClass} value={rcpForm.notes} onChange={(e) => setRcpForm({ ...rcpForm, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Supplier Payment Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record Supplier Payment"
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="sup-pay-form">Save Payment</Button>
          </>
        }
      >
        <form id="sup-pay-form" onSubmit={handleSavePay} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Supplier" required className="sm:col-span-2">
            <select className={selectClass} value={payForm.supplierId} onChange={(e) => setPayForm({ ...payForm, supplierId: e.target.value, purchaseId: '' })}>
              {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Allocate to Bill" className="sm:col-span-2">
            <select
              className={selectClass}
              value={payForm.purchaseId}
              onChange={(e) => {
                const p = openSupBills.find((b) => b.id === e.target.value);
                setPayForm({
                  ...payForm,
                  purchaseId: e.target.value,
                  amount: p ? round2(p.grandTotal - (p.paidAmount || 0)) : payForm.amount,
                });
              }}
            >
              <option value="">Advance / On Account</option>
              {openSupBills.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.number} — Due: {formatINR(round2(p.grandTotal - (p.paidAmount || 0)))}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount Paid (₹)" required>
            <input type="number" step="0.01" min="0.01" className={inputClass} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
          </Field>
          <Field label="Payment Date" required>
            <input type="date" className={inputClass} value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} />
          </Field>
          <Field label="Mode">
            <select className={selectClass} value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}>
              {['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="UTR / Reference">
            <input className={inputClass} value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Expense Modal */}
      <Modal
        open={expOpen}
        onClose={() => setExpOpen(false)}
        title="Add Expense Entry"
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setExpOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="exp-form">Save Expense</Button>
          </>
        }
      >
        <form id="exp-form" onSubmit={handleSaveExpense} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Category" required>
            <select className={selectClass} value={expForm.categoryId} onChange={(e) => setExpForm({ ...expForm, categoryId: e.target.value })}>
              {db.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Date" required>
            <input type="date" className={inputClass} value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} />
          </Field>
          <Field label="Vendor / Payee" required>
            <input className={inputClass} value={expForm.vendor} onChange={(e) => setExpForm({ ...expForm, vendor: e.target.value })} placeholder="e.g., JVVNL Jaipur" />
          </Field>
          <Field label="Amount (₹)" required>
            <input type="number" step="0.01" min="0.01" className={inputClass} value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
          </Field>
          <Field label="Mode">
            <select className={selectClass} value={expForm.mode} onChange={(e) => setExpForm({ ...expForm, mode: e.target.value })}>
              {['NEFT', 'UPI', 'Bank Transfer', 'Cash', 'Cheque'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Reference">
            <input className={inputClass} value={expForm.reference} onChange={(e) => setExpForm({ ...expForm, reference: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <input className={inputClass} value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Expense Category Modal */}
      <Modal
        open={catOpen}
        onClose={() => setCatOpen(false)}
        title="Add Expense Category"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCatOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="exp-cat-form">Save Category</Button>
          </>
        }
      >
        <form id="exp-cat-form" onSubmit={handleSaveCat} className="space-y-3">
          <Field label="Category Name" required>
            <input className={inputClass} value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="e.g., Packing Tape & Consumables" />
          </Field>
          <Field label="Description">
            <textarea rows={2} className={inputClass} value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Printable Payment Receipt Modal */}
      <Modal
        open={Boolean(viewReceipt)}
        onClose={() => setViewReceipt(null)}
        title={`Payment Receipt — ${viewReceipt?.receiptNo || ''}`}
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <Button variant="primary" onClick={() => setViewReceipt(null)}>Done</Button>
          </>
        }
      >
        {viewReceipt && (
          <div className="print-invoice-root border border-slate-200 p-5 rounded-md space-y-4 text-xs bg-white">
            <div className="flex justify-between items-start border-b pb-3">
              <div>
                <p className="text-[12px] font-bold tracking-wider text-[#2F6F5E]">PAYMENT RECEIPT</p>
                <p className="text-base font-bold text-[#0F1E36] mt-0.5">{db.business.name}</p>
                <p className="text-slate-500">{db.business.city}, {db.business.state}</p>
              </div>
              <div className="text-right">
                <p className="font-mono font-semibold text-[#0F1E36]">{viewReceipt.receiptNo}</p>
                <p className="text-slate-500">{formatDate(viewReceipt.date)}</p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between"><span className="text-slate-500">Received From</span><span className="font-semibold text-[#0F1E36]">{viewReceipt.customerName}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Against Invoice</span><span className="font-mono">{viewReceipt.invoiceNo}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Payment Mode</span><span>{viewReceipt.mode}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Reference / UTR</span><span className="font-mono">{viewReceipt.reference || '—'}</span></div>
            </div>
            <div className="bg-[#F2F7F5] border border-[#D4E5DE] p-3 rounded flex justify-between items-center">
              <span className="font-semibold text-[#1E5E4B]">Amount Received</span>
              <span className="text-lg font-bold tabular-nums text-[#0F1E36]">{formatINR(viewReceipt.amount)}</span>
            </div>
            <p className="text-[12.5px] text-slate-600">{numberToIndianWords(viewReceipt.amount)}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
