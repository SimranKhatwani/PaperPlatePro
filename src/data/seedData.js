// Realistic, internally consistent demo dataset for Shree Balaji Paper Products, Jaipur (FY 2026-27)
import { calculateDocumentTotals } from '../utils/calculations.js';

export const STORAGE_KEY = 'paperflow_erp_sbpp_v1';

export const ERP_MODULES = [
  { id: 'dashboard', label: 'Dashboard', description: 'KPIs, alerts & overview charts' },
  { id: 'masters', label: 'Masters', description: 'Categories, raw materials, products & parties' },
  { id: 'purchases', label: 'Purchases', description: 'Purchase entries, returns & supplier bills' },
  { id: 'inventory', label: 'Inventory', description: 'Stock buckets, adjustments & stock ledger' },
  { id: 'production', label: 'Production & Packing', description: 'BOM, planning, batches, QC & packing' },
  { id: 'sales', label: 'Sales & GST Billing', description: 'Orders, tax invoices, returns & credit notes' },
  { id: 'payments', label: 'Payments & Expenses', description: 'Receipts, payments, expenses & ledgers' },
  { id: 'reports', label: 'Reports & Administration', description: 'Reports, GST, P&L, settings, users & roles' },
];

export const PERMISSION_ACTIONS = [
  { id: 'view', label: 'View' },
  { id: 'create', label: 'Create' },
  { id: 'edit', label: 'Edit' },
  { id: 'delete', label: 'Delete' },
  { id: 'export', label: 'Export' },
];

export function buildFullPermissions() {
  const perms = {};
  ERP_MODULES.forEach((m) => {
    perms[m.id] = { view: true, create: true, edit: true, delete: true, export: true };
  });
  return perms;
}

function makePermissions(spec = {}) {
  const perms = {};
  ERP_MODULES.forEach((m) => {
    const allowed = spec[m.id] || [];
    perms[m.id] = {
      view: allowed.includes('view'),
      create: allowed.includes('create'),
      edit: allowed.includes('edit'),
      delete: allowed.includes('delete'),
      export: allowed.includes('export'),
    };
  });
  return perms;
}

export function buildDefaultRoles() {
  return [
    {
      id: 'ROL-01',
      name: 'Admin',
      description: 'Full unrestricted access across all modules, settings, users, and audit logs.',
      isSystem: true,
      permissions: buildFullPermissions(),
    },
    {
      id: 'ROL-02',
      name: 'Production Manager',
      description: 'Plans manufacturing batches, tracks consumption/wastage, manages QC, packing, and stock.',
      isSystem: false,
      permissions: makePermissions({
        dashboard: ['view'],
        masters: ['view'],
        inventory: ['view', 'create', 'edit', 'export'],
        production: ['view', 'create', 'edit', 'delete', 'export'],
        reports: ['view', 'export'],
      }),
    },
    {
      id: 'ROL-03',
      name: 'Accounts & Billing',
      description: 'Handles GST invoicing, sales orders, purchases, receipts, payments, expenses, and tax reports.',
      isSystem: false,
      permissions: makePermissions({
        dashboard: ['view', 'export'],
        masters: ['view', 'create', 'edit'],
        purchases: ['view', 'create', 'edit', 'export'],
        inventory: ['view'],
        sales: ['view', 'create', 'edit', 'export'],
        payments: ['view', 'create', 'edit', 'export'],
        reports: ['view', 'export'],
      }),
    },
    {
      id: 'ROL-04',
      name: 'Quality Inspector',
      description: 'Performs batch quality inspections, records rejections, and reviews stock and production logs.',
      isSystem: false,
      permissions: makePermissions({
        dashboard: ['view'],
        inventory: ['view'],
        production: ['view', 'edit'],
        reports: ['view'],
      }),
    },
    {
      id: 'ROL-05',
      name: 'Store Keeper',
      description: 'Manages inward purchases, raw/packaging stock, bucket transfers, and material issues.',
      isSystem: false,
      permissions: makePermissions({
        dashboard: ['view'],
        masters: ['view'],
        purchases: ['view', 'create'],
        inventory: ['view', 'create', 'edit', 'export'],
        production: ['view'],
      }),
    },
  ];
}

export function buildSeedData() {
  const business = {
    name: 'Shree Balaji Paper Products',
    tagline: 'Disposable Paper Plates, Dona & Eco Tableware Manufacturers',
    address: 'Plot No. G-42, Vishwakarma Industrial Area (VKI), Road No. 14',
    city: 'Jaipur',
    state: 'Rajasthan',
    pincode: '302013',
    gstin: '08AADCS4921K1Z5',
    pan: 'AADCS4921K',
    phone: '+91 98290 44120',
    email: 'accounts@shreebalajipaper.in',
    website: 'www.shreebalajipaper.in',
    financialYear: '2026-27',
    currency: 'INR',
    bankName: 'HDFC Bank Ltd.',
    accountNo: '50200074819204',
    ifsc: 'HDFC0000184',
    branch: 'MI Road, Jaipur',
  };

  const invoiceSettings = {
    invoicePrefix: 'SBPP/26-27/',
    orderPrefix: 'SO/26-27/',
    purchasePrefix: 'PUR/26-27/',
    batchPrefix: 'BCH-26-',
    receiptPrefix: 'RCP/26-27/',
    paymentPrefix: 'PAY/26-27/',
    defaultDueDays: 15,
    defaultGstRate: 12,
    taxInclusiveDefault: false,
    bankName: 'HDFC Bank Ltd.',
    accountNo: '50200074819204',
    ifsc: 'HDFC0000184',
    branch: 'MI Road, Jaipur',
    upiId: 'shreebalajipaper@hdfcbank',
    signatoryLabel: 'Authorized Signatory',
    terms:
      '1. Goods once sold will not be taken back or exchanged without written approval.\n2. All disputes are subject to Jaipur, Rajasthan jurisdiction only.\n3. Delayed payments attract interest @ 18% per annum after due date.\n4. Check bundle count and box integrity at the time of delivery.',
  };

  const categories = [
    { id: 'CAT-FP-01', name: 'Paper Plates', type: 'finished', hsn: '4823', description: 'Round silver, kraft, and printed disposable paper plates' },
    { id: 'CAT-FP-02', name: 'Dona & Bowls', type: 'finished', hsn: '4823', description: 'Deep laminated paper donas and buffet bowls' },
    { id: 'CAT-FP-03', name: 'Buffet Thalis', type: 'finished', hsn: '4823', description: 'Heavy GSM rigid dinner and compartment plates' },
    { id: 'CAT-RM-01', name: 'Paper Rolls & Sheets', type: 'raw', hsn: '4811', description: 'PE-coated silver, kraft, and duplex paper rolls and flat sheets' },
    { id: 'CAT-RM-02', name: 'Board & Ink', type: 'raw', hsn: '3215', description: 'Heavy duplex board reels and food-grade printing ink' },
    { id: 'CAT-PK-01', name: 'Packaging Material', type: 'packaging', hsn: '3923', description: 'LDPE poly bags, corrugated master cartons, tape, and stickers' },
  ];

  const units = [
    { id: 'UOM-01', name: 'Kilogram', symbol: 'Kg', description: 'Weight measure for paper rolls, sheets, board, and ink' },
    { id: 'UOM-02', name: 'Pieces', symbol: 'Pcs', description: 'Individual plates, donas, bowls, bags, cartons, and labels' },
    { id: 'UOM-03', name: 'Packet', symbol: 'Pkt', description: 'Packed unit (configurable pcs per packet, e.g., 100 pcs/pkt)' },
    { id: 'UOM-04', name: 'Bundle', symbol: 'Bdl', description: 'Outer bundle or carton containing multiple packets' },
    { id: 'UOM-05', name: 'Roll', symbol: 'Roll', description: 'Industrial reel or cello tape roll' },
    { id: 'UOM-06', name: 'Litre', symbol: 'Ltr', description: 'Liquid measure for adhesives and solvents' },
  ];

  const rawMaterials = [
    {
      id: 'RM-01',
      sku: 'RM-SIL-80',
      name: 'Silver PE Paper Roll (80 GSM)',
      categoryId: 'CAT-RM-01',
      stockType: 'raw',
      unit: 'Kg',
      hsn: '4811',
      gstRate: 12,
      avgRate: 62,
      stock: 1480,
      minStock: 600,
    },
    {
      id: 'RM-02',
      sku: 'RM-KRF-120',
      name: 'Kraft PE Laminated Roll (120 GSM)',
      categoryId: 'CAT-RM-01',
      stockType: 'raw',
      unit: 'Kg',
      hsn: '4811',
      gstRate: 12,
      avgRate: 74,
      stock: 920,
      minStock: 400,
    },
    {
      id: 'RM-03',
      sku: 'RM-DUP-180',
      name: 'Printed Duplex Board Sheet (180 GSM)',
      categoryId: 'CAT-RM-02',
      stockType: 'raw',
      unit: 'Kg',
      hsn: '4810',
      gstRate: 12,
      avgRate: 84,
      stock: 340,
      minStock: 350, // intentionally low stock alert
    },
    {
      id: 'RM-04',
      sku: 'RM-SLR-140',
      name: 'Sal Leaf Pattern Paper Roll (140 GSM)',
      categoryId: 'CAT-RM-01',
      stockType: 'raw',
      unit: 'Kg',
      hsn: '4811',
      gstRate: 12,
      avgRate: 92,
      stock: 560,
      minStock: 250,
    },
    {
      id: 'RM-05',
      sku: 'RM-INK-01',
      name: 'Food-Grade Flexo Printing Ink',
      categoryId: 'CAT-RM-02',
      stockType: 'raw',
      unit: 'Kg',
      hsn: '3215',
      gstRate: 18,
      avgRate: 340,
      stock: 28,
      minStock: 25,
    },
    {
      id: 'RM-06',
      sku: 'PK-BAG-100',
      name: 'LDPE Transparent Poly Bag (100-Pc Size)',
      categoryId: 'CAT-PK-01',
      stockType: 'packaging',
      unit: 'Pcs',
      hsn: '3923',
      gstRate: 18,
      avgRate: 1.65,
      stock: 6400,
      minStock: 2500,
    },
    {
      id: 'RM-07',
      sku: 'PK-BAG-50',
      name: 'LDPE Heavy Poly Bag (50-Pc Size)',
      categoryId: 'CAT-PK-01',
      stockType: 'packaging',
      unit: 'Pcs',
      hsn: '3923',
      gstRate: 18,
      avgRate: 2.1,
      stock: 1150,
      minStock: 1500, // intentionally low stock alert
    },
    {
      id: 'RM-08',
      sku: 'PK-CTN-01',
      name: '5-Ply Corrugated Master Carton',
      categoryId: 'CAT-PK-01',
      stockType: 'packaging',
      unit: 'Pcs',
      hsn: '4819',
      gstRate: 18,
      avgRate: 46,
      stock: 380,
      minStock: 150,
    },
    {
      id: 'RM-09',
      sku: 'PK-LBL-01',
      name: 'Printed Product Barcode Label',
      categoryId: 'CAT-PK-01',
      stockType: 'packaging',
      unit: 'Pcs',
      hsn: '4821',
      gstRate: 12,
      avgRate: 0.45,
      stock: 8200,
      minStock: 3000,
    },
  ];

  const finishedProducts = [
    {
      id: 'FP-01',
      sku: 'PP-SLV-04',
      name: '4-Inch Silver Paper Plate',
      categoryId: 'CAT-FP-01',
      size: '4 Inch',
      gsm: 80,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 100,
      sellingPrice: 36, // per packet
      looseStock: 3500, // unpacked good qty (pcs)
      packedStock: 420, // packets
      minStock: 150,
      defaultBagId: 'RM-06',
    },
    {
      id: 'FP-02',
      sku: 'PP-SLV-06',
      name: '6-Inch Silver Paper Plate',
      categoryId: 'CAT-FP-01',
      size: '6 Inch',
      gsm: 80,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 100,
      sellingPrice: 54,
      looseStock: 4200,
      packedStock: 380,
      minStock: 150,
      defaultBagId: 'RM-06',
    },
    {
      id: 'FP-03',
      sku: 'PP-KRF-08',
      name: '8-Inch Kraft Paper Plate',
      categoryId: 'CAT-FP-01',
      size: '8 Inch',
      gsm: 120,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 50,
      sellingPrice: 68,
      looseStock: 2100,
      packedStock: 110,
      minStock: 120, // intentionally low stock alert
      defaultBagId: 'RM-07',
    },
    {
      id: 'FP-04',
      sku: 'PP-SLR-10',
      name: '10-Inch Sal Leaf Dinner Plate',
      categoryId: 'CAT-FP-03',
      size: '10 Inch',
      gsm: 140,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 25,
      sellingPrice: 62,
      looseStock: 1250,
      packedStock: 290,
      minStock: 100,
      defaultBagId: 'RM-07',
    },
    {
      id: 'FP-05',
      sku: 'PP-BFT-12',
      name: '12-Inch Duplex Buffet Thali',
      categoryId: 'CAT-FP-03',
      size: '12 Inch',
      gsm: 180,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 25,
      sellingPrice: 95,
      looseStock: 900,
      packedStock: 185,
      minStock: 80,
      defaultBagId: 'RM-07',
    },
    {
      id: 'FP-06',
      sku: 'DN-SLV-06',
      name: '6-Inch Silver Paper Dona',
      categoryId: 'CAT-FP-02',
      size: '6 Inch',
      gsm: 80,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 100,
      sellingPrice: 44,
      looseStock: 5000,
      packedStock: 510,
      minStock: 180,
      defaultBagId: 'RM-06',
    },
    {
      id: 'FP-07',
      sku: 'BW-KRF-05',
      name: '5-Inch Kraft Deep Serving Bowl',
      categoryId: 'CAT-FP-02',
      size: '5 Inch',
      gsm: 120,
      hsn: '4823',
      gstRate: 12,
      baseUnit: 'Pcs',
      packUnit: 'Pkt',
      pcsPerPacket: 100,
      sellingPrice: 78,
      looseStock: 1800,
      packedStock: 95,
      minStock: 100, // low stock alert
      defaultBagId: 'RM-06',
    },
  ];

  const customers = [
    {
      id: 'CUST-01',
      name: 'Agarwal Disposables & Catering',
      contactPerson: 'Ramesh Agarwal',
      phone: '98290 11223',
      email: 'ramesh@agarwaldisposables.in',
      gstin: '08ABCPA1234F1Z2',
      state: 'Rajasthan',
      billingAddress: 'Shop 18, Johari Bazar Main Road, Jaipur, Rajasthan - 302003',
      shippingAddress: 'Godown 4, Transport Nagar, Jaipur, Rajasthan - 302003',
      creditLimit: 250000,
      openingBalance: 0,
    },
    {
      id: 'CUST-02',
      name: 'Mahaveer Packaging Mart',
      contactPerson: 'Suresh Jain',
      phone: '94140 55881',
      email: 'orders@mahaveerpack.com',
      gstin: '08AADCM8923E1Z8',
      state: 'Rajasthan',
      billingAddress: 'Plot 21, Basni Phase II, Jodhpur, Rajasthan - 342005',
      shippingAddress: 'Plot 21, Basni Phase II, Jodhpur, Rajasthan - 342005',
      creditLimit: 180000,
      openingBalance: 0,
    },
    {
      id: 'CUST-03',
      name: 'Delhi Party Supplies Pvt Ltd',
      contactPerson: 'Vikram Malhotra',
      phone: '98110 77643',
      email: 'procurement@delhipartysupplies.in',
      gstin: '07AAECD5512B1Z4',
      state: 'Delhi', // inter-state IGST!
      billingAddress: 'B-112, Sadar Bazar Wholesale Market, New Delhi - 110006',
      shippingAddress: 'Warehouse 9, Mundka Industrial Area, New Delhi - 110041',
      creditLimit: 400000,
      openingBalance: 0,
    },
    {
      id: 'CUST-04',
      name: 'Udaipur Eco Serve Agencies',
      contactPerson: 'Mahendra Singh',
      phone: '97845 33019',
      email: 'mahendra@udaipurecoserve.in',
      gstin: '08AAECU7821K1Z1',
      state: 'Rajasthan',
      billingAddress: '45, Madri Industrial Area, Udaipur, Rajasthan - 313003',
      shippingAddress: '45, Madri Industrial Area, Udaipur, Rajasthan - 313003',
      creditLimit: 150000,
      openingBalance: 0,
    },
    {
      id: 'CUST-05',
      name: 'Shreeji Traders Ahmedabad',
      contactPerson: 'Hitesh Patel',
      phone: '98250 90876',
      email: 'hitesh@shreejitraders.co.in',
      gstin: '24AADCS2298N1Z6',
      state: 'Gujarat', // inter-state IGST!
      billingAddress: '104, Narol Highway Complex, Ahmedabad, Gujarat - 382405',
      shippingAddress: '104, Narol Highway Complex, Ahmedabad, Gujarat - 382405',
      creditLimit: 300000,
      openingBalance: 0,
    },
  ];

  const suppliers = [
    {
      id: 'SUP-01',
      name: 'Khandelwal Paper Mills',
      contactPerson: 'Deepak Khandelwal',
      phone: '98280 22310',
      email: 'sales@khandelwalmills.in',
      gstin: '08AABCK4410D1Z3',
      state: 'Rajasthan',
      address: 'SP-88, RIICO Industrial Area, Kaladera, Jaipur - 303801',
      openingBalance: 0,
    },
    {
      id: 'SUP-02',
      name: 'Gujarat Lamination Reels LLP',
      contactPerson: 'Prakash Shah',
      phone: '98980 61204',
      email: 'dispatch@gujaratreels.in',
      gstin: '24AAECG9912J1Z7',
      state: 'Gujarat',
      address: 'Plot 304, GIDC Vapi, Valsad, Gujarat - 396195',
      openingBalance: 0,
    },
    {
      id: 'SUP-03',
      name: 'Jaipur Poly & Carton House',
      contactPerson: 'Anil Sharma',
      phone: '99280 48911',
      email: 'billing@jaipurpolycarton.in',
      gstin: '08AAECJ7721Q1Z9',
      state: 'Rajasthan',
      address: 'F-19, Kartarpura Industrial Area, Jaipur - 302006',
      openingBalance: 0,
    },
    {
      id: 'SUP-04',
      name: 'Metro Food-Grade Inks Co.',
      contactPerson: 'Sanjay Gupta',
      phone: '98102 33490',
      email: 'info@metroinks.in',
      gstin: '07AAECM6641L1Z5',
      state: 'Delhi',
      address: 'C-52, Okhla Industrial Phase I, New Delhi - 110020',
      openingBalance: 0,
    },
  ];

  // Bill of Materials (BOM) definitions per 1000 pcs output
  const boms = [
    {
      id: 'BOM-01',
      code: 'BOM-PP-06',
      name: '6-Inch Silver Plate Standard',
      productId: 'FP-02',
      productName: '6-Inch Silver Paper Plate',
      outputQty: 1000,
      outputUnit: 'Pcs',
      notes: 'Standard 80 GSM PE-coated silver die punching',
      materials: [
        { materialId: 'RM-01', materialName: 'Silver PE Paper Roll (80 GSM)', qty: 6.2, unit: 'Kg' },
      ],
    },
    {
      id: 'BOM-02',
      code: 'BOM-PP-08',
      name: '8-Inch Kraft Plate Heavy',
      productId: 'FP-03',
      productName: '8-Inch Kraft Paper Plate',
      outputQty: 1000,
      outputUnit: 'Pcs',
      notes: '120 GSM natural brown kraft lamination',
      materials: [
        { materialId: 'RM-02', materialName: 'Kraft PE Laminated Roll (120 GSM)', qty: 10.5, unit: 'Kg' },
        { materialId: 'RM-05', materialName: 'Food-Grade Flexo Printing Ink', qty: 0.15, unit: 'Kg' },
      ],
    },
    {
      id: 'BOM-03',
      code: 'BOM-SLR-10',
      name: '10-Inch Sal Leaf Dinner Plate',
      productId: 'FP-04',
      productName: '10-Inch Sal Leaf Dinner Plate',
      outputQty: 1000,
      outputUnit: 'Pcs',
      notes: '140 GSM sal leaf pattern hydraulic press',
      materials: [
        { materialId: 'RM-04', materialName: 'Sal Leaf Pattern Paper Roll (140 GSM)', qty: 14.0, unit: 'Kg' },
      ],
    },
    {
      id: 'BOM-04',
      code: 'BOM-BFT-12',
      name: '12-Inch Duplex Buffet Thali',
      productId: 'FP-05',
      productName: '12-Inch Duplex Buffet Thali',
      outputQty: 1000,
      outputUnit: 'Pcs',
      notes: 'Heavy 180 GSM rigid buffet sheet cutting',
      materials: [
        { materialId: 'RM-03', materialName: 'Printed Duplex Board Sheet (180 GSM)', qty: 21.0, unit: 'Kg' },
        { materialId: 'RM-05', materialName: 'Food-Grade Flexo Printing Ink', qty: 0.25, unit: 'Kg' },
      ],
    },
    {
      id: 'BOM-05',
      code: 'BOM-DN-06',
      name: '6-Inch Silver Paper Dona',
      productId: 'FP-06',
      productName: '6-Inch Silver Paper Dona',
      outputQty: 1000,
      outputUnit: 'Pcs',
      notes: 'Double-die automatic dona forming machine',
      materials: [
        { materialId: 'RM-01', materialName: 'Silver PE Paper Roll (80 GSM)', qty: 5.4, unit: 'Kg' },
      ],
    },
    {
      id: 'BOM-06',
      code: 'BOM-BW-05',
      name: '5-Inch Kraft Serving Bowl',
      productId: 'FP-07',
      productName: '5-Inch Kraft Deep Serving Bowl',
      outputQty: 1000,
      outputUnit: 'Pcs',
      notes: 'Deep rim hydraulic forming for hot gravies',
      materials: [
        { materialId: 'RM-02', materialName: 'Kraft PE Laminated Roll (120 GSM)', qty: 8.8, unit: 'Kg' },
      ],
    },
  ];

  // Purchases (calculated strictly with GST engine)
  const makePurchase = (meta, rawItems, supState, paidAmount, status = 'Confirmed') => {
    const calc = calculateDocumentTotals(rawItems, supState, business.state, false);
    return {
      ...meta,
      supplierState: supState,
      ...calc,
      paidAmount,
      status,
      billRef: meta.billRef || meta.number,
    };
  };

  const purchases = [
    makePurchase(
      { id: 'PUR-01', number: 'PUR/26-27/0001', date: '2026-08-12', supplierId: 'SUP-01', supplierName: 'Khandelwal Paper Mills', notes: 'Monthly silver paper stock replenishment' },
      [{ itemId: 'RM-01', itemName: 'Silver PE Paper Roll (80 GSM)', hsn: '4811', qty: 1200, unit: 'Kg', rate: 62, discountPct: 2, gstRate: 12 }],
      'Rajasthan',
      81658
    ),
    makePurchase(
      { id: 'PUR-02', number: 'PUR/26-27/0002', date: '2026-09-05', supplierId: 'SUP-02', supplierName: 'Gujarat Lamination Reels LLP', notes: 'Kraft and Sal Leaf reels' },
      [
        { itemId: 'RM-02', itemName: 'Kraft PE Laminated Roll (120 GSM)', hsn: '4811', qty: 800, unit: 'Kg', rate: 74, discountPct: 0, gstRate: 12 },
        { itemId: 'RM-04', itemName: 'Sal Leaf Pattern Paper Roll (140 GSM)', hsn: '4811', qty: 400, unit: 'Kg', rate: 92, discountPct: 0, gstRate: 12 },
      ],
      'Gujarat',
      107520
    ),
    makePurchase(
      { id: 'PUR-03', number: 'PUR/26-27/0003', date: '2026-10-14', supplierId: 'SUP-03', supplierName: 'Jaipur Poly & Carton House', notes: 'Poly bags, cartons and labels for Diwali season' },
      [
        { itemId: 'RM-06', itemName: 'LDPE Transparent Poly Bag (100-Pc Size)', hsn: '3923', qty: 8000, unit: 'Pcs', rate: 1.65, discountPct: 0, gstRate: 18 },
        { itemId: 'RM-08', itemName: '5-Ply Corrugated Master Carton', hsn: '4819', qty: 300, unit: 'Pcs', rate: 46, discountPct: 0, gstRate: 18 },
        { itemId: 'RM-09', itemName: 'Printed Product Barcode Label', hsn: '4821', qty: 10000, unit: 'Pcs', rate: 0.45, discountPct: 0, gstRate: 12 },
      ],
      'Rajasthan',
      25000
    ),
    makePurchase(
      { id: 'PUR-04', number: 'PUR/26-27/0004', date: '2026-11-18', supplierId: 'SUP-01', supplierName: 'Khandelwal Paper Mills', notes: 'Buffet thali board and silver roll lot' },
      [
        { itemId: 'RM-03', itemName: 'Printed Duplex Board Sheet (180 GSM)', hsn: '4810', qty: 450, unit: 'Kg', rate: 84, discountPct: 2, gstRate: 12 },
        { itemId: 'RM-01', itemName: 'Silver PE Paper Roll (80 GSM)', hsn: '4811', qty: 900, unit: 'Kg', rate: 62, discountPct: 0, gstRate: 12 },
      ],
      'Rajasthan',
      45000
    ),
    makePurchase(
      { id: 'PUR-05', number: 'PUR/26-27/0005', date: '2026-12-09', supplierId: 'SUP-04', supplierName: 'Metro Food-Grade Inks Co.', notes: 'Flexo ink drums' },
      [{ itemId: 'RM-05', itemName: 'Food-Grade Flexo Printing Ink', hsn: '3215', qty: 30, unit: 'Kg', rate: 340, discountPct: 0, gstRate: 18 }],
      'Delhi',
      0
    ),
  ];

  const purchaseReturns = [
    {
      id: 'PR-01',
      number: 'PR/26-27/0001',
      date: '2026-11-24',
      purchaseId: 'PUR-04',
      purchaseNo: 'PUR/26-27/0004',
      supplierId: 'SUP-01',
      supplierName: 'Khandelwal Paper Mills',
      itemId: 'RM-03',
      itemName: 'Printed Duplex Board Sheet (180 GSM)',
      qty: 30,
      unit: 'Kg',
      rate: 84,
      gstRate: 12,
      taxable: 2520,
      tax: 302.4,
      total: 2822.4,
      condition: 'Damaged',
      reason: 'Edge moisture damage observed during unloading',
      status: 'Processed',
    },
  ];

  // Production Plans
  const productionPlans = [
    {
      id: 'PLAN-01',
      number: 'PLN-26-001',
      date: '2026-12-10',
      productId: 'FP-02',
      productName: '6-Inch Silver Paper Plate',
      bomId: 'BOM-01',
      plannedQty: 20000,
      targetDate: '2026-12-18',
      status: 'Completed',
      notes: 'Agarwal Disposables regular replenishment',
    },
    {
      id: 'PLAN-02',
      number: 'PLN-26-002',
      date: '2026-12-18',
      productId: 'FP-03',
      productName: '8-Inch Kraft Paper Plate',
      bomId: 'BOM-02',
      plannedQty: 10000,
      targetDate: '2026-12-26',
      status: 'In Progress',
      notes: 'Urgent wedding season order for Delhi & Jaipur',
    },
    {
      id: 'PLAN-03',
      number: 'PLN-26-003',
      date: '2026-12-22',
      productId: 'FP-04',
      productName: '10-Inch Sal Leaf Dinner Plate',
      bomId: 'BOM-03',
      plannedQty: 12000,
      targetDate: '2026-12-30',
      status: 'Planned',
      notes: 'Scheduled for Machine Line B',
    },
  ];

  // Production Batches covering full lifecycle
  const productionBatches = [
    {
      id: 'BCH-01',
      batchNo: 'BCH-26-0001',
      date: '2026-09-18',
      planId: null,
      productId: 'FP-06',
      productName: '6-Inch Silver Paper Dona',
      bomId: 'BOM-05',
      machine: 'Line A — Auto Dona 2',
      plannedQty: 30000,
      producedQty: 29400,
      wastageQty: 450,
      rejectedQty: 150,
      approvedQty: 29250,
      packedQty: 29250,
      consumedMaterials: [{ materialId: 'RM-01', materialName: 'Silver PE Paper Roll (80 GSM)', qty: 162, unit: 'Kg' }],
      qcStatus: 'Approved',
      qcInspector: 'Mahesh Verma',
      qcDate: '2026-09-19',
      qcRemarks: 'Rim curling tight, zero lamination peeling',
      status: 'Packed',
    },
    {
      id: 'BCH-02',
      batchNo: 'BCH-26-0002',
      date: '2026-10-22',
      planId: null,
      productId: 'FP-04',
      productName: '10-Inch Sal Leaf Dinner Plate',
      bomId: 'BOM-03',
      machine: 'Line B — Hydraulic 1',
      plannedQty: 15000,
      producedQty: 14650,
      wastageQty: 260,
      rejectedQty: 90,
      approvedQty: 14560,
      packedQty: 14560,
      consumedMaterials: [{ materialId: 'RM-04', materialName: 'Sal Leaf Pattern Paper Roll (140 GSM)', qty: 210, unit: 'Kg' }],
      qcStatus: 'Approved',
      qcInspector: 'Mahesh Verma',
      qcDate: '2026-10-23',
      qcRemarks: 'Good rigidity and glossy finish',
      status: 'Packed',
    },
    {
      id: 'BCH-03',
      batchNo: 'BCH-26-0003',
      date: '2026-11-28',
      planId: 'PLAN-01',
      productId: 'FP-02',
      productName: '6-Inch Silver Paper Plate',
      bomId: 'BOM-01',
      machine: 'Line A — Hydraulic 2',
      plannedQty: 20000,
      producedQty: 19680,
      wastageQty: 220,
      rejectedQty: 100,
      approvedQty: 19580,
      packedQty: 15380,
      consumedMaterials: [{ materialId: 'RM-01', materialName: 'Silver PE Paper Roll (80 GSM)', qty: 124, unit: 'Kg' }],
      qcStatus: 'Approved',
      qcInspector: 'Sunita Rathore',
      qcDate: '2026-11-29',
      qcRemarks: 'Passed weight and edge-finish check',
      status: 'QC Approved',
    },
    {
      id: 'BCH-04',
      batchNo: 'BCH-26-0004',
      date: '2026-12-16',
      planId: null,
      productId: 'FP-05',
      productName: '12-Inch Duplex Buffet Thali',
      bomId: 'BOM-04',
      machine: 'Line B — Heavy Press',
      plannedQty: 8000,
      producedQty: 7850,
      wastageQty: 110,
      rejectedQty: 0,
      approvedQty: 0,
      packedQty: 0,
      consumedMaterials: [
        { materialId: 'RM-03', materialName: 'Printed Duplex Board Sheet (180 GSM)', qty: 168, unit: 'Kg' },
        { materialId: 'RM-05', materialName: 'Food-Grade Flexo Printing Ink', qty: 2, unit: 'Kg' },
      ],
      qcStatus: 'Pending',
      qcInspector: '',
      qcDate: '',
      qcRemarks: '',
      status: 'QC Pending',
    },
    {
      id: 'BCH-05',
      batchNo: 'BCH-26-0005',
      date: '2026-12-20',
      planId: 'PLAN-02',
      productId: 'FP-03',
      productName: '8-Inch Kraft Paper Plate',
      bomId: 'BOM-02',
      machine: 'Line C — Semi-Auto 1',
      plannedQty: 10000,
      producedQty: 6200,
      wastageQty: 120,
      rejectedQty: 0,
      approvedQty: 0,
      packedQty: 0,
      consumedMaterials: [
        { materialId: 'RM-02', materialName: 'Kraft PE Laminated Roll (120 GSM)', qty: 105, unit: 'Kg' },
        { materialId: 'RM-05', materialName: 'Food-Grade Flexo Printing Ink', qty: 1.5, unit: 'Kg' },
      ],
      qcStatus: 'Pending',
      qcInspector: '',
      qcDate: '',
      qcRemarks: '',
      status: 'In Progress',
    },
  ];

  const packingRecords = [
    {
      id: 'PCK-01',
      packNo: 'PK/26-27/0001',
      date: '2026-09-20',
      batchId: 'BCH-01',
      batchNo: 'BCH-26-0001',
      productId: 'FP-06',
      productName: '6-Inch Silver Paper Dona',
      pcsPacked: 29200,
      pcsPerPacket: 100,
      packetsProduced: 292,
      bagMaterialId: 'RM-06',
      bagsUsed: 292,
      cartonMaterialId: 'RM-08',
      cartonsUsed: 15,
      labelsUsed: 292,
      notes: 'Packed 20 packets per master carton',
    },
    {
      id: 'PCK-02',
      packNo: 'PK/26-27/0002',
      date: '2026-10-24',
      batchId: 'BCH-02',
      batchNo: 'BCH-26-0002',
      productId: 'FP-04',
      productName: '10-Inch Sal Leaf Dinner Plate',
      pcsPacked: 14550,
      pcsPerPacket: 25,
      packetsProduced: 582,
      bagMaterialId: 'RM-07',
      bagsUsed: 582,
      cartonMaterialId: 'RM-08',
      cartonsUsed: 29,
      labelsUsed: 582,
      notes: 'Wedding pack 25 pcs/pkt',
    },
    {
      id: 'PCK-03',
      packNo: 'PK/26-27/0003',
      date: '2026-12-01',
      batchId: 'BCH-03',
      batchNo: 'BCH-26-0003',
      productId: 'FP-02',
      productName: '6-Inch Silver Paper Plate',
      pcsPacked: 15300,
      pcsPerPacket: 100,
      packetsProduced: 153,
      bagMaterialId: 'RM-06',
      bagsUsed: 153,
      cartonMaterialId: 'RM-08',
      cartonsUsed: 8,
      labelsUsed: 153,
      notes: 'Partial packing completed; remaining loose stock kept ready',
    },
  ];

  // Sales Orders
  const makeOrder = (meta, items, custState, status) => {
    const calc = calculateDocumentTotals(items, custState, business.state, false);
    return { ...meta, customerState: custState, ...calc, status };
  };

  const salesOrders = [
    makeOrder(
      { id: 'SO-01', number: 'SO/26-27/0001', date: '2026-12-12', customerId: 'CUST-01', customerName: 'Agarwal Disposables & Catering', deliveryDate: '2026-12-16', notes: 'Converted to invoice' },
      [
        { productId: 'FP-02', productName: '6-Inch Silver Paper Plate', spec: '6 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 180, unit: 'Pkt', rate: 54, discountPct: 2, gstRate: 12 },
        { productId: 'FP-06', productName: '6-Inch Silver Paper Dona', spec: '6 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 200, unit: 'Pkt', rate: 44, discountPct: 0, gstRate: 12 },
      ],
      'Rajasthan',
      'Invoiced'
    ),
    makeOrder(
      { id: 'SO-02', number: 'SO/26-27/0002', date: '2026-12-21', customerId: 'CUST-03', customerName: 'Delhi Party Supplies Pvt Ltd', deliveryDate: '2026-12-28', notes: 'Dispatch via Jaipur-Delhi transport' },
      [
        { productId: 'FP-04', productName: '10-Inch Sal Leaf Dinner Plate', spec: '10 Inch · 140 GSM · 25 pcs/pkt', hsn: '4823', qty: 150, unit: 'Pkt', rate: 62, discountPct: 3, gstRate: 12 },
        { productId: 'FP-05', productName: '12-Inch Duplex Buffet Thali', spec: '12 Inch · 180 GSM · 25 pcs/pkt', hsn: '4823', qty: 80, unit: 'Pkt', rate: 95, discountPct: 0, gstRate: 12 },
      ],
      'Delhi',
      'Confirmed'
    ),
  ];

  // GST Sales Invoices
  const makeInvoice = (meta, items, cust, paidAmount, status = 'Finalized', taxInclusive = false) => {
    const calc = calculateDocumentTotals(items, cust.state, business.state, taxInclusive);
    return {
      ...meta,
      customerId: cust.id,
      customerName: cust.name,
      customerGstin: cust.gstin,
      customerState: cust.state,
      customerPhone: cust.phone,
      billingAddress: cust.billingAddress,
      shippingAddress: cust.shippingAddress,
      taxInclusive,
      reverseCharge: false,
      ...calc,
      paidAmount,
      status,
    };
  };

  const salesInvoices = [
    makeInvoice(
      { id: 'INV-01', number: 'SBPP/26-27/0001', date: '2026-08-24', dueDate: '2026-09-08', orderRef: 'PO-JPR-102' },
      [
        { productId: 'FP-01', productName: '4-Inch Silver Paper Plate', spec: '4 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 1100, unit: 'Pkt', rate: 36, discountPct: 2, gstRate: 12 },
        { productId: 'FP-06', productName: '6-Inch Silver Paper Dona', spec: '6 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 1250, unit: 'Pkt', rate: 44, discountPct: 2, gstRate: 12 },
      ],
      customers[0],
      0,
      'Paid'
    ),
    makeInvoice(
      { id: 'INV-02', number: 'SBPP/26-27/0002', date: '2026-09-28', dueDate: '2026-10-13', orderRef: 'PO-DEL-441' },
      [
        { productId: 'FP-02', productName: '6-Inch Silver Paper Plate', spec: '6 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 1200, unit: 'Pkt', rate: 54, discountPct: 3, gstRate: 12 },
        { productId: 'FP-04', productName: '10-Inch Sal Leaf Dinner Plate', spec: '10 Inch · 140 GSM · 25 pcs/pkt', hsn: '4823', qty: 950, unit: 'Pkt', rate: 62, discountPct: 2, gstRate: 12 },
        { productId: 'FP-05', productName: '12-Inch Duplex Buffet Thali', spec: '12 Inch · 180 GSM · 25 pcs/pkt', hsn: '4823', qty: 480, unit: 'Pkt', rate: 95, discountPct: 0, gstRate: 12 },
      ],
      customers[2], // Delhi IGST
      0,
      'Paid'
    ),
    makeInvoice(
      { id: 'INV-03', number: 'SBPP/26-27/0003', date: '2026-10-26', dueDate: '2026-11-10', orderRef: 'PO-JDH-208' },
      [
        { productId: 'FP-03', productName: '8-Inch Kraft Paper Plate', spec: '8 Inch · 120 GSM · 50 pcs/pkt', hsn: '4823', qty: 750, unit: 'Pkt', rate: 68, discountPct: 2, gstRate: 12 },
        { productId: 'FP-07', productName: '5-Inch Kraft Deep Serving Bowl', spec: '5 Inch · 120 GSM · 100 pcs/pkt', hsn: '4823', qty: 650, unit: 'Pkt', rate: 78, discountPct: 0, gstRate: 12 },
      ],
      customers[1],
      65000,
      'Partially Paid'
    ),
    makeInvoice(
      { id: 'INV-04', number: 'SBPP/26-27/0004', date: '2026-11-19', dueDate: '2026-12-04', orderRef: 'PO-AMD-715' },
      [
        { productId: 'FP-04', productName: '10-Inch Sal Leaf Dinner Plate', spec: '10 Inch · 140 GSM · 25 pcs/pkt', hsn: '4823', qty: 900, unit: 'Pkt', rate: 62, discountPct: 2, gstRate: 12 },
        { productId: 'FP-05', productName: '12-Inch Duplex Buffet Thali', spec: '12 Inch · 180 GSM · 25 pcs/pkt', hsn: '4823', qty: 700, unit: 'Pkt', rate: 95, discountPct: 2, gstRate: 12 },
      ],
      customers[4], // Gujarat IGST
      95000,
      'Partially Paid'
    ),
    makeInvoice(
      { id: 'INV-05', number: 'SBPP/26-27/0005', date: '2026-12-14', dueDate: '2026-12-29', orderRef: 'SO/26-27/0001' },
      [
        { productId: 'FP-02', productName: '6-Inch Silver Paper Plate', spec: '6 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 620, unit: 'Pkt', rate: 54, discountPct: 2, gstRate: 12 },
        { productId: 'FP-06', productName: '6-Inch Silver Paper Dona', spec: '6 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 780, unit: 'Pkt', rate: 44, discountPct: 0, gstRate: 12 },
      ],
      customers[0],
      0,
      'Unpaid'
    ),
    makeInvoice(
      { id: 'INV-06', number: 'SBPP/26-27/0006', date: '2026-12-20', dueDate: '2027-01-04', orderRef: 'UDR-WALKIN' },
      [
        { productId: 'FP-01', productName: '4-Inch Silver Paper Plate', spec: '4 Inch · 80 GSM · 100 pcs/pkt', hsn: '4823', qty: 800, unit: 'Pkt', rate: 36, discountPct: 0, gstRate: 12 },
        { productId: 'FP-03', productName: '8-Inch Kraft Paper Plate', spec: '8 Inch · 120 GSM · 50 pcs/pkt', hsn: '4823', qty: 650, unit: 'Pkt', rate: 68, discountPct: 0, gstRate: 12 },
      ],
      customers[3],
      0,
      'Paid'
    ),
  ];

  // Exact paid amount sync for Paid invoices
  salesInvoices[0].paidAmount = salesInvoices[0].grandTotal;
  salesInvoices[1].paidAmount = salesInvoices[1].grandTotal;
  salesInvoices[5].paidAmount = salesInvoices[5].grandTotal;

  // Purchases paid amount sync
  purchases[0].paidAmount = purchases[0].grandTotal;
  purchases[1].paidAmount = purchases[1].grandTotal;

  const salesReturns = [
    {
      id: 'SR-01',
      number: 'SR/26-27/0001',
      date: '2026-11-04',
      invoiceId: 'INV-03',
      invoiceNo: 'SBPP/26-27/0003',
      customerId: 'CUST-02',
      customerName: 'Mahaveer Packaging Mart',
      productId: 'FP-07',
      productName: '5-Inch Kraft Deep Serving Bowl',
      qty: 10,
      unit: 'Pkt',
      rate: 78,
      gstRate: 12,
      taxable: 780,
      tax: 93.6,
      total: 873.6,
      condition: 'Good',
      reason: 'Transit carton excess dispatched, returned sealed',
      status: 'Processed',
    },
  ];

  const creditNotes = [
    {
      id: 'CN-01',
      number: 'CN/26-27/0001',
      date: '2026-11-04',
      invoiceId: 'INV-03',
      invoiceNo: 'SBPP/26-27/0003',
      customerId: 'CUST-02',
      customerName: 'Mahaveer Packaging Mart',
      salesReturnNo: 'SR/26-27/0001',
      amount: 873.6,
      reason: 'Sealed return credit for 10 pkts 5-Inch Kraft Bowls',
      status: 'Issued',
    },
  ];

  const customerReceipts = [
    {
      id: 'RCP-01',
      receiptNo: 'RCP/26-27/0001',
      date: '2026-09-02',
      customerId: 'CUST-01',
      customerName: 'Agarwal Disposables & Catering',
      invoiceId: 'INV-01',
      invoiceNo: 'SBPP/26-27/0001',
      amount: salesInvoices[0].grandTotal,
      mode: 'NEFT',
      reference: 'HDFC90288124',
      notes: 'Full settlement against invoice',
    },
    {
      id: 'RCP-02',
      receiptNo: 'RCP/26-27/0002',
      date: '2026-10-08',
      customerId: 'CUST-03',
      customerName: 'Delhi Party Supplies Pvt Ltd',
      invoiceId: 'INV-02',
      invoiceNo: 'SBPP/26-27/0002',
      amount: salesInvoices[1].grandTotal,
      mode: 'RTGS',
      reference: 'ICIC77219044',
      notes: 'Full IGST bill settlement',
    },
    {
      id: 'RCP-03',
      receiptNo: 'RCP/26-27/0003',
      date: '2026-11-09',
      customerId: 'CUST-02',
      customerName: 'Mahaveer Packaging Mart',
      invoiceId: 'INV-03',
      invoiceNo: 'SBPP/26-27/0003',
      amount: 65000,
      mode: 'UPI',
      reference: 'UPI-6110923418',
      notes: 'Part payment received',
    },
    {
      id: 'RCP-04',
      receiptNo: 'RCP/26-27/0004',
      date: '2026-12-03',
      customerId: 'CUST-05',
      customerName: 'Shreeji Traders Ahmedabad',
      invoiceId: 'INV-04',
      invoiceNo: 'SBPP/26-27/0004',
      amount: 95000,
      mode: 'NEFT',
      reference: 'SBIN44098213',
      notes: 'First tranche payment',
    },
    {
      id: 'RCP-05',
      receiptNo: 'RCP/26-27/0005',
      date: '2026-12-21',
      customerId: 'CUST-04',
      customerName: 'Udaipur Eco Serve Agencies',
      invoiceId: 'INV-06',
      invoiceNo: 'SBPP/26-27/0006',
      amount: salesInvoices[5].grandTotal,
      mode: 'UPI',
      reference: 'UPI-6122198201',
      notes: 'Instant payment on dispatch',
    },
  ];

  const supplierPayments = [
    {
      id: 'PAY-01',
      paymentNo: 'PAY/26-27/0001',
      date: '2026-08-22',
      supplierId: 'SUP-01',
      supplierName: 'Khandelwal Paper Mills',
      purchaseId: 'PUR-01',
      purchaseNo: 'PUR/26-27/0001',
      amount: purchases[0].grandTotal,
      mode: 'NEFT',
      reference: 'HDFCN2623481',
      notes: 'Full bill payment',
    },
    {
      id: 'PAY-02',
      paymentNo: 'PAY/26-27/0002',
      date: '2026-09-18',
      supplierId: 'SUP-02',
      supplierName: 'Gujarat Lamination Reels LLP',
      purchaseId: 'PUR-02',
      purchaseNo: 'PUR/26-27/0002',
      amount: purchases[1].grandTotal,
      mode: 'RTGS',
      reference: 'HDFCR2626190',
      notes: 'Settled Vapi reel consignment',
    },
    {
      id: 'PAY-03',
      paymentNo: 'PAY/26-27/0003',
      date: '2026-10-25',
      supplierId: 'SUP-03',
      supplierName: 'Jaipur Poly & Carton House',
      purchaseId: 'PUR-03',
      purchaseNo: 'PUR/26-27/0003',
      amount: 25000,
      mode: 'Cheque',
      reference: 'CHQ-004812',
      notes: 'Partial advance against carton lot',
    },
    {
      id: 'PAY-04',
      paymentNo: 'PAY/26-27/0004',
      date: '2026-12-01',
      supplierId: 'SUP-01',
      supplierName: 'Khandelwal Paper Mills',
      purchaseId: 'PUR-04',
      purchaseNo: 'PUR/26-27/0004',
      amount: 45000,
      mode: 'NEFT',
      reference: 'HDFCN2633519',
      notes: 'Part payment after damage return adjustment',
    },
  ];

  const expenseCategories = [
    { id: 'EXP-C-01', name: 'Electricity & Power', description: 'Factory JVVNL three-phase power bill and DG diesel' },
    { id: 'EXP-C-02', name: 'Factory Labour', description: 'Machine operators, helpers, and packing staff wages' },
    { id: 'EXP-C-03', name: 'Shed Rent', description: 'VKI industrial shed monthly lease rent' },
    { id: 'EXP-C-04', name: 'Transportation & Freight', description: 'Inbound reel cartage and outbound tempo freight' },
    { id: 'EXP-C-05', name: 'Machine Maintenance', description: 'Hydraulic oil, die sharpening, heater coils, spares' },
    { id: 'EXP-C-06', name: 'Office & Misc.', description: 'Stationery, tea, internet, and compliance fees' },
  ];

  const expenses = [
    { id: 'EXP-01', date: '2026-09-05', categoryId: 'EXP-C-01', categoryName: 'Electricity & Power', vendor: 'JVVNL Jaipur', amount: 24800, mode: 'NEFT', reference: 'JVVNL-SEP26', notes: 'Factory power bill August cycle' },
    { id: 'EXP-02', date: '2026-10-03', categoryId: 'EXP-C-03', categoryName: 'Shed Rent', vendor: 'Sharma Industrial Properties', amount: 35000, mode: 'NEFT', reference: 'RENT-OCT26', notes: 'Monthly rent G-42 VKI' },
    { id: 'EXP-03', date: '2026-10-07', categoryId: 'EXP-C-02', categoryName: 'Factory Labour', vendor: 'Production Team (6 staff)', amount: 52000, mode: 'Bank Transfer', reference: 'WAGES-OCT26', notes: 'Operators and packing wages' },
    { id: 'EXP-04', date: '2026-11-05', categoryId: 'EXP-C-01', categoryName: 'Electricity & Power', vendor: 'JVVNL Jaipur', amount: 28450, mode: 'NEFT', reference: 'JVVNL-NOV26', notes: 'Festive double-shift power consumption' },
    { id: 'EXP-05', date: '2026-11-12', categoryId: 'EXP-C-05', categoryName: 'Machine Maintenance', vendor: 'Vishwakarma Hydraulics', amount: 9600, mode: 'UPI', reference: 'VH-882', notes: '6-inch & 10-inch die sharpening and heater coil replacement' },
    { id: 'EXP-06', date: '2026-12-04', categoryId: 'EXP-C-04', categoryName: 'Transportation & Freight', vendor: 'Rajasthan Freight Carriers', amount: 14200, mode: 'Cash', reference: 'RFC-1204', notes: 'Outbound delivery freight & loading' },
    { id: 'EXP-07', date: '2026-12-06', categoryId: 'EXP-C-02', categoryName: 'Factory Labour', vendor: 'Production Team (6 staff)', amount: 54500, mode: 'Bank Transfer', reference: 'WAGES-DEC26', notes: 'November/December machine wages' },
  ];

  const stockAdjustments = [
    {
      id: 'ADJ-01',
      number: 'ADJ/26-27/0001',
      date: '2026-11-15',
      itemType: 'raw',
      itemId: 'RM-01',
      itemName: 'Silver PE Paper Roll (80 GSM)',
      unit: 'Kg',
      type: 'Decrease',
      qty: 12,
      reason: 'Core tube & outer damaged wrap trimmed during physical audit',
      adjustedBy: 'Rajesh Sharma',
    },
    {
      id: 'ADJ-02',
      number: 'ADJ/26-27/0002',
      date: '2026-12-05',
      itemType: 'finished',
      itemId: 'FP-01',
      itemName: '4-Inch Silver Paper Plate',
      unit: 'Pkt',
      type: 'Increase',
      qty: 20,
      reason: 'Found unrecorded sealed cartons during stock count',
      adjustedBy: 'Rajesh Sharma',
    },
  ];

  const stockLedger = [
    { id: 'SL-01', date: '2026-08-12', refType: 'Purchase', refNo: 'PUR/26-27/0001', bucket: 'raw', itemId: 'RM-01', itemName: 'Silver PE Paper Roll (80 GSM)', inQty: 1200, outQty: 0, unit: 'Kg', notes: 'Confirmed supplier purchase' },
    { id: 'SL-02', date: '2026-08-24', refType: 'Sales Invoice', refNo: 'SBPP/26-27/0001', bucket: 'finished', itemId: 'FP-01', itemName: '4-Inch Silver Paper Plate', inQty: 0, outQty: 300, unit: 'Pkt', notes: 'Dispatched to Agarwal Disposables' },
    { id: 'SL-03', date: '2026-09-05', refType: 'Purchase', refNo: 'PUR/26-27/0002', bucket: 'raw', itemId: 'RM-02', itemName: 'Kraft PE Laminated Roll (120 GSM)', inQty: 800, outQty: 0, unit: 'Kg', notes: 'Confirmed supplier purchase' },
    { id: 'SL-04', date: '2026-09-05', refType: 'Purchase', refNo: 'PUR/26-27/0002', bucket: 'raw', itemId: 'RM-04', itemName: 'Sal Leaf Pattern Paper Roll (140 GSM)', inQty: 400, outQty: 0, unit: 'Kg', notes: 'Confirmed supplier purchase' },
    { id: 'SL-05', date: '2026-09-18', refType: 'Production Issue', refNo: 'BCH-26-0001', bucket: 'raw', itemId: 'RM-01', itemName: 'Silver PE Paper Roll (80 GSM)', inQty: 0, outQty: 162, unit: 'Kg', notes: 'Consumed for 6-Inch Silver Dona batch' },
    { id: 'SL-06', date: '2026-09-20', refType: 'Packing', refNo: 'PK/26-27/0001', bucket: 'packaging', itemId: 'RM-06', itemName: 'LDPE Transparent Poly Bag (100-Pc Size)', inQty: 0, outQty: 292, unit: 'Pcs', notes: 'Consumed in packing BCH-26-0001' },
    { id: 'SL-07', date: '2026-09-20', refType: 'Packing', refNo: 'PK/26-27/0001', bucket: 'finished', itemId: 'FP-06', itemName: '6-Inch Silver Paper Dona', inQty: 292, outQty: 0, unit: 'Pkt', notes: 'Packed good production' },
    { id: 'SL-08', date: '2026-10-14', refType: 'Purchase', refNo: 'PUR/26-27/0003', bucket: 'packaging', itemId: 'RM-06', itemName: 'LDPE Transparent Poly Bag (100-Pc Size)', inQty: 8000, outQty: 0, unit: 'Pcs', notes: 'Packaging stock purchase' },
    { id: 'SL-09', date: '2026-10-22', refType: 'Production Issue', refNo: 'BCH-26-0002', bucket: 'raw', itemId: 'RM-04', itemName: 'Sal Leaf Pattern Paper Roll (140 GSM)', inQty: 0, outQty: 210, unit: 'Kg', notes: 'Consumed for 10-Inch Sal Leaf Plate' },
    { id: 'SL-10', date: '2026-10-24', refType: 'Packing', refNo: 'PK/26-27/0002', bucket: 'finished', itemId: 'FP-04', itemName: '10-Inch Sal Leaf Dinner Plate', inQty: 582, outQty: 0, unit: 'Pkt', notes: 'Packed good production' },
    { id: 'SL-11', date: '2026-11-04', refType: 'Sales Return', refNo: 'SR/26-27/0001', bucket: 'finished', itemId: 'FP-07', itemName: '5-Inch Kraft Deep Serving Bowl', inQty: 10, outQty: 0, unit: 'Pkt', notes: 'Good condition sealed return' },
    { id: 'SL-12', date: '2026-11-15', refType: 'Stock Adjustment', refNo: 'ADJ/26-27/0001', bucket: 'raw', itemId: 'RM-01', itemName: 'Silver PE Paper Roll (80 GSM)', inQty: 0, outQty: 12, unit: 'Kg', notes: 'Audit wrap loss' },
    { id: 'SL-13', date: '2026-11-18', refType: 'Purchase', refNo: 'PUR/26-27/0004', bucket: 'raw', itemId: 'RM-03', itemName: 'Printed Duplex Board Sheet (180 GSM)', inQty: 450, outQty: 0, unit: 'Kg', notes: 'Buffet board purchase' },
    { id: 'SL-14', date: '2026-11-24', refType: 'Purchase Return', refNo: 'PR/26-27/0001', bucket: 'raw', itemId: 'RM-03', itemName: 'Printed Duplex Board Sheet (180 GSM)', inQty: 0, outQty: 30, unit: 'Kg', notes: 'Damaged sheet return' },
    { id: 'SL-15', date: '2026-11-28', refType: 'Production Issue', refNo: 'BCH-26-0003', bucket: 'raw', itemId: 'RM-01', itemName: 'Silver PE Paper Roll (80 GSM)', inQty: 0, outQty: 124, unit: 'Kg', notes: 'Consumed for 6-Inch Silver Plate' },
    { id: 'SL-16', date: '2026-12-01', refType: 'Packing', refNo: 'PK/26-27/0003', bucket: 'finished', itemId: 'FP-02', itemName: '6-Inch Silver Paper Plate', inQty: 153, outQty: 0, unit: 'Pkt', notes: 'Packed good production' },
    { id: 'SL-17', date: '2026-12-05', refType: 'Stock Adjustment', refNo: 'ADJ/26-27/0002', bucket: 'finished', itemId: 'FP-01', itemName: '4-Inch Silver Paper Plate', inQty: 20, outQty: 0, unit: 'Pkt', notes: 'Physical count reconciliation' },
    { id: 'SL-18', date: '2026-12-14', refType: 'Sales Invoice', refNo: 'SBPP/26-27/0005', bucket: 'finished', itemId: 'FP-02', itemName: '6-Inch Silver Paper Plate', inQty: 0, outQty: 180, unit: 'Pkt', notes: 'Invoiced to Agarwal Disposables' },
    { id: 'SL-19', date: '2026-12-14', refType: 'Sales Invoice', refNo: 'SBPP/26-27/0005', bucket: 'finished', itemId: 'FP-06', itemName: '6-Inch Silver Paper Dona', inQty: 0, outQty: 200, unit: 'Pkt', notes: 'Invoiced to Agarwal Disposables' },
    { id: 'SL-20', date: '2026-12-16', refType: 'Production Issue', refNo: 'BCH-26-0004', bucket: 'raw', itemId: 'RM-03', itemName: 'Printed Duplex Board Sheet (180 GSM)', inQty: 0, outQty: 168, unit: 'Kg', notes: 'Consumed for 12-Inch Buffet Thali' },
    { id: 'SL-21', date: '2026-12-20', refType: 'Production Issue', refNo: 'BCH-26-0005', bucket: 'raw', itemId: 'RM-02', itemName: 'Kraft PE Laminated Roll (120 GSM)', inQty: 0, outQty: 105, unit: 'Kg', notes: 'Consumed for 8-Inch Kraft Plate' },
    { id: 'SL-22', date: '2026-12-20', refType: 'Sales Invoice', refNo: 'SBPP/26-27/0006', bucket: 'finished', itemId: 'FP-01', itemName: '4-Inch Silver Paper Plate', inQty: 0, outQty: 150, unit: 'Pkt', notes: 'Invoiced to Udaipur Eco Serve' },
    { id: 'SL-23', date: '2026-12-20', refType: 'Sales Invoice', refNo: 'SBPP/26-27/0006', bucket: 'finished', itemId: 'FP-03', itemName: '8-Inch Kraft Paper Plate', inQty: 0, outQty: 100, unit: 'Pkt', notes: 'Invoiced to Udaipur Eco Serve' },
  ];

  const users = [
    { id: 'USR-01', name: 'Rajesh Sharma', email: 'rajesh@shreebalajipaper.in', role: 'Admin', status: 'Active', lastActive: '2026-12-23' },
    { id: 'USR-02', name: 'Mahesh Verma', email: 'mahesh@shreebalajipaper.in', role: 'Production Manager', status: 'Active', lastActive: '2026-12-23' },
    { id: 'USR-03', name: 'Kavita Agarwal', email: 'kavita@shreebalajipaper.in', role: 'Accounts & Billing', status: 'Active', lastActive: '2026-12-22' },
    { id: 'USR-04', name: 'Sunita Rathore', email: 'sunita@shreebalajipaper.in', role: 'Quality Inspector', status: 'Active', lastActive: '2026-12-21' },
  ];

  const auditLogs = [
    { id: 'AUD-01', timestamp: '2026-12-21 15:42', user: 'Kavita Agarwal', module: 'Payments', action: 'Recorded Receipt', reference: 'RCP/26-27/0005', details: 'Received ₹13,664.00 via UPI from Udaipur Eco Serve Agencies' },
    { id: 'AUD-02', timestamp: '2026-12-20 11:18', user: 'Kavita Agarwal', module: 'Sales & Billing', action: 'Finalized Invoice', reference: 'SBPP/26-27/0006', details: 'Generated GST invoice and deducted finished stock' },
    { id: 'AUD-03', timestamp: '2026-12-20 09:30', user: 'Mahesh Verma', module: 'Production', action: 'Started Batch', reference: 'BCH-26-0005', details: 'Issued 105 Kg Kraft Roll and 1.5 Kg Ink' },
    { id: 'AUD-04', timestamp: '2026-12-16 17:10', user: 'Mahesh Verma', module: 'Production', action: 'Sent to QC', reference: 'BCH-26-0004', details: 'Completed 7,850 pcs of 12-Inch Buffet Thali' },
    { id: 'AUD-05', timestamp: '2026-12-14 14:25', user: 'Kavita Agarwal', module: 'Sales & Billing', action: 'Finalized Invoice', reference: 'SBPP/26-27/0005', details: 'Converted SO/26-27/0001 to Tax Invoice' },
    { id: 'AUD-06', timestamp: '2026-12-09 10:05', user: 'Rajesh Sharma', module: 'Purchases', action: 'Confirmed Purchase', reference: 'PUR/26-27/0005', details: 'Added 30 Kg Flexo Ink from Metro Food-Grade Inks Co.' },
  ];

  const roles = buildDefaultRoles();

  return {
    business,
    invoiceSettings,
    categories,
    units,
    rawMaterials,
    finishedProducts,
    customers,
    suppliers,
    boms,
    purchases,
    purchaseReturns,
    productionPlans,
    productionBatches,
    packingRecords,
    salesOrders,
    salesInvoices,
    salesReturns,
    creditNotes,
    customerReceipts,
    supplierPayments,
    expenseCategories,
    expenses,
    stockAdjustments,
    stockLedger,
    users,
    roles,
    auditLogs,
  };
}
