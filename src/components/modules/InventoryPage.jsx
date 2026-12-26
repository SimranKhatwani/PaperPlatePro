import React, { useMemo, useState } from 'react';
import {
  Plus,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  PackageCheck,
  Play,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import {
  Button,
  Field,
  inputClass,
  KpiCard,
  Modal,
  PageHeader,
  SectionTabs,
  selectClass,
  StatusText,
} from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import { formatDate, formatINR, formatQty, round2, todayISO } from '../../utils/calculations.js';

const MACHINES = [
  'Line A — Hydraulic 1',
  'Line A — Hydraulic 2',
  'Line A — Auto Dona 2',
  'Line B — Heavy Press',
  'Line B — Hydraulic 1',
  'Line C — Semi-Auto 1',
];

const PIPELINE_STAGES = [
  { id: 'raw', step: 1, label: 'Raw Materials' },
  { id: 'wip', step: 2, label: 'Work in Progress' },
  { id: 'packaging', step: 3, label: 'Packaging' },
  { id: 'finished', step: 4, label: 'Finished Goods' },
];

function StageLineIndicator({ currentStep, nextStep, nextLabel }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 bg-[#F4F6F8] border border-[#E2E7EE] rounded-md px-3.5 py-2.5 text-[12.5px]">
      {PIPELINE_STAGES.map((st, idx) => {
        const isCurrent = st.step === currentStep;
        const isNext = st.step === nextStep;
        const isDone = st.step < currentStep;
        return (
          <React.Fragment key={st.id}>
            <span
              className={`font-semibold whitespace-nowrap ${
                isNext
                  ? 'text-[#174236] underline decoration-[#2F6F5E] decoration-2 underline-offset-4'
                  : isCurrent
                  ? 'text-[#0F1E36]'
                  : isDone
                  ? 'text-[#2F6F5E]'
                  : 'text-slate-400'
              }`}
            >
              {st.step}. {st.label}
              {isNext ? ` (${nextLabel || 'Next'})` : ''}
            </span>
            {idx < PIPELINE_STAGES.length - 1 && (
              <ArrowRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isCurrent ? 'text-[#2F6F5E]' : 'text-slate-300'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export function InventoryPage({ onNavigate }) {
  const {
    db,
    kpis,
    activeUser,
    createStockAdjustment,
    createProductionBatch,
    recordBatchOutput,
    approveBatchQC,
    recordPacking,
    toast,
  } = useErp();

  const [tab, setTab] = useState('raw');

  // Stock Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    date: todayISO(),
    itemType: 'raw',
    itemId: db.rawMaterials[0]?.id || '',
    type: 'Increase',
    qty: 10,
    reason: '',
  });

  // Stage 1 -> Stage 2 (Raw Material -> WIP Batch) modal
  const [wipModalMaterial, setWipModalMaterial] = useState(null);
  const [wipForm, setWipForm] = useState({
    date: todayISO(),
    bomId: '',
    machine: MACHINES[0],
    plannedQty: 5000,
    customQty: 0,
  });

  // Stage 2a -> Stage 2b (In Progress -> QC Pending) modal
  const [outputBatch, setOutputBatch] = useState(null);
  const [outputForm, setOutputForm] = useState({ producedQty: 0, wastageQty: 0 });

  // Stage 2b -> Stage 3 (QC Pending -> QC Approved / Ready to Pack) modal
  const [qcBatch, setQcBatch] = useState(null);
  const [qcForm, setQcForm] = useState({ rejectedQty: 0, qcInspector: activeUser || '', qcRemarks: '' });

  // Stage 3 -> Stage 4 (Ready to Pack -> Finished Goods) modal
  const [packProduct, setPackProduct] = useState(null);
  const [packForm, setPackForm] = useState({
    date: todayISO(),
    batchId: '',
    pcsPerPacket: 100,
    packetsProduced: 10,
    bagMaterialId: '',
    bagsUsed: 10,
    cartonMaterialId: '',
    cartonsUsed: 0,
    labelsUsed: 10,
    notes: '',
  });

  const rawItems = useMemo(() => db.rawMaterials.filter((m) => m.stockType === 'raw'), [db.rawMaterials]);
  const packItems = useMemo(() => db.rawMaterials.filter((m) => m.stockType === 'packaging'), [db.rawMaterials]);
  const bagItems = useMemo(
    () => packItems.filter((m) => m.name.toLowerCase().includes('bag') || m.sku.includes('BAG')),
    [packItems]
  );
  const cartonItems = useMemo(
    () => packItems.filter((m) => m.name.toLowerCase().includes('carton') || m.sku.includes('CTN')),
    [packItems]
  );
  const labelMat = useMemo(() => db.rawMaterials.find((m) => m.id === 'RM-09') || null, [db.rawMaterials]);

  const wipBatches = useMemo(
    () => db.productionBatches.filter((b) => ['In Progress', 'QC Pending'].includes(b.status)),
    [db.productionBatches]
  );
  const wipRunningCount = useMemo(
    () => wipBatches.filter((b) => b.status === 'In Progress').length,
    [wipBatches]
  );
  const wipQcCount = useMemo(
    () => wipBatches.filter((b) => b.status === 'QC Pending').length,
    [wipBatches]
  );
  const readyToPackProducts = useMemo(
    () => db.finishedProducts.filter((p) => Number(p.looseStock || 0) > 0),
    [db.finishedProducts]
  );
  const looseTotalPcs = useMemo(
    () => readyToPackProducts.reduce((s, p) => s + Number(p.looseStock || 0), 0),
    [readyToPackProducts]
  );

  const lowAlerts = useMemo(
    () => [
      ...kpis.lowStockRaw.map((m) => ({
        id: m.id,
        sku: m.sku,
        name: m.name,
        bucket: m.stockType === 'packaging' ? 'Packaging' : 'Raw Material',
        current: m.stock,
        min: m.minStock,
        unit: m.unit,
        status: m.stock <= m.minStock * 0.6 ? 'Critical' : 'Low Stock',
      })),
      ...kpis.lowStockFG.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        bucket: 'Finished Goods',
        current: p.packedStock,
        min: p.minStock,
        unit: p.packUnit,
        status: p.packedStock <= p.minStock * 0.6 ? 'Critical' : 'Low Stock',
      })),
    ],
    [kpis]
  );

  // Ordered strictly in the manufacturing line: 1 → 2 → 3 → 4, then utility views
  const tabs = [
    { id: 'raw', label: '1. Raw Materials', count: rawItems.length },
    { id: 'wip', label: '2. Work in Progress', count: wipBatches.length },
    { id: 'packaging', label: '3. Packaging', count: readyToPackProducts.length },
    { id: 'finished', label: '4. Finished Goods', count: db.finishedProducts.length },
    { id: 'adjustments', label: 'Adjustments', count: db.stockAdjustments.length },
    { id: 'ledger', label: 'Stock Ledger', count: db.stockLedger.length },
    { id: 'alerts', label: 'Low Stock Alerts', count: lowAlerts.length },
  ];

  // Open Stage 1 → Stage 2 modal
  const openSendToWip = (material) => {
    const matchingBoms = db.boms.filter((b) =>
      (b.materials || []).some((m) => m.materialId === material.id)
    );
    const chosenBom = matchingBoms[0] || db.boms[0] || null;
    setWipModalMaterial(material);
    setWipForm({
      date: todayISO(),
      bomId: chosenBom?.id || '',
      machine: MACHINES[0],
      plannedQty: 5000,
      customQty: 10,
    });
  };

  // Compute BOM requirements for Stage 1 → Stage 2 modal
  const wipPreview = useMemo(() => {
    if (!wipModalMaterial) return { bom: null, product: null, lines: [], hasShortage: false };
    const bom = db.boms.find((b) => b.id === wipForm.bomId) || null;
    const product = bom ? db.finishedProducts.find((p) => p.id === bom.productId) || null : null;
    const planned = Number(wipForm.plannedQty || 0);
    const factor = bom && Number(bom.outputQty || 0) > 0 ? planned / Number(bom.outputQty) : 0;

    const lines = bom
      ? (bom.materials || []).map((m) => {
          const rm = db.rawMaterials.find((r) => r.id === m.materialId);
          const requiredQty = round2(Number(m.qty || 0) * factor);
          return {
            materialId: m.materialId,
            materialName: rm?.name || m.materialName,
            qty: requiredQty,
            unit: rm?.unit || m.unit,
            available: Number(rm?.stock || 0),
          };
        })
      : [];

    // Ensure the clicked raw material is included if user selected an unrelated BOM
    if (!lines.some((l) => l.materialId === wipModalMaterial.id)) {
      lines.unshift({
        materialId: wipModalMaterial.id,
        materialName: wipModalMaterial.name,
        qty: round2(Number(wipForm.customQty || 0)),
        unit: wipModalMaterial.unit,
        available: Number(wipModalMaterial.stock || 0),
        isCustom: true,
      });
    }

    const hasShortage = lines.some((l) => l.qty <= 0 || l.qty > l.available);
    return { bom, product, lines, hasShortage };
  }, [wipModalMaterial, wipForm, db.boms, db.finishedProducts, db.rawMaterials]);

  const handleConfirmSendToWip = (e) => {
    e.preventDefault();
    if (!wipPreview.bom || !wipPreview.product) {
      return toast('Select a valid BOM / finished product.', 'error');
    }
    const ok = createProductionBatch({
      date: wipForm.date,
      productId: wipPreview.product.id,
      bomId: wipPreview.bom.id,
      machine: wipForm.machine,
      plannedQty: Number(wipForm.plannedQty || 0),
      producedQty: 0,
      wastageQty: 0,
      consumedMaterials: wipPreview.lines.map((l) => ({
        materialId: l.materialId,
        materialName: l.materialName,
        qty: l.qty,
        unit: l.unit,
      })),
    });
    if (ok) {
      setWipModalMaterial(null);
      setTab('wip');
    }
  };

  // Open Stage 2a → Stage 2b modal
  const openSendToQc = (batch) => {
    setOutputBatch(batch);
    setOutputForm({
      producedQty: batch.producedQty > 0 ? batch.producedQty : batch.plannedQty,
      wastageQty: batch.wastageQty || 0,
    });
  };

  const handleConfirmSendToQc = (e) => {
    e.preventDefault();
    const produced = Number(outputForm.producedQty || 0);
    const wastage = Number(outputForm.wastageQty || 0);
    if (produced <= 0) {
      return toast('Enter a produced quantity greater than 0 before sending to QC.', 'error');
    }
    if (recordBatchOutput(outputBatch.id, { producedQty: produced, wastageQty: wastage })) {
      setOutputBatch(null);
    }
  };

  // Open Stage 2b → Stage 3 modal
  const openApproveQc = (batch) => {
    setQcBatch(batch);
    setQcForm({
      rejectedQty: batch.rejectedQty || 0,
      qcInspector: activeUser || db.users?.[0]?.name || 'Quality Inspector',
      qcRemarks: 'Visual & edge check passed',
    });
  };

  const handleConfirmApproveQc = (e) => {
    e.preventDefault();
    if (
      approveBatchQC(qcBatch.id, {
        rejectedQty: Number(qcForm.rejectedQty || 0),
        qcInspector: qcForm.qcInspector,
        qcRemarks: qcForm.qcRemarks,
      })
    ) {
      setQcBatch(null);
      setTab('packaging');
    }
  };

  // Open Stage 3 → Stage 4 modal
  const openPackModal = (product) => {
    const approvedBatch = db.productionBatches.find(
      (b) =>
        b.productId === product.id &&
        b.qcStatus === 'Approved' &&
        Number(b.packedQty || 0) < Number(b.approvedQty || 0)
    );
    const pcsPerPacket = Number(product.pcsPerPacket || 100);
    const maxPackets = Math.floor(Number(product.looseStock || 0) / pcsPerPacket);
    const defaultPackets = Math.max(1, Math.min(maxPackets || 1, 10));
    const defaultBagId = product.defaultBagId || bagItems[0]?.id || '';

    setPackProduct(product);
    setPackForm({
      date: todayISO(),
      batchId: approvedBatch?.id || '',
      pcsPerPacket,
      packetsProduced: defaultPackets,
      bagMaterialId: defaultBagId,
      bagsUsed: defaultPackets,
      cartonMaterialId: '',
      cartonsUsed: 0,
      labelsUsed: defaultPackets,
      notes: '',
    });
  };

  const handleConfirmPack = (e) => {
    e.preventDefault();
    if (
      recordPacking({
        ...packForm,
        productId: packProduct.id,
        pcsPerPacket: Number(packForm.pcsPerPacket || 0),
        packetsProduced: Number(packForm.packetsProduced || 0),
        bagsUsed: Number(packForm.bagsUsed || 0),
        cartonsUsed: Number(packForm.cartonsUsed || 0),
        labelsUsed: Number(packForm.labelsUsed || 0),
      })
    ) {
      setPackProduct(null);
      setTab('finished');
    }
  };

  const handleSaveAdj = (e) => {
    e.preventDefault();
    if (createStockAdjustment(adjForm)) {
      setAdjOpen(false);
      setAdjForm({ ...adjForm, qty: 10, reason: '' });
    }
  };

  // Table columns
  const rawCols = [
    { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px] font-medium' },
    { key: 'name', label: 'Material Name', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
    {
      key: 'stock',
      label: 'Available Stock',
      align: 'right',
      render: (r) => (
        <span className={`tabular-nums font-semibold ${r.stock <= r.minStock ? 'text-amber-700' : 'text-[#0F1E36]'}`}>
          {formatQty(r.stock, r.unit)}
        </span>
      ),
    },
    { key: 'minStock', label: 'Min Level', align: 'right', render: (r) => <span className="tabular-nums text-slate-500">{formatQty(r.minStock, r.unit)}</span> },
    { key: 'avgRate', label: 'Avg Rate', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.avgRate)}/{r.unit}</span> },
    { key: 'value', label: 'Stock Value', align: 'right', sortValue: (r) => r.stock * r.avgRate, render: (r) => <span className="tabular-nums font-medium">{formatINR(r.stock * r.avgRate)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.stock <= r.minStock ? 'Low Stock' : 'Active'} /> },
    {
      key: 'actions',
      label: 'Next Stage',
      align: 'right',
      render: (r) => (
        <Button variant="primary" size="sm" onClick={() => openSendToWip(r)} disabled={Number(r.stock || 0) <= 0}>
          <Play className="w-3.5 h-3.5" />
          Send to WIP
        </Button>
      ),
    },
  ];

  const wipCols = [
    { key: 'batchNo', label: 'Batch No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
    { key: 'date', label: 'Start Date', render: (r) => formatDate(r.date) },
    { key: 'productName', label: 'Product', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.productName}</span> },
    { key: 'machine', label: 'Machine Line' },
    { key: 'plannedQty', label: 'Planned', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.plannedQty, 'Pcs')}</span> },
    { key: 'producedQty', label: 'Produced', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatQty(r.producedQty, 'Pcs')}</span> },
    {
      key: 'status',
      label: 'Current Status',
      render: (r) => (
        <div>
          <StatusText status={r.status} />
          <p className="text-[11.5px] text-slate-500 mt-0.5">
            {r.status === 'In Progress' ? '2a · Next: QC Inspection' : '2b · Next: Packaging'}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Next Stage',
      align: 'right',
      render: (r) =>
        r.status === 'In Progress' ? (
          <Button variant="primary" size="sm" onClick={() => openSendToQc(r)}>
            Send to QC
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        ) : (
          <Button variant="accent" size="sm" onClick={() => openApproveQc(r)}>
            <ClipboardCheck className="w-3.5 h-3.5" />
            Approve QC
          </Button>
        ),
    },
  ];

  const readyToPackCols = [
    { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px] font-medium' },
    {
      key: 'name',
      label: 'Product (QC Approved)',
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F1E36]">{r.name}</p>
          <p className="text-[12.5px] text-slate-500">
            {r.size} &middot; {r.gsm} GSM &middot; {r.pcsPerPacket} pcs/{r.packUnit}
          </p>
        </div>
      ),
    },
    {
      key: 'looseStock',
      label: 'Ready to Pack',
      align: 'right',
      render: (r) => (
        <span className="tabular-nums font-semibold text-[#0F1E36]">
          {formatQty(r.looseStock, 'Pcs')}
        </span>
      ),
    },
    {
      key: 'estPackets',
      label: 'Packable Output',
      align: 'right',
      sortValue: (r) => Math.floor(Number(r.looseStock || 0) / Number(r.pcsPerPacket || 100)),
      render: (r) => {
        const pkts = Math.floor(Number(r.looseStock || 0) / Number(r.pcsPerPacket || 100));
        return <span className="tabular-nums font-medium text-[#1E5E4B]">{formatQty(pkts, r.packUnit)}</span>;
      },
    },
    {
      key: 'packedStock',
      label: 'Already in Finished',
      align: 'right',
      render: (r) => <span className="tabular-nums text-slate-500">{formatQty(r.packedStock, r.packUnit)}</span>,
    },
    {
      key: 'actions',
      label: 'Next Stage',
      align: 'right',
      render: (r) => (
        <Button variant="accent" size="sm" onClick={() => openPackModal(r)}>
          <PackageCheck className="w-3.5 h-3.5" />
          Pack to Finished
        </Button>
      ),
    },
  ];

  const packSupplyCols = [
    { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px] font-medium' },
    { key: 'name', label: 'Packaging Supply', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
    {
      key: 'stock',
      label: 'Available Stock',
      align: 'right',
      render: (r) => (
        <span className={`tabular-nums font-semibold ${r.stock <= r.minStock ? 'text-amber-700' : 'text-[#0F1E36]'}`}>
          {formatQty(r.stock, r.unit)}
        </span>
      ),
    },
    { key: 'minStock', label: 'Min Level', align: 'right', render: (r) => <span className="tabular-nums text-slate-500">{formatQty(r.minStock, r.unit)}</span> },
    { key: 'avgRate', label: 'Avg Rate', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.avgRate)}/{r.unit}</span> },
    { key: 'value', label: 'Stock Value', align: 'right', sortValue: (r) => r.stock * r.avgRate, render: (r) => <span className="tabular-nums font-medium">{formatINR(r.stock * r.avgRate)}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.stock <= r.minStock ? 'Low Stock' : 'Active'} /> },
  ];

  const fgCols = [
    { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px] font-medium' },
    {
      key: 'name',
      label: 'Product Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F1E36]">{r.name}</p>
          <p className="text-[12.5px] text-slate-500">
            {r.size} &middot; {r.gsm} GSM &middot; {r.pcsPerPacket} pcs/{r.packUnit}
          </p>
        </div>
      ),
    },
    {
      key: 'packedStock',
      label: 'Packed Stock',
      align: 'right',
      render: (r) => (
        <span className={`tabular-nums font-semibold ${r.packedStock <= r.minStock ? 'text-amber-700' : 'text-[#1E5E4B]'}`}>
          {formatQty(r.packedStock, r.packUnit)}
        </span>
      ),
    },
    {
      key: 'looseStock',
      label: 'Pending in Stage 3',
      align: 'right',
      render: (r) =>
        Number(r.looseStock || 0) > 0 ? (
          <button
            type="button"
            onClick={() => openPackModal(r)}
            className="tabular-nums text-[#2F6F5E] hover:underline font-medium cursor-pointer"
          >
            {formatQty(r.looseStock, 'Pcs')}
          </button>
        ) : (
          <span className="text-slate-400">0 Pcs</span>
        ),
    },
    { key: 'minStock', label: 'Min Level', align: 'right', render: (r) => <span className="tabular-nums text-slate-500">{formatQty(r.minStock, r.packUnit)}</span> },
    { key: 'value', label: 'Est. Value', align: 'right', sortValue: (r) => r.packedStock * r.sellingPrice, render: (r) => <span className="tabular-nums font-medium">{formatINR(r.packedStock * r.sellingPrice)}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <StatusText status={r.packedStock <= r.minStock ? 'Low Stock' : 'Ready for Sale'} />,
    },
    {
      key: 'actions',
      label: 'Action',
      align: 'right',
      render: () => (
        <Button variant="secondary" size="sm" onClick={() => onNavigate('sales')}>
          Sell / Invoice
          <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      ),
    },
  ];

  const adjCols = [
    { key: 'number', label: 'Adj No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
    { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
    { key: 'itemName', label: 'Item', render: (r) => <span className="font-medium text-[#0F1E36]">{r.itemName}</span> },
    { key: 'itemType', label: 'Bucket', render: (r) => <span className="capitalize">{r.itemType}</span> },
    { key: 'type', label: 'Direction', render: (r) => <span className={r.type === 'Increase' ? 'text-[#1E5E4B] font-semibold' : 'text-red-700 font-semibold'}>{r.type}</span> },
    { key: 'qty', label: 'Qty', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatQty(r.qty, r.unit)}</span> },
    { key: 'reason', label: 'Reason' },
    { key: 'adjustedBy', label: 'By' },
  ];

  const ledgerCols = [
    { key: 'date', label: 'Date', render: (r) => <span className="tabular-nums">{formatDate(r.date)}</span> },
    { key: 'refNo', label: 'Reference', cellClassName: 'font-mono text-[12.5px] font-semibold text-[#0F1E36]' },
    { key: 'refType', label: 'Movement Type' },
    { key: 'bucket', label: 'Bucket', render: (r) => <span className="capitalize text-slate-600">{r.bucket}</span> },
    { key: 'itemName', label: 'Item', render: (r) => <span className="font-medium text-[#0F1E36]">{r.itemName}</span> },
    { key: 'inQty', label: 'In', align: 'right', render: (r) => (r.inQty > 0 ? <span className="tabular-nums font-semibold text-[#1E5E4B]">+{formatQty(r.inQty, r.unit)}</span> : <span className="text-slate-300">—</span>) },
    { key: 'outQty', label: 'Out', align: 'right', render: (r) => (r.outQty > 0 ? <span className="tabular-nums font-semibold text-red-700">-{formatQty(r.outQty, r.unit)}</span> : <span className="text-slate-300">—</span>) },
    { key: 'notes', label: 'Remarks' },
  ];

  const alertCols = [
    { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px]' },
    { key: 'name', label: 'Item', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
    { key: 'bucket', label: 'Stock Bucket' },
    { key: 'current', label: 'Current', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-amber-700">{formatQty(r.current, r.unit)}</span> },
    { key: 'min', label: 'Minimum', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.min, r.unit)}</span> },
    { key: 'status', label: 'Severity', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Action',
      align: 'right',
      render: (r) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onNavigate(r.bucket === 'Finished Goods' ? 'production' : 'purchases')}
        >
          {r.bucket === 'Finished Goods' ? 'Plan Production' : 'Create Purchase'}
        </Button>
      ),
    },
  ];

  // Derived modal preview figures
  const packPcsNeeded = Number(packForm.packetsProduced || 0) * Number(packForm.pcsPerPacket || 0);
  const packMaxPackets = packProduct
    ? Math.floor(Number(packProduct.looseStock || 0) / Math.max(1, Number(packForm.pcsPerPacket || 1)))
    : 0;
  const qcApprovedPreview = qcBatch
    ? Math.max(0, Number(qcBatch.producedQty || 0) - Number(qcForm.rejectedQty || 0))
    : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory"
        subtitle="Move stock step-by-step in sequence: Raw Materials → Work in Progress → Packaging → Finished Goods."
        actions={
          <Button variant="primary" onClick={() => setAdjOpen(true)}>
            <Plus className="w-4 h-4" />
            Stock Adjustment
          </Button>
        }
      />

      {/* Visual Linear 4-Stage Pipeline */}
      <div className="bg-white border border-[#E2E7EE] rounded-lg p-4">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-stretch gap-2.5">
          {[
            {
              id: 'raw',
              step: '1',
              title: 'Raw Materials',
              metric: `${rawItems.length} SKUs`,
              sub: formatINR(kpis.rawMaterialStockValue, false),
            },
            {
              id: 'wip',
              step: '2',
              title: 'Work in Progress',
              metric: `${wipBatches.length} active batches`,
              sub: `${wipRunningCount} running · ${wipQcCount} QC pending`,
            },
            {
              id: 'packaging',
              step: '3',
              title: 'Packaging',
              metric: `${formatQty(looseTotalPcs)} loose pcs`,
              sub: `${readyToPackProducts.length} ready · ${packItems.length} supplies`,
            },
            {
              id: 'finished',
              step: '4',
              title: 'Finished Goods',
              metric: `${formatQty(kpis.finishedGoodsPackets)} pkts`,
              sub: formatINR(kpis.finishedGoodsStockValue, false),
            },
          ].map((stage, idx, arr) => {
            const active = tab === stage.id;
            return (
              <React.Fragment key={stage.id}>
                <button
                  type="button"
                  onClick={() => setTab(stage.id)}
                  className={`text-left rounded-md border px-3.5 py-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EEF5F2] border-[#2F6F5E]'
                      : 'bg-[#FAFBFD] border-[#E2E7EE] hover:bg-[#F4F6F8]'
                  }`}
                >
                  <p className={`text-[11.5px] font-semibold uppercase tracking-wide ${active ? 'text-[#2F6F5E]' : 'text-slate-500'}`}>
                    Stage {stage.step}
                  </p>
                  <p className={`text-[14.5px] font-bold mt-0.5 ${active ? 'text-[#174236]' : 'text-[#0F1E36]'}`}>
                    {stage.title}
                  </p>
                  <p className="text-[13px] font-semibold text-[#0F1E36] tabular-nums mt-1">
                    {stage.metric}
                  </p>
                  <p className="text-[12px] text-slate-500 tabular-nums mt-0.5">
                    {stage.sub}
                  </p>
                </button>
                {idx < arr.length - 1 && (
                  <div className="hidden md:flex items-center justify-center text-slate-300">
                    <ArrowRight className="w-5 h-5" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Raw Material Value" value={formatINR(kpis.rawMaterialStockValue, false)} subtext={`${rawItems.length} active SKUs`} />
        <KpiCard label="Packaging Stock Value" value={formatINR(kpis.packagingStockValue, false)} subtext={`${packItems.length} packaging items`} />
        <KpiCard label="Finished Goods Value" value={formatINR(kpis.finishedGoodsStockValue, false)} subtext={`${formatQty(kpis.finishedGoodsPackets)} pkts · ${formatQty(kpis.finishedGoodsUnpackedPcs)} loose`} tone="accent" />
        <KpiCard label="Low Stock Alerts" value={String(lowAlerts.length)} subtext={lowAlerts.length > 0 ? 'Reorder / produce soon' : 'All stocks healthy'} tone={lowAlerts.length > 0 ? 'warning' : 'accent'} onClick={() => setTab('alerts')} />
      </div>

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      {/* STAGE 1: RAW MATERIALS */}
      {tab === 'raw' && (
        <div className="space-y-3">
          <div className="text-[13px] text-slate-600 bg-white border border-[#E2E7EE] rounded-md px-4 py-2.5 flex items-center gap-2">
            <span className="font-semibold text-[#0F1E36]">Stage 1 of 4:</span>
            <span>Click <strong>Send to WIP</strong> on any raw material to issue it into a production batch (Stage 2).</span>
          </div>
          <DataTable columns={rawCols} data={rawItems} searchKeys={['sku', 'name']} searchPlaceholder="Search raw materials..." />
        </div>
      )}

      {/* STAGE 2: WORK IN PROGRESS */}
      {tab === 'wip' && (
        <div className="space-y-3">
          <div className="text-[13px] text-slate-600 bg-white border border-[#E2E7EE] rounded-md px-4 py-2.5 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#0F1E36]">Stage 2 of 4:</span>
            <span>Batches advance strictly in order: <strong>In Progress</strong> → <strong>Send to QC</strong> → <strong>Approve QC</strong> → moves to Stage 3 (Packaging).</span>
          </div>
          <DataTable
            columns={wipCols}
            data={wipBatches}
            searchKeys={['batchNo', 'productName', 'machine', 'status']}
            searchPlaceholder="Search active WIP batches..."
            emptyTitle="No active WIP batches"
            emptyDescription="Go to Stage 1 (Raw Materials) and click Send to WIP to start a batch."
          />
        </div>
      )}

      {/* STAGE 3: PACKAGING (Ready to Pack + Packaging Supplies) */}
      {tab === 'packaging' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="text-[13px] text-slate-600 bg-white border border-[#E2E7EE] rounded-md px-4 py-2.5 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#0F1E36]">Stage 3 of 4:</span>
              <span>QC-approved loose items ready to pack. Click <strong>Pack to Finished</strong> to deduct poly bags/cartons and move into Stage 4 (Finished Goods).</span>
            </div>
            <DataTable
              columns={readyToPackCols}
              data={readyToPackProducts}
              searchKeys={['sku', 'name']}
              searchPlaceholder="Search QC-approved items ready to pack..."
              emptyTitle="Nothing waiting to pack"
              emptyDescription="Approve a batch in Stage 2 (Work in Progress) to bring loose output here."
            />
          </div>

          <div className="space-y-2.5">
            <div>
              <h3 className="text-[15.5px] font-bold text-[#0F1E36]">Packaging Material Supplies</h3>
              <p className="text-[13px] text-slate-500">Bags, master cartons, and barcode labels consumed automatically during packing.</p>
            </div>
            <DataTable
              columns={packSupplyCols}
              data={packItems}
              searchKeys={['sku', 'name']}
              searchPlaceholder="Search packaging materials..."
            />
          </div>
        </div>
      )}

      {/* STAGE 4: FINISHED GOODS */}
      {tab === 'finished' && (
        <div className="space-y-3">
          <div className="text-[13px] text-slate-600 bg-white border border-[#E2E7EE] rounded-md px-4 py-2.5 flex flex-wrap items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
            <span className="font-semibold text-[#0F1E36]">Stage 4 of 4:</span>
            <span>Packed finished goods ready for GST invoicing and dispatch.</span>
          </div>
          <DataTable columns={fgCols} data={db.finishedProducts} searchKeys={['sku', 'name', 'size']} searchPlaceholder="Search finished products..." />
        </div>
      )}

      {/* UTILITY TABS */}
      {tab === 'adjustments' && <DataTable columns={adjCols} data={db.stockAdjustments} searchKeys={['number', 'itemName', 'reason']} searchPlaceholder="Search adjustments..." />}
      {tab === 'ledger' && (
        <DataTable
          columns={ledgerCols}
          data={db.stockLedger}
          searchKeys={['refNo', 'refType', 'itemName', 'notes']}
          searchPlaceholder="Search ref no., item, or movement..."
          filters={[
            {
              key: 'bucket',
              label: 'Buckets',
              options: [
                { value: 'raw', label: 'Raw' },
                { value: 'wip', label: 'WIP' },
                { value: 'packaging', label: 'Packaging' },
                { value: 'finished', label: 'Finished' },
              ],
            },
          ]}
          pageSize={12}
        />
      )}
      {tab === 'alerts' && (
        lowAlerts.length === 0 ? (
          <div className="bg-white border border-[#E2E7EE] rounded-lg p-10 text-center text-sm text-slate-600">
            All raw materials, packaging supplies, and finished products are above minimum stock levels.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{lowAlerts.length} item(s) are at or below minimum threshold. Raise a purchase or start a production batch to avoid stockouts.</span>
            </div>
            <DataTable columns={alertCols} data={lowAlerts} searchKeys={['sku', 'name', 'bucket']} searchPlaceholder="Search alerts..." />
          </div>
        )
      )}

      {/* MODAL 1: Stage 1 → Stage 2 (Raw Materials → Work in Progress) */}
      <Modal
        open={Boolean(wipModalMaterial)}
        onClose={() => setWipModalMaterial(null)}
        title={`Send to Work in Progress — ${wipModalMaterial?.name || ''}`}
        subtitle={
          wipModalMaterial
            ? `Available: ${formatQty(wipModalMaterial.stock, wipModalMaterial.unit)} · Starts a new batch in Stage 2`
            : ''
        }
        width="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setWipModalMaterial(null)}>Cancel</Button>
            <Button variant="primary" type="submit" form="send-to-wip-form" disabled={wipPreview.hasShortage}>
              Start Batch (Move to Stage 2)
            </Button>
          </>
        }
      >
        {wipModalMaterial && (
          <form id="send-to-wip-form" onSubmit={handleConfirmSendToWip} className="space-y-4">
            <StageLineIndicator currentStep={1} nextStep={2} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Target Product / BOM" required className="sm:col-span-2">
                <select
                  className={selectClass}
                  value={wipForm.bomId}
                  onChange={(e) => setWipForm({ ...wipForm, bomId: e.target.value })}
                >
                  {db.boms.map((b) => {
                    const uses = (b.materials || []).some((m) => m.materialId === wipModalMaterial.id);
                    return (
                      <option key={b.id} value={b.id}>
                        {b.productName} ({b.code}){uses ? ' — Uses this material' : ''}
                      </option>
                    );
                  })}
                </select>
              </Field>
              <Field label="Planned Output (Pcs)" required>
                <input
                  type="number"
                  min="100"
                  step="100"
                  className={inputClass}
                  value={wipForm.plannedQty}
                  onChange={(e) => setWipForm({ ...wipForm, plannedQty: e.target.value })}
                />
              </Field>
              <Field label="Machine Line" required>
                <select
                  className={selectClass}
                  value={wipForm.machine}
                  onChange={(e) => setWipForm({ ...wipForm, machine: e.target.value })}
                >
                  {MACHINES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </Field>
              <Field label="Start Date" required>
                <input
                  type="date"
                  className={inputClass}
                  value={wipForm.date}
                  onChange={(e) => setWipForm({ ...wipForm, date: e.target.value })}
                />
              </Field>
              {wipPreview.lines.some((l) => l.isCustom) && (
                <Field label={`Qty to Issue (${wipModalMaterial.unit})`} required>
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    className={inputClass}
                    value={wipForm.customQty}
                    onChange={(e) => setWipForm({ ...wipForm, customQty: e.target.value })}
                  />
                </Field>
              )}
            </div>

            <div className="border border-[#E2E7EE] rounded-md overflow-hidden">
              <div className="px-3.5 py-2 bg-[#F8FAFC] border-b border-[#E2E7EE] text-[12.5px] font-semibold text-[#0F1E36]">
                Materials to Issue from Raw Stock
              </div>
              <div className="divide-y divide-[#EEF2F6]">
                {wipPreview.lines.map((line) => {
                  const short = line.qty > line.available;
                  return (
                    <div key={line.materialId} className="px-3.5 py-2.5 flex items-center justify-between text-[13px] gap-3">
                      <span className="font-medium text-[#0F1E36]">{line.materialName}</span>
                      <span className={`tabular-nums font-semibold whitespace-nowrap ${short ? 'text-red-700' : 'text-[#1E5E4B]'}`}>
                        {formatQty(line.qty, line.unit)}{' '}
                        <span className="font-normal text-slate-500">/ {formatQty(line.available, line.unit)} avail</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            {wipPreview.hasShortage && (
              <p className="text-[13px] text-red-700 font-medium">
                Insufficient raw stock for one or more required materials. Reduce planned quantity or record a purchase first.
              </p>
            )}
          </form>
        )}
      </Modal>

      {/* MODAL 2a: Stage 2a → Stage 2b (In Progress → QC Pending) */}
      <Modal
        open={Boolean(outputBatch)}
        onClose={() => setOutputBatch(null)}
        title={`Send to Quality Control — ${outputBatch?.batchNo || ''}`}
        subtitle={outputBatch ? `${outputBatch.productName} · Planned ${formatQty(outputBatch.plannedQty, 'Pcs')}` : ''}
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOutputBatch(null)}>Cancel</Button>
            <Button variant="primary" type="submit" form="send-to-qc-form">
              Update Status to QC Pending
            </Button>
          </>
        }
      >
        {outputBatch && (
          <form id="send-to-qc-form" onSubmit={handleConfirmSendToQc} className="space-y-4">
            <StageLineIndicator currentStep={2} nextStep={2} nextLabel="Next: QC Pending" />
            <p className="text-[13px] text-slate-600">
              Record machine output to advance this batch from <strong>In Progress</strong> to <strong>QC Pending</strong> before moving to Stage 3 (Packaging).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Produced Qty (Pcs)" required>
                <input
                  type="number"
                  min="1"
                  className={inputClass}
                  value={outputForm.producedQty}
                  onChange={(e) => setOutputForm({ ...outputForm, producedQty: e.target.value })}
                />
              </Field>
              <Field label="Wastage / Scrap Qty (Pcs)">
                <input
                  type="number"
                  min="0"
                  className={inputClass}
                  value={outputForm.wastageQty}
                  onChange={(e) => setOutputForm({ ...outputForm, wastageQty: e.target.value })}
                />
              </Field>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 2b: Stage 2 → Stage 3 (QC Pending → Packaging / Ready to Pack) */}
      <Modal
        open={Boolean(qcBatch)}
        onClose={() => setQcBatch(null)}
        title={`Approve QC & Send to Packaging — ${qcBatch?.batchNo || ''}`}
        subtitle={qcBatch ? `${qcBatch.productName} · Produced ${formatQty(qcBatch.producedQty, 'Pcs')}` : ''}
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setQcBatch(null)}>Cancel</Button>
            <Button variant="accent" type="submit" form="approve-qc-form">
              Approve &amp; Move to Stage 3
            </Button>
          </>
        }
      >
        {qcBatch && (
          <form id="approve-qc-form" onSubmit={handleConfirmApproveQc} className="space-y-4">
            <StageLineIndicator currentStep={2} nextStep={3} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Rejected Qty (Pcs)">
                <input
                  type="number"
                  min="0"
                  max={qcBatch.producedQty}
                  className={inputClass}
                  value={qcForm.rejectedQty}
                  onChange={(e) => setQcForm({ ...qcForm, rejectedQty: e.target.value })}
                />
              </Field>
              <Field label="Inspector" required>
                <select
                  className={selectClass}
                  value={qcForm.qcInspector}
                  onChange={(e) => setQcForm({ ...qcForm, qcInspector: e.target.value })}
                >
                  {db.users.map((u) => (
                    <option key={u.id} value={u.name}>{u.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="QC Remarks" className="sm:col-span-2">
                <input
                  className={inputClass}
                  value={qcForm.qcRemarks}
                  onChange={(e) => setQcForm({ ...qcForm, qcRemarks: e.target.value })}
                  placeholder="Rim curling, lamination & thickness check"
                />
              </Field>
            </div>
            <div className="bg-[#F2F7F5] border border-[#CFE2DA] rounded-md px-4 py-3 text-[13.5px] flex items-center justify-between">
              <span className="text-slate-700">Good Qty moving to Stage 3 (Ready to Pack)</span>
              <span className="font-bold text-[#174236] tabular-nums">{formatQty(qcApprovedPreview, 'Pcs')}</span>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 3: Stage 3 → Stage 4 (Packaging → Finished Goods) */}
      <Modal
        open={Boolean(packProduct)}
        onClose={() => setPackProduct(null)}
        title={`Pack to Finished Goods — ${packProduct?.name || ''}`}
        subtitle={
          packProduct
            ? `Available loose stock: ${formatQty(packProduct.looseStock, 'Pcs')} · Moves into Stage 4`
            : ''
        }
        width="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPackProduct(null)}>Cancel</Button>
            <Button
              variant="accent"
              type="submit"
              form="pack-to-fg-form"
              disabled={packPcsNeeded <= 0 || packPcsNeeded > Number(packProduct?.looseStock || 0)}
            >
              Pack &amp; Move to Stage 4
            </Button>
          </>
        }
      >
        {packProduct && (
          <form id="pack-to-fg-form" onSubmit={handleConfirmPack} className="space-y-4">
            <StageLineIndicator currentStep={3} nextStep={4} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Packing Date" required>
                <input
                  type="date"
                  className={inputClass}
                  value={packForm.date}
                  onChange={(e) => setPackForm({ ...packForm, date: e.target.value })}
                />
              </Field>
              <Field label={`Pcs per ${packProduct.packUnit}`} required>
                <input
                  type="number"
                  min="1"
                  className={inputClass}
                  value={packForm.pcsPerPacket}
                  onChange={(e) => setPackForm({ ...packForm, pcsPerPacket: e.target.value })}
                />
              </Field>
              <Field label={`Packets to Pack (max ${packMaxPackets})`} required>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, packMaxPackets)}
                  className={inputClass}
                  value={packForm.packetsProduced}
                  onChange={(e) => {
                    const nextPkts = e.target.value;
                    setPackForm({
                      ...packForm,
                      packetsProduced: nextPkts,
                      bagsUsed: nextPkts,
                      labelsUsed: nextPkts,
                    });
                  }}
                />
              </Field>
              <Field label="Poly Bag Material">
                <select
                  className={selectClass}
                  value={packForm.bagMaterialId}
                  onChange={(e) => setPackForm({ ...packForm, bagMaterialId: e.target.value })}
                >
                  <option value="">None</option>
                  {bagItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.stock} avail)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Master Carton (Optional)">
                <select
                  className={selectClass}
                  value={packForm.cartonMaterialId}
                  onChange={(e) => setPackForm({ ...packForm, cartonMaterialId: e.target.value })}
                >
                  <option value="">None</option>
                  {cartonItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.stock} avail)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Cartons Used">
                <input
                  type="number"
                  min="0"
                  disabled={!packForm.cartonMaterialId}
                  className={inputClass}
                  value={packForm.cartonsUsed}
                  onChange={(e) => setPackForm({ ...packForm, cartonsUsed: e.target.value })}
                />
              </Field>
            </div>

            <div className="bg-[#F2F7F5] border border-[#CFE2DA] rounded-md px-4 py-3 text-[13px] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-700">Loose pcs deducted from Stage 3</span>
                <span className={`font-bold tabular-nums ${packPcsNeeded > packProduct.looseStock ? 'text-red-700' : 'text-[#174236]'}`}>
                  {formatQty(packPcsNeeded, 'Pcs')} / {formatQty(packProduct.looseStock, 'Pcs')}
                </span>
              </div>
              {labelMat && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Barcode labels used ({labelMat.stock} avail)</span>
                  <span className="tabular-nums font-medium">{packForm.labelsUsed} Pcs</span>
                </div>
              )}
            </div>
          </form>
        )}
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Manual Stock Adjustment"
        subtitle="Adjust physical count discrepancies. Negative stock is blocked automatically."
        width="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="stock-adj-form">Apply Adjustment</Button>
          </>
        }
      >
        <form id="stock-adj-form" onSubmit={handleSaveAdj} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Stock Bucket" required>
            <select
              className={selectClass}
              value={adjForm.itemType}
              onChange={(e) => {
                const nextType = e.target.value;
                const firstId =
                  nextType === 'finished'
                    ? db.finishedProducts[0]?.id || ''
                    : db.rawMaterials.find((m) => m.stockType === nextType)?.id || '';
                setAdjForm({ ...adjForm, itemType: nextType, itemId: firstId });
              }}
            >
              <option value="raw">Raw Material</option>
              <option value="packaging">Packaging Material</option>
              <option value="finished">Finished Goods (Packets)</option>
            </select>
          </Field>
          <Field label="Date" required>
            <input type="date" className={inputClass} value={adjForm.date} onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })} />
          </Field>
          <Field label="Item" required className="sm:col-span-2">
            <select className={selectClass} value={adjForm.itemId} onChange={(e) => setAdjForm({ ...adjForm, itemId: e.target.value })}>
              {adjForm.itemType === 'finished'
                ? db.finishedProducts.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} (Avail: {p.packedStock} {p.packUnit})</option>
                  ))
                : db.rawMaterials
                    .filter((m) => m.stockType === adjForm.itemType)
                    .map((m) => (
                      <option key={m.id} value={m.id}>{m.name} (Avail: {m.stock} {m.unit})</option>
                    ))}
            </select>
          </Field>
          <Field label="Adjustment Type" required>
            <select className={selectClass} value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })}>
              <option value="Increase">Increase (+)</option>
              <option value="Decrease">Decrease (-)</option>
            </select>
          </Field>
          <Field label="Quantity" required>
            <input type="number" step="0.01" min="0.01" className={inputClass} value={adjForm.qty} onChange={(e) => setAdjForm({ ...adjForm, qty: e.target.value })} />
          </Field>
          <Field label="Audit Reason" required className="sm:col-span-2">
            <textarea rows={2} required className={inputClass} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Physical count variance, moisture damage, etc." />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
