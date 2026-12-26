import React, { useMemo, useState } from 'react';
import { Plus, Trash2, CheckCircle2, PackageCheck, ClipboardCheck, Play } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, Field, inputClass, KpiCard, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import {
  calculateBOMRequirements,
  formatDate,
  formatINR,
  formatQty,
  getLinkedReason,
  getNextDocNumber,
  todayISO,
} from '../../utils/calculations.js';

export function ProductionPage() {
  const {
    db,
    saveRecord,
    deleteRecord,
    askConfirm,
    toast,
    createProductionBatch,
    recordBatchOutput,
    approveBatchQC,
    recordPacking,
  } = useErp();

  const [tab, setTab] = useState('batches');
  const [bomOpen, setBomOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [outputBatch, setOutputBatch] = useState(null);
  const [qcBatch, setQcBatch] = useState(null);
  const [packOpen, setPackOpen] = useState(false);

  const [bomForm, setBomForm] = useState({
    code: '',
    name: '',
    productId: db.finishedProducts[0]?.id || '',
    outputQty: 1000,
    notes: '',
    materials: [{ materialId: db.rawMaterials.find((m) => m.stockType === 'raw')?.id || '', qty: 6 }],
  });

  const [planForm, setPlanForm] = useState({
    date: todayISO(),
    targetDate: todayISO(),
    bomId: db.boms[0]?.id || '',
    plannedQty: 10000,
    notes: '',
  });

  const [batchForm, setBatchForm] = useState({
    date: todayISO(),
    planId: '',
    bomId: db.boms[0]?.id || '',
    machine: 'Line A — Hydraulic 1',
    plannedQty: 10000,
    producedQty: 0,
    wastageQty: 0,
    materials: [],
  });

  const [outputForm, setOutputForm] = useState({ producedQty: 0, wastageQty: 0 });
  const [qcForm, setQcForm] = useState({ rejectedQty: 0, qcInspector: 'Sunita Rathore', qcRemarks: '' });

  const [packForm, setPackForm] = useState({
    date: todayISO(),
    batchId: '',
    productId: db.finishedProducts[0]?.id || '',
    pcsPerPacket: db.finishedProducts[0]?.pcsPerPacket || 100,
    packetsProduced: 10,
    bagMaterialId: db.finishedProducts[0]?.defaultBagId || db.rawMaterials.find((m) => m.stockType === 'packaging')?.id || '',
    cartonMaterialId: 'RM-08',
    cartonsUsed: 1,
    notes: '',
  });

  // Live BOM requirement calculations
  const planBom = db.boms.find((b) => b.id === planForm.bomId);
  const planReqs = useMemo(
    () => calculateBOMRequirements(planBom, planForm.plannedQty, db.rawMaterials),
    [planBom, planForm.plannedQty, db.rawMaterials]
  );

  const batchBom = db.boms.find((b) => b.id === batchForm.bomId);
  const batchReqs = useMemo(
    () => calculateBOMRequirements(batchBom, batchForm.plannedQty, db.rawMaterials),
    [batchBom, batchForm.plannedQty, db.rawMaterials]
  );

  const openNewBatch = (fromPlan = null) => {
    const bomId = fromPlan?.bomId || db.boms[0]?.id || '';
    const plannedQty = fromPlan?.plannedQty || 10000;
    const bom = db.boms.find((b) => b.id === bomId);
    const calc = calculateBOMRequirements(bom, plannedQty, db.rawMaterials);
    setBatchForm({
      date: todayISO(),
      planId: fromPlan?.id || '',
      bomId,
      machine: 'Line A — Hydraulic 1',
      plannedQty,
      producedQty: 0,
      wastageQty: 0,
      materials: calc.lines.map((l) => ({
        materialId: l.materialId,
        materialName: l.materialName,
        unit: l.unit,
        qty: l.requiredQty,
      })),
    });
    setBatchOpen(true);
  };

  const handleBatchBomOrQtyChange = (nextBomId, nextQty) => {
    const bom = db.boms.find((b) => b.id === nextBomId);
    const calc = calculateBOMRequirements(bom, nextQty, db.rawMaterials);
    setBatchForm((prev) => ({
      ...prev,
      bomId: nextBomId,
      plannedQty: nextQty,
      materials: calc.lines.map((l) => ({
        materialId: l.materialId,
        materialName: l.materialName,
        unit: l.unit,
        qty: l.requiredQty,
      })),
    }));
  };

  const handleSaveBom = (e) => {
    e.preventDefault();
    const product = db.finishedProducts.find((p) => p.id === bomForm.productId);
    const validMats = bomForm.materials
      .filter((m) => m.materialId && Number(m.qty) > 0)
      .map((m) => {
        const rm = db.rawMaterials.find((r) => r.id === m.materialId);
        return { materialId: rm.id, materialName: rm.name, qty: Number(m.qty), unit: rm.unit };
      });
    if (!bomForm.name.trim() || validMats.length === 0) {
      return toast('Enter BOM name and at least one raw material.', 'error');
    }
    saveRecord(
      'boms',
      {
        ...bomForm,
        code: bomForm.code || `BOM-${product?.sku || 'NEW'}`,
        productName: product?.name || '',
        outputQty: Number(bomForm.outputQty || 1000),
        outputUnit: 'Pcs',
        materials: validMats,
      },
      'Production',
      'BOM'
    );
    setBomOpen(false);
  };

  const handleSavePlan = (e) => {
    e.preventDefault();
    const bom = db.boms.find((b) => b.id === planForm.bomId);
    if (!bom || Number(planForm.plannedQty) <= 0) {
      return toast('Select a valid BOM and quantity.', 'error');
    }
    const number = getNextDocNumber('PLN-26-', db.productionPlans);
    saveRecord(
      'productionPlans',
      {
        number,
        date: planForm.date,
        targetDate: planForm.targetDate,
        bomId: bom.id,
        productId: bom.productId,
        productName: bom.productName,
        plannedQty: Number(planForm.plannedQty),
        status: 'Planned',
        notes: planForm.notes,
      },
      'Production',
      'Production Plan'
    );
    setPlanOpen(false);
  };

  const handleSaveBatch = (e) => {
    e.preventDefault();
    if (!batchBom) return toast('Select a BOM.', 'error');
    const ok = createProductionBatch({
      date: batchForm.date,
      planId: batchForm.planId || null,
      productId: batchBom.productId,
      bomId: batchBom.id,
      machine: batchForm.machine,
      plannedQty: Number(batchForm.plannedQty),
      producedQty: Number(batchForm.producedQty || 0),
      wastageQty: Number(batchForm.wastageQty || 0),
      consumedMaterials: batchForm.materials,
    });
    if (ok) setBatchOpen(false);
  };

  const handleOutputSave = (e) => {
    e.preventDefault();
    if (!outputBatch) return;
    if (recordBatchOutput(outputBatch.id, outputForm)) {
      setOutputBatch(null);
    }
  };

  const handleQcApprove = (e) => {
    e.preventDefault();
    if (!qcBatch) return;
    if (approveBatchQC(qcBatch.id, qcForm)) {
      setQcBatch(null);
    }
  };

  const openPackingModal = (fromBatch = null) => {
    const prodId = fromBatch?.productId || db.finishedProducts[0]?.id || '';
    const prod = db.finishedProducts.find((p) => p.id === prodId);
    const pcsPerPkt = prod?.pcsPerPacket || 100;
    const availLoose = fromBatch
      ? Math.max(0, Number(fromBatch.approvedQty || 0) - Number(fromBatch.packedQty || 0))
      : Number(prod?.looseStock || 0);
    const suggestedPkts = Math.max(1, Math.floor(availLoose / pcsPerPkt));
    setPackForm({
      date: todayISO(),
      batchId: fromBatch?.id || '',
      productId: prodId,
      pcsPerPacket: pcsPerPkt,
      packetsProduced: suggestedPkts,
      bagMaterialId: prod?.defaultBagId || db.rawMaterials.find((m) => m.stockType === 'packaging')?.id || '',
      cartonMaterialId: 'RM-08',
      cartonsUsed: Math.max(0, Math.ceil(suggestedPkts / 20)),
      notes: fromBatch ? `Packing from ${fromBatch.batchNo}` : '',
    });
    setPackOpen(true);
  };

  const handleSavePacking = (e) => {
    e.preventDefault();
    const ok = recordPacking({
      ...packForm,
      bagsUsed: Number(packForm.packetsProduced),
      labelsUsed: Number(packForm.packetsProduced),
    });
    if (ok) setPackOpen(false);
  };

  // Flattened consumption & wastage rows derived from batches
  const consumptionRows = useMemo(() => {
    const rows = [];
    db.productionBatches.forEach((b) => {
      (b.consumedMaterials || []).forEach((m, i) => {
        rows.push({
          id: `${b.id}-${i}`,
          date: b.date,
          batchNo: b.batchNo,
          productName: b.productName,
          materialName: m.materialName,
          qty: m.qty,
          unit: m.unit,
          status: b.status,
        });
      });
    });
    return rows;
  }, [db.productionBatches]);

  const wastageRows = useMemo(
    () =>
      db.productionBatches.map((b) => {
        const totalLoss = Number(b.wastageQty || 0) + Number(b.rejectedQty || 0);
        const pct = b.producedQty + b.wastageQty > 0 ? ((totalLoss / (b.producedQty + b.wastageQty)) * 100).toFixed(2) : '0.00';
        return { ...b, totalLoss, lossPct: Number(pct) };
      }),
    [db.productionBatches]
  );

  const qcPendingBatches = db.productionBatches.filter((b) => b.status === 'QC Pending' || b.qcStatus === 'Approved');

  const tabs = [
    { id: 'boms', label: 'Bill of Materials', count: db.boms.length },
    { id: 'plans', label: 'Planning', count: db.productionPlans.length },
    { id: 'batches', label: 'Batches', count: db.productionBatches.length },
    { id: 'consumption', label: 'Consumption', count: consumptionRows.length },
    { id: 'wastage', label: 'Wastage', count: wastageRows.length },
    { id: 'qc', label: 'Quality Control', count: db.productionBatches.filter((b) => b.status === 'QC Pending').length },
    { id: 'packing', label: 'Packing', count: db.packingRecords.length },
  ];

  const totalApproved = db.productionBatches.reduce((s, b) => s + Number(b.approvedQty || 0), 0);
  const totalWastage = db.productionBatches.reduce((s, b) => s + Number(b.wastageQty || 0) + Number(b.rejectedQty || 0), 0);
  const totalPackets = db.packingRecords.reduce((s, p) => s + Number(p.packetsProduced || 0), 0);
  const pendingQcCount = db.productionBatches.filter((b) => b.status === 'QC Pending').length;

  const packProduct = db.finishedProducts.find((p) => p.id === packForm.productId);
  const packPcsNeeded = Number(packForm.packetsProduced || 0) * Number(packForm.pcsPerPacket || 100);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Production & Packing"
        subtitle="BOM recipes, automatic requirement checks, batch execution, wastage, QC approval, and packet conversion."
        actions={
          <>
            <Button variant="secondary" onClick={() => setPlanOpen(true)}>Plan Production</Button>
            <Button variant="secondary" onClick={() => openPackingModal(null)}>
              <PackageCheck className="w-4 h-4" />
              Pack Goods
            </Button>
            <Button variant="primary" onClick={() => openNewBatch(null)}>
              <Plus className="w-4 h-4" />
              New Batch
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="QC Approved Output" value={formatQty(totalApproved, 'Pcs')} subtext={`${db.productionBatches.length} total batches`} tone="accent" />
        <KpiCard label="Wastage & Rejects" value={formatQty(totalWastage, 'Pcs')} subtext={totalApproved + totalWastage > 0 ? `${((totalWastage / (totalApproved + totalWastage)) * 100).toFixed(1)}% loss rate` : '0% loss'} tone="warning" />
        <KpiCard label="Pending QC Inspection" value={String(pendingQcCount)} subtext="Batches awaiting approval" onClick={() => setTab('qc')} />
        <KpiCard label="Packets Packed" value={formatQty(totalPackets, 'Pkt')} subtext={`${db.packingRecords.length} packing runs`} />
      </div>

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      {/* BOM TAB */}
      {tab === 'boms' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={() => setBomOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Add BOM Recipe
            </Button>
          </div>
          <DataTable
            columns={[
              { key: 'code', label: 'BOM Code', cellClassName: 'font-mono text-[12.5px] font-semibold' },
              { key: 'name', label: 'Recipe Name', render: (r) => (<div><p className="font-semibold text-[#0F1E36]">{r.name}</p><p className="text-[12.5px] text-slate-500">{r.productName}</p></div>) },
              { key: 'outputQty', label: 'Base Output', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.outputQty, r.outputUnit)}</span> },
              {
                key: 'materials',
                label: 'Raw Materials Required',
                sortable: false,
                render: (r) => (
                  <div className="space-y-0.5 text-[12.5px]">
                    {(r.materials || []).map((m, i) => (
                      <div key={i}>{m.materialName} — <span className="font-mono font-medium">{m.qty} {m.unit}</span></div>
                    ))}
                  </div>
                ),
              },
              {
                key: 'estCost',
                label: 'Est. Mat. Cost',
                align: 'right',
                sortValue: (r) => calculateBOMRequirements(r, r.outputQty, db.rawMaterials).totalEstimatedCost,
                render: (r) => <span className="tabular-nums font-medium">{formatINR(calculateBOMRequirements(r, r.outputQty, db.rawMaterials).totalEstimatedCost)}</span>,
              },
              {
                key: 'actions',
                label: 'Actions',
                align: 'right',
                render: (r) => (
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="secondary" size="sm" onClick={() => openNewBatch({ bomId: r.id, plannedQty: 10000 })}>Run</Button>
                    <button
                      type="button"
                      onClick={async () => {
                        const linked = getLinkedReason('bom', r.id, db);
                        if (linked) return toast(`Cannot delete BOM: it is ${linked}.`, 'error');
                        const ok = await askConfirm({ title: 'Delete BOM?', message: `Delete "${r.name}"?`, confirmLabel: 'Delete', danger: true });
                        if (ok) deleteRecord('boms', r.id, 'Production', 'BOM');
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ),
              },
            ]}
            data={db.boms}
            searchKeys={['code', 'name', 'productName']}
            searchPlaceholder="Search BOM recipes..."
          />
        </div>
      )}

      {/* PLANNING TAB */}
      {tab === 'plans' && (
        <DataTable
          columns={[
            { key: 'number', label: 'Plan No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'productName', label: 'Finished Product', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.productName}</span> },
            { key: 'plannedQty', label: 'Target Qty', align: 'right', render: (r) => <span className="tabular-nums font-medium">{formatQty(r.plannedQty, 'Pcs')}</span> },
            { key: 'targetDate', label: 'Target Date', render: (r) => formatDate(r.targetDate) },
            {
              key: 'availability',
              label: 'Material Check',
              sortable: false,
              render: (r) => {
                const bom = db.boms.find((b) => b.id === r.bomId);
                const req = calculateBOMRequirements(bom, r.plannedQty, db.rawMaterials);
                return req.allAvailable ? (
                  <span className="text-xs font-semibold text-[#1E5E4B]">Stock Ready</span>
                ) : (
                  <span className="text-xs font-semibold text-red-700">Shortage</span>
                );
              },
            },
            { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) =>
                r.status === 'Planned' ? (
                  <Button variant="secondary" size="sm" onClick={() => openNewBatch(r)}>
                    <Play className="w-3 h-3" /> Start Batch
                  </Button>
                ) : (
                  <span className="text-[12.5px] text-slate-400">—</span>
                ),
            },
          ]}
          data={db.productionPlans}
          searchKeys={['number', 'productName', 'notes']}
          searchPlaceholder="Search production plans..."
        />
      )}

      {/* BATCHES TAB */}
      {tab === 'batches' && (
        <DataTable
          columns={[
            { key: 'batchNo', label: 'Batch No.', cellClassName: 'font-mono text-[12.5px] font-semibold text-[#0F1E36]' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'productName', label: 'Product', render: (r) => (<div><p className="font-semibold text-[#0F1E36]">{r.productName}</p><p className="text-[12.5px] text-slate-500">{r.machine}</p></div>) },
            { key: 'plannedQty', label: 'Planned', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.plannedQty)}</span> },
            { key: 'producedQty', label: 'Produced', align: 'right', render: (r) => <span className="tabular-nums font-medium">{formatQty(r.producedQty)}</span> },
            { key: 'approvedQty', label: 'QC Approved', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatQty(r.approvedQty)}</span> },
            { key: 'packedQty', label: 'Packed', align: 'right', render: (r) => <span className="tabular-nums text-slate-600">{formatQty(r.packedQty)}</span> },
            { key: 'status', label: 'Stage', render: (r) => <StatusText status={r.status} /> },
            {
              key: 'actions',
              label: 'Next Step',
              align: 'right',
              render: (r) => (
                <div className="flex items-center justify-end gap-1">
                  {r.status === 'In Progress' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setOutputBatch(r);
                        setOutputForm({ producedQty: r.producedQty || r.plannedQty, wastageQty: r.wastageQty || 0 });
                      }}
                    >
                      Log Output
                    </Button>
                  )}
                  {r.status === 'QC Pending' && (
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        setQcBatch(r);
                        setQcForm({ rejectedQty: r.rejectedQty || 0, qcInspector: 'Sunita Rathore', qcRemarks: 'Good rim finish and GSM' });
                      }}
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" /> Inspect QC
                    </Button>
                  )}
                  {r.status === 'QC Approved' && r.approvedQty > r.packedQty && (
                    <Button variant="secondary" size="sm" onClick={() => openPackingModal(r)}>
                      Pack
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
          data={db.productionBatches}
          searchKeys={['batchNo', 'productName', 'machine']}
          searchPlaceholder="Search batch no., product, machine..."
          filters={[
            {
              key: 'status',
              label: 'Stages',
              options: [
                { value: 'In Progress', label: 'In Progress' },
                { value: 'QC Pending', label: 'QC Pending' },
                { value: 'QC Approved', label: 'QC Approved' },
                { value: 'Packed', label: 'Packed' },
              ],
            },
          ]}
        />
      )}

      {/* CONSUMPTION TAB */}
      {tab === 'consumption' && (
        <DataTable
          columns={[
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'batchNo', label: 'Batch No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'productName', label: 'Finished Product' },
            { key: 'materialName', label: 'Raw Material Consumed', render: (r) => <span className="font-medium text-[#0F1E36]">{r.materialName}</span> },
            { key: 'qty', label: 'Qty Issued', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatQty(r.qty, r.unit)}</span> },
            { key: 'status', label: 'Batch Status', render: (r) => <StatusText status={r.status} /> },
          ]}
          data={consumptionRows}
          searchKeys={['batchNo', 'productName', 'materialName']}
          searchPlaceholder="Search consumed materials..."
        />
      )}

      {/* WASTAGE TAB */}
      {tab === 'wastage' && (
        <DataTable
          columns={[
            { key: 'batchNo', label: 'Batch No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'productName', label: 'Product' },
            { key: 'producedQty', label: 'Produced', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.producedQty)}</span> },
            { key: 'wastageQty', label: 'Trim Wastage', align: 'right', render: (r) => <span className="tabular-nums text-amber-700 font-medium">{formatQty(r.wastageQty)}</span> },
            { key: 'rejectedQty', label: 'QC Rejected', align: 'right', render: (r) => <span className="tabular-nums text-red-700 font-medium">{formatQty(r.rejectedQty)}</span> },
            { key: 'lossPct', label: 'Total Loss %', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{r.lossPct}%</span> },
          ]}
          data={wastageRows}
          searchKeys={['batchNo', 'productName']}
          searchPlaceholder="Search wastage records..."
        />
      )}

      {/* QC TAB */}
      {tab === 'qc' && (
        <DataTable
          columns={[
            { key: 'batchNo', label: 'Batch No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'productName', label: 'Product' },
            { key: 'producedQty', label: 'Inspected Qty', align: 'right', render: (r) => <span className="tabular-nums font-medium">{formatQty(r.producedQty, 'Pcs')}</span> },
            { key: 'rejectedQty', label: 'Rejected', align: 'right', render: (r) => <span className="tabular-nums text-red-700">{formatQty(r.rejectedQty, 'Pcs')}</span> },
            { key: 'approvedQty', label: 'Approved Good', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatQty(r.approvedQty, 'Pcs')}</span> },
            { key: 'qcInspector', label: 'Inspector', render: (r) => r.qcInspector || '—' },
            { key: 'qcStatus', label: 'QC Status', render: (r) => <StatusText status={r.qcStatus === 'Pending' ? 'QC Pending' : 'Approved'} /> },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) =>
                r.qcStatus === 'Pending' ? (
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      setQcBatch(r);
                      setQcForm({ rejectedQty: 0, qcInspector: 'Sunita Rathore', qcRemarks: 'Passed edge & GSM inspection' });
                    }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </Button>
                ) : (
                  <span className="text-[12.5px] text-slate-400">{formatDate(r.qcDate)}</span>
                ),
            },
          ]}
          data={qcPendingBatches}
          searchKeys={['batchNo', 'productName', 'qcInspector']}
          searchPlaceholder="Search QC inspections..."
        />
      )}

      {/* PACKING TAB */}
      {tab === 'packing' && (
        <DataTable
          columns={[
            { key: 'packNo', label: 'Pack No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
            { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
            { key: 'batchNo', label: 'Batch Ref', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'productName', label: 'Product', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.productName}</span> },
            { key: 'pcsPacked', label: 'Pcs Packed', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.pcsPacked, 'Pcs')}</span> },
            { key: 'pcsPerPacket', label: 'Conversion', align: 'right', render: (r) => <span className="tabular-nums">{r.pcsPerPacket}/pkt</span> },
            { key: 'packetsProduced', label: 'Packets', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatQty(r.packetsProduced, 'Pkt')}</span> },
            { key: 'cartonsUsed', label: 'Cartons Used', align: 'right', render: (r) => <span className="tabular-nums text-slate-600">{r.cartonsUsed || 0}</span> },
          ]}
          data={db.packingRecords}
          searchKeys={['packNo', 'batchNo', 'productName']}
          searchPlaceholder="Search packing records..."
        />
      )}

      {/* BOM Modal */}
      <Modal
        open={bomOpen}
        onClose={() => setBomOpen(false)}
        title="Create Bill of Materials (BOM)"
        subtitle="Define raw material requirement for producing a base quantity of plates/donas."
        footer={
          <>
            <Button variant="secondary" onClick={() => setBomOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="bom-form">Save BOM</Button>
          </>
        }
      >
        <form id="bom-form" onSubmit={handleSaveBom} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="BOM Name" required>
              <input className={inputClass} value={bomForm.name} onChange={(e) => setBomForm({ ...bomForm, name: e.target.value })} placeholder="4-Inch Silver Plate Standard" />
            </Field>
            <Field label="BOM Code">
              <input className={inputClass} value={bomForm.code} onChange={(e) => setBomForm({ ...bomForm, code: e.target.value })} placeholder="BOM-PP-04" />
            </Field>
            <Field label="Finished Product" required>
              <select className={selectClass} value={bomForm.productId} onChange={(e) => setBomForm({ ...bomForm, productId: e.target.value })}>
                {db.finishedProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Base Output Qty (Pcs)" required>
              <input type="number" min="1" className={inputClass} value={bomForm.outputQty} onChange={(e) => setBomForm({ ...bomForm, outputQty: e.target.value })} />
            </Field>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#0F1E36]">Materials per {bomForm.outputQty} pcs</p>
            {bomForm.materials.map((m, i) => (
              <div key={i} className="flex items-center gap-2">
                <select className={`${selectClass} flex-1`} value={m.materialId} onChange={(e) => setBomForm((prev) => ({ ...prev, materials: prev.materials.map((l, idx) => (idx === i ? { ...l, materialId: e.target.value } : l)) }))}>
                  {db.rawMaterials.filter((rm) => rm.stockType === 'raw').map((rm) => <option key={rm.id} value={rm.id}>{rm.name} ({rm.unit})</option>)}
                </select>
                <input type="number" step="0.01" min="0.01" className={`${inputClass} w-28 text-right`} value={m.qty} onChange={(e) => setBomForm((prev) => ({ ...prev, materials: prev.materials.map((l, idx) => (idx === i ? { ...l, qty: e.target.value } : l)) }))} />
                {bomForm.materials.length > 1 && (
                  <button type="button" onClick={() => setBomForm((prev) => ({ ...prev, materials: prev.materials.filter((_, idx) => idx !== i) }))} className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => setBomForm((prev) => ({ ...prev, materials: [...prev.materials, { materialId: db.rawMaterials[0]?.id || '', qty: 1 }] }))}>
              <Plus className="w-3.5 h-3.5" /> Add Material
            </Button>
          </div>
        </form>
      </Modal>

      {/* Plan Modal */}
      <Modal
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        title="Create Production Plan"
        subtitle="Automatically checks available raw material stock using the selected BOM."
        footer={
          <>
            <Button variant="secondary" onClick={() => setPlanOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="plan-form">Save Plan</Button>
          </>
        }
      >
        <form id="plan-form" onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Product / BOM" required className="sm:col-span-2">
              <select className={selectClass} value={planForm.bomId} onChange={(e) => setPlanForm({ ...planForm, bomId: e.target.value })}>
                {db.boms.map((b) => <option key={b.id} value={b.id}>{b.productName} ({b.code})</option>)}
              </select>
            </Field>
            <Field label="Planned Output (Pcs)" required>
              <input type="number" min="100" className={inputClass} value={planForm.plannedQty} onChange={(e) => setPlanForm({ ...planForm, plannedQty: Number(e.target.value) })} />
            </Field>
            <Field label="Target Completion Date" required>
              <input type="date" className={inputClass} value={planForm.targetDate} onChange={(e) => setPlanForm({ ...planForm, targetDate: e.target.value })} />
            </Field>
          </div>

          <div className="bg-[#F8FAFC] border border-[#E2E7EE] rounded-lg p-3.5">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-[#0F1E36]">Automatic Material Requirement</p>
              <span className={`text-xs font-semibold ${planReqs.allAvailable ? 'text-[#1E5E4B]' : 'text-red-700'}`}>
                {planReqs.allAvailable ? 'All Materials Available' : 'Shortage Detected'}
              </span>
            </div>
            <div className="space-y-1.5 text-xs">
              {planReqs.lines.map((l) => (
                <div key={l.materialId} className="flex justify-between items-center border-b border-slate-200/70 pb-1 last:border-0">
                  <span>{l.materialName}</span>
                  <span className={`tabular-nums font-medium ${l.shortage > 0 ? 'text-red-700' : 'text-[#0F1E36]'}`}>
                    Need {l.requiredQty} {l.unit} / Avail {l.availableQty} {l.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <Field label="Notes">
            <input className={inputClass} value={planForm.notes} onChange={(e) => setPlanForm({ ...planForm, notes: e.target.value })} placeholder="Customer order or priority notes" />
          </Field>
        </form>
      </Modal>

      {/* New Batch Modal */}
      <Modal
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        title="Start Production Batch"
        subtitle="Issues raw materials from inventory and posts to the Stock Ledger immediately."
        width="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setBatchOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="batch-form">Issue Materials &amp; Start</Button>
          </>
        }
      >
        <form id="batch-form" onSubmit={handleSaveBatch} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Product / BOM" required className="sm:col-span-2">
              <select className={selectClass} value={batchForm.bomId} onChange={(e) => handleBatchBomOrQtyChange(e.target.value, batchForm.plannedQty)}>
                {db.boms.map((b) => <option key={b.id} value={b.id}>{b.productName} ({b.code})</option>)}
              </select>
            </Field>
            <Field label="Planned Qty (Pcs)" required>
              <input type="number" min="1" className={inputClass} value={batchForm.plannedQty} onChange={(e) => handleBatchBomOrQtyChange(batchForm.bomId, Number(e.target.value))} />
            </Field>
            <Field label="Start Date" required>
              <input type="date" className={inputClass} value={batchForm.date} onChange={(e) => setBatchForm({ ...batchForm, date: e.target.value })} />
            </Field>
            <Field label="Machine Line" className="sm:col-span-2">
              <select className={selectClass} value={batchForm.machine} onChange={(e) => setBatchForm({ ...batchForm, machine: e.target.value })}>
                {['Line A — Hydraulic 1', 'Line A — Hydraulic 2', 'Line A — Auto Dona 2', 'Line B — Heavy Press', 'Line C — Semi-Auto 1'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E7EE] rounded-lg p-3.5 space-y-2">
            <p className="text-xs font-semibold text-[#0F1E36]">Raw Material Issue Quantities (Editable)</p>
            {batchForm.materials.map((m, idx) => {
              const rm = db.rawMaterials.find((r) => r.id === m.materialId);
              const insufficient = Number(m.qty) > Number(rm?.stock || 0);
              return (
                <div key={m.materialId} className="flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#0F1E36] truncate">{m.materialName}</p>
                    <p className={insufficient ? 'text-red-700 font-medium' : 'text-slate-500'}>
                      Available: {rm?.stock || 0} {m.unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className={`${inputClass} w-24 text-right`}
                      value={m.qty}
                      onChange={(e) =>
                        setBatchForm((prev) => ({
                          ...prev,
                          materials: prev.materials.map((l, i) => (i === idx ? { ...l, qty: Number(e.target.value) } : l)),
                        }))
                      }
                    />
                    <span className="text-slate-500 w-7">{m.unit}</span>
                  </div>
                </div>
              );
            })}
            <p className="text-[12.5px] text-slate-500 pt-1">Estimated batch material cost: <strong className="tabular-nums">{formatINR(batchReqs.totalEstimatedCost)}</strong></p>
          </div>
        </form>
      </Modal>

      {/* Log Output Modal */}
      <Modal
        open={Boolean(outputBatch)}
        onClose={() => setOutputBatch(null)}
        title={`Log Production Output — ${outputBatch?.batchNo || ''}`}
        subtitle={outputBatch?.productName}
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOutputBatch(null)}>Cancel</Button>
            <Button variant="accent" type="submit" form="output-form">Send to QC</Button>
          </>
        }
      >
        <form id="output-form" onSubmit={handleOutputSave} className="space-y-4">
          <Field label="Actual Produced Qty (Pcs)" required>
            <input type="number" min="1" className={inputClass} value={outputForm.producedQty} onChange={(e) => setOutputForm({ ...outputForm, producedQty: Number(e.target.value) })} />
          </Field>
          <Field label="Trim / Machine Wastage (Pcs)" required>
            <input type="number" min="0" className={inputClass} value={outputForm.wastageQty} onChange={(e) => setOutputForm({ ...outputForm, wastageQty: Number(e.target.value) })} />
          </Field>
        </form>
      </Modal>

      {/* QC Approval Modal */}
      <Modal
        open={Boolean(qcBatch)}
        onClose={() => setQcBatch(null)}
        title={`Quality Inspection — ${qcBatch?.batchNo || ''}`}
        subtitle={qcBatch ? `Produced: ${formatQty(qcBatch.producedQty, 'Pcs')} · ${qcBatch.productName}` : ''}
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setQcBatch(null)}>Cancel</Button>
            <Button variant="accent" type="submit" form="qc-form">Approve Good Qty</Button>
          </>
        }
      >
        <form id="qc-form" onSubmit={handleQcApprove} className="space-y-4">
          <Field label="Rejected Qty (Pcs)" required>
            <input type="number" min="0" max={qcBatch?.producedQty || 0} className={inputClass} value={qcForm.rejectedQty} onChange={(e) => setQcForm({ ...qcForm, rejectedQty: Number(e.target.value) })} />
          </Field>
          <div className="bg-[#F2F7F5] border border-[#D4E5DE] rounded-md p-3 text-xs flex justify-between">
            <span className="text-[#1E5E4B] font-medium">Good Qty to Loose Stock</span>
            <span className="font-bold tabular-nums text-[#0F1E36]">
              {formatQty(Math.max(0, Number(qcBatch?.producedQty || 0) - Number(qcForm.rejectedQty || 0)), 'Pcs')}
            </span>
          </div>
          <Field label="Inspector Name" required>
            <input className={inputClass} value={qcForm.qcInspector} onChange={(e) => setQcForm({ ...qcForm, qcInspector: e.target.value })} />
          </Field>
          <Field label="Inspection Remarks">
            <textarea rows={2} className={inputClass} value={qcForm.qcRemarks} onChange={(e) => setQcForm({ ...qcForm, qcRemarks: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Packing Modal */}
      <Modal
        open={packOpen}
        onClose={() => setPackOpen(false)}
        title="Pack Finished Goods"
        subtitle="Converts unpacked loose pieces into packets, deducts packaging stock, and updates finished goods."
        width="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPackOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="pack-form">Complete Packing</Button>
          </>
        }
      >
        <form id="pack-form" onSubmit={handleSavePacking} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Finished Product" required className="sm:col-span-2">
              <select
                className={selectClass}
                value={packForm.productId}
                onChange={(e) => {
                  const p = db.finishedProducts.find((fp) => fp.id === e.target.value);
                  setPackForm({
                    ...packForm,
                    productId: e.target.value,
                    pcsPerPacket: p?.pcsPerPacket || 100,
                    bagMaterialId: p?.defaultBagId || packForm.bagMaterialId,
                    batchId: '',
                  });
                }}
              >
                {db.finishedProducts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} (Loose: {p.looseStock} pcs)</option>
                ))}
              </select>
            </Field>
            <Field label="Pcs per Packet (Conversion)" required>
              <input type="number" min="1" className={inputClass} value={packForm.pcsPerPacket} onChange={(e) => setPackForm({ ...packForm, pcsPerPacket: Number(e.target.value) })} />
            </Field>
            <Field label="Packets to Pack" required>
              <input
                type="number"
                min="1"
                className={inputClass}
                value={packForm.packetsProduced}
                onChange={(e) => {
                  const pkts = Number(e.target.value);
                  setPackForm({ ...packForm, packetsProduced: pkts, cartonsUsed: Math.max(0, Math.ceil(pkts / 20)) });
                }}
              />
            </Field>
            <Field label="Poly Bag Material">
              <select className={selectClass} value={packForm.bagMaterialId} onChange={(e) => setPackForm({ ...packForm, bagMaterialId: e.target.value })}>
                <option value="">None</option>
                {db.rawMaterials.filter((m) => m.stockType === 'packaging').map((m) => (
                  <option key={m.id} value={m.id}>{m.name} (Avail: {m.stock})</option>
                ))}
              </select>
            </Field>
            <Field label="Master Cartons Used">
              <input type="number" min="0" className={inputClass} value={packForm.cartonsUsed} onChange={(e) => setPackForm({ ...packForm, cartonsUsed: Number(e.target.value) })} />
            </Field>
          </div>

          <div className="bg-[#F8FAFC] border border-[#E2E7EE] rounded-lg p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-600">Loose pcs required</span>
              <span className={`font-semibold tabular-nums ${packPcsNeeded > (packProduct?.looseStock || 0) ? 'text-red-700' : 'text-[#0F1E36]'}`}>
                {formatQty(packPcsNeeded, 'Pcs')} / Avail {formatQty(packProduct?.looseStock || 0, 'Pcs')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Packaging deducted</span>
              <span className="tabular-nums">{packForm.packetsProduced} poly bags, {packForm.packetsProduced} labels, {packForm.cartonsUsed} cartons</span>
            </div>
            <div className="flex justify-between text-[#1E5E4B] font-semibold">
              <span>Finished stock added</span>
              <span className="tabular-nums">+{packForm.packetsProduced} {packProduct?.packUnit || 'Pkt'}</span>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
