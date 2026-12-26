const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
try { require('dotenv').config(); } catch (_) {}

const directUrl = process.env.DIRECT_URL || process.env.DATABASE_URL || "postgresql://dbmasteruser:S%3C%23di6e+-cKbgt-x(c%3E1Wr%5D2V%7D1%3BTw&I@ls-bc166563600f801980eefb4b2cae40355e41c0e3.cpc06moi0bsu.ap-south-1.rds.amazonaws.com:5432/dbmaster?sslmode=require&sslaccept=accept_invalid_certs";
const prisma = new PrismaClient({
  datasources: { db: { url: directUrl } }
});

function esc(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function resolveCloneDir() {
  let cloneDir = process.env.BUSY_CLONE_DIR || '';
  if (!cloneDir) {
    for (const cfgPath of [path.join(__dirname, '..', 'config.json'), path.join(process.cwd(), 'config.json'), path.join(process.cwd(), 'sync_agent', 'config.json')]) {
      if (fs.existsSync(cfgPath)) {
        try {
          const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
          if (cfg && (cfg.BusyCloneDir || cfg.CloneDir)) {
            cloneDir = cfg.BusyCloneDir || cfg.CloneDir;
            break;
          }
        } catch (_) {}
      }
    }
  }
  if (!cloneDir) cloneDir = 'D:\\BusyWin Data\\SM\\Clone';
  return cloneDir;
}

function runClonePowerShell(scriptName, psBody, timeoutMs = 25000) {
  const ps32 = 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe';
  const psExe = fs.existsSync(ps32) ? ps32 : 'powershell.exe';
  const tmpScript = path.join(os.tmpdir(), scriptName);
  fs.writeFileSync(tmpScript, psBody, 'utf8');
  try {
    return execFileSync(psExe, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpScript], {
      timeout: timeoutMs,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024
    });
  } finally {
    try { fs.unlinkSync(tmpScript); } catch (_) {}
  }
}

function fetchSupplierInvoiceMapFromClone() {
  const map = new Map();
  try {
    const cloneDir = resolveCloneDir();
    if (!fs.existsSync(cloneDir)) return map;

    const psBody = `
$cloneDir = '${cloneDir.replace(/'/g, "''")}'
$db = Get-ChildItem -Path $cloneDir -Filter 'db1*.bds' | Select-Object -First 1
if (-not $db) { exit 0 }
$tmp = Join-Path $env:TEMP 'sm_supp_bill_snap.bds'
try {
  $in = [System.IO.File]::Open($db.FullName, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  $out = [System.IO.File]::Create($tmp)
  $in.CopyTo($out); $out.Close(); $in.Close()
} catch {
  Copy-Item $db.FullName $tmp -Force -ErrorAction Stop
}
$conn = New-Object -ComObject ADODB.Connection
$opened = $false
foreach ($prov in @('Microsoft.Jet.OLEDB.4.0', 'Microsoft.ACE.OLEDB.12.0', 'Microsoft.ACE.OLEDB.16.0')) {
  try { $conn.Open("Provider=$prov;Data Source=$tmp;Jet OLEDB:Database Password=ILoveMyINDIA;Mode=Read;"); $opened = $true; break } catch {}
}
if (-not $opened) { exit 0 }
$rs = $conn.Execute('SELECT t1.VchNo, v.PurchaseBillNo FROM Tran1 t1 INNER JOIN VchOtherInfo v ON t1.VchCode = v.VchCode WHERE t1.VchType = 2 AND t1.Cancelled = False')
$list = New-Object System.Collections.Generic.List[PSCustomObject]
while (-not $rs.EOF) {
  $vNo = $rs.Fields.Item('VchNo').Value
  $bNo = $rs.Fields.Item('PurchaseBillNo').Value
  if ($vNo -ne $null -and $bNo -ne $null -and "$bNo".Trim() -ne '') {
    $list.Add([PSCustomObject]@{ v = "$vNo".Trim(); b = "$bNo".Trim() })
  }
  $rs.MoveNext()
}
$conn.Close()
Remove-Item $tmp -Force -ErrorAction SilentlyContinue
$list | ConvertTo-Json -Compress
`;
    const stdout = runClonePowerShell('sm_fetch_supp_bills.ps1', psBody, 25000);
    const trimmed = (stdout || '').trim();
    if (trimmed) {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      for (const row of arr) {
        if (row && row.v && row.b) {
          map.set(String(row.v).trim(), String(row.b).trim());
        }
      }
    }
  } catch (e) {
    console.log(`  [Supplier Bill Lookup Note] Skipped (${e.message || 'non-fatal'})`);
  }
  return map;
}

function fetchSuppliersFromClone() {
  const suppliers = [];
  try {
    const cloneDir = resolveCloneDir();
    if (!fs.existsSync(cloneDir)) return suppliers;

    const psBody = `
$cloneDir = '${cloneDir.replace(/'/g, "''")}'
$db = Get-ChildItem -Path $cloneDir -Filter 'db1*.bds' | Select-Object -First 1
if (-not $db) { exit 0 }
$tmp = Join-Path $env:TEMP 'sm_suppliers_snap.bds'
try {
  $in = [System.IO.File]::Open($db.FullName, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  $out = [System.IO.File]::Create($tmp)
  $in.CopyTo($out); $out.Close(); $in.Close()
} catch {
  Copy-Item $db.FullName $tmp -Force -ErrorAction Stop
}
$conn = New-Object -ComObject ADODB.Connection
$opened = $false
foreach ($prov in @('Microsoft.Jet.OLEDB.4.0', 'Microsoft.ACE.OLEDB.12.0', 'Microsoft.ACE.OLEDB.16.0')) {
  try { $conn.Open("Provider=$prov;Data Source=$tmp;Jet OLEDB:Database Password=ILoveMyINDIA;Mode=Read;"); $opened = $true; break } catch {}
}
if (-not $opened) { exit 0 }

$rsGrp = $conn.Execute('SELECT Code, Name, ParentGrp FROM Master1 WHERE MasterType = 1')
$grpMap = @{}
$childrenMap = @{}
$rootCodes = New-Object System.Collections.Generic.List[int]
while (-not $rsGrp.EOF) {
  $gCode = [int]$rsGrp.Fields.Item('Code').Value
  $gName = if ($rsGrp.Fields.Item('Name').Value -ne $null) { "$($rsGrp.Fields.Item('Name').Value)".Trim() } else { '' }
  $gParent = if ($rsGrp.Fields.Item('ParentGrp').Value -ne $null) { [int]$rsGrp.Fields.Item('ParentGrp').Value } else { 0 }
  $grpMap[$gCode] = $gName
  if (-not $childrenMap.ContainsKey($gParent)) {
    $childrenMap[$gParent] = New-Object System.Collections.Generic.List[int]
  }
  $childrenMap[$gParent].Add($gCode)
  if ($gCode -eq 117 -or $gName -match 'Sundry Creditor') {
    $rootCodes.Add($gCode)
  }
  $rsGrp.MoveNext()
}

$creditorGroupIds = New-Object System.Collections.Generic.HashSet[int]
$queue = New-Object System.Collections.Generic.Queue[int]
foreach ($rc in $rootCodes) {
  if ($creditorGroupIds.Add($rc)) { $queue.Enqueue($rc) }
}
while ($queue.Count -gt 0) {
  $cur = $queue.Dequeue()
  if ($childrenMap.ContainsKey($cur)) {
    foreach ($ch in $childrenMap[$cur]) {
      if ($creditorGroupIds.Add($ch)) { $queue.Enqueue($ch) }
    }
  }
}

if ($creditorGroupIds.Count -eq 0) {
  $conn.Close()
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  exit 0
}

$inClause = ($creditorGroupIds | ForEach-Object { $_ }) -join ','
$sqlSupp = "SELECT m.Code, m.Name, m.Alias, m.PrintName, m.ParentGrp, a.Address1, a.Address2, a.Address3, a.Mobile, a.TelNo, a.WhatsAppNo, a.Email, a.GSTNo, a.PINCode, a.Station FROM Master1 m LEFT JOIN MasterAddressInfo a ON m.Code = a.MasterCode WHERE m.MasterType = 2 AND m.ParentGrp IN ($inClause)"
$rsS = $conn.Execute($sqlSupp)
$list = New-Object System.Collections.Generic.List[PSCustomObject]
while (-not $rsS.EOF) {
  $code = $rsS.Fields.Item('Code').Value
  $name = if ($rsS.Fields.Item('Name').Value -ne $null) { "$($rsS.Fields.Item('Name').Value)".Trim() } else { '' }
  if ($name -ne '') {
    $alias = if ($rsS.Fields.Item('Alias').Value -ne $null) { "$($rsS.Fields.Item('Alias').Value)".Trim() } else { '' }
    $print = if ($rsS.Fields.Item('PrintName').Value -ne $null) { "$($rsS.Fields.Item('PrintName').Value)".Trim() } else { $name }
    $pGrp = if ($rsS.Fields.Item('ParentGrp').Value -ne $null) { [int]$rsS.Fields.Item('ParentGrp').Value } else { 0 }
    $pGrpName = if ($grpMap.ContainsKey($pGrp)) { $grpMap[$pGrp] } else { 'Sundry Creditors' }
    $a1 = if ($rsS.Fields.Item('Address1').Value -ne $null) { "$($rsS.Fields.Item('Address1').Value)".Trim() } else { '' }
    $a2 = if ($rsS.Fields.Item('Address2').Value -ne $null) { "$($rsS.Fields.Item('Address2').Value)".Trim() } else { '' }
    $a3 = if ($rsS.Fields.Item('Address3').Value -ne $null) { "$($rsS.Fields.Item('Address3').Value)".Trim() } else { '' }
    $addr = (@($a1, $a2, $a3) | Where-Object { $_ -ne '' }) -join ', '
    $mobile = if ($rsS.Fields.Item('Mobile').Value -ne $null) { "$($rsS.Fields.Item('Mobile').Value)".Trim() } else { '' }
    $tel = if ($rsS.Fields.Item('TelNo').Value -ne $null) { "$($rsS.Fields.Item('TelNo').Value)".Trim() } else { '' }
    $wa = if ($rsS.Fields.Item('WhatsAppNo').Value -ne $null) { "$($rsS.Fields.Item('WhatsAppNo').Value)".Trim() } else { '' }
    $phone = if ($mobile -ne '') { $mobile } elseif ($tel -ne '') { $tel } elseif ($wa -ne '') { $wa } else { '' }
    $email = if ($rsS.Fields.Item('Email').Value -ne $null) { "$($rsS.Fields.Item('Email').Value)".Trim() } else { '' }
    $gst = if ($rsS.Fields.Item('GSTNo').Value -ne $null) { "$($rsS.Fields.Item('GSTNo').Value)".Trim() } else { '' }
    $pin = if ($rsS.Fields.Item('PINCode').Value -ne $null) { "$($rsS.Fields.Item('PINCode').Value)".Trim() } else { '' }
    $city = if ($rsS.Fields.Item('Station').Value -ne $null) { "$($rsS.Fields.Item('Station').Value)".Trim() } else { '' }
    $list.Add([PSCustomObject]@{
      supplierCode = "SUPP-$code"
      name = $name
      alias = $alias
      printName = $print
      parentGroup = $pGrpName
      phone = $phone
      email = $email
      address = $addr
      pincode = $pin
      gstin = $gst
      city = $city
    })
  }
  $rsS.MoveNext()
}
$conn.Close()
Remove-Item $tmp -Force -ErrorAction SilentlyContinue
$list | ConvertTo-Json -Compress
`;
    const stdout = runClonePowerShell('sm_fetch_suppliers.ps1', psBody, 30000);
    const trimmed = (stdout || '').trim();
    if (trimmed) {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      for (const row of arr) {
        if (row && row.name) suppliers.push(row);
      }
    }
  } catch (e) {
    console.log(`  [BUSY Suppliers Lookup Note] Skipped (${e.message || 'non-fatal'})`);
  }
  return suppliers;
}

async function runSync() {
  console.log("==================================================================");
  console.log("   SYNC BUSY DATABASE (COMP0010) ---> AWS LIGHTSAIL POSTGRESQL");
  console.log("   [Script v2.1 - Diff-Sync + Low-RAM]");
  console.log("==================================================================");
  const startTime = Date.now();

  const payloadPath = fs.existsSync('busy_sync_payload.json') ? 'busy_sync_payload.json' : 'sync_agent/busy_sync_payload.json';
  const raw = fs.readFileSync(payloadPath, 'utf8').replace(/^\uFEFF/, '');
  const data = JSON.parse(raw);
  console.log(`Loaded payload extracted at: ${data.extractedAt}`);
  console.log(`- Categories in payload: ${data.categories.length}`);
  console.log(`- Products in payload:   ${data.products.length}`);
  console.log(`- Customers in payload:  ${data.customers.length}`);

  // -----------------------------------------------------------------------------
  // STEP 1: Categories Sync (with Hierarchy)
  // -----------------------------------------------------------------------------
  console.log("\n[1/3] Syncing Categories & Hierarchy...");
  const catEntries = [];
  const catSet = new Set();

  if (Array.isArray(data.categories)) {
    for (const c of data.categories) {
      const name = (typeof c === 'string' ? c : (c.name || '')).trim();
      const parentName = (typeof c === 'object' && c && c.parentName) ? c.parentName.trim() : null;
      if (name && !catSet.has(name)) {
        catSet.add(name);
        catEntries.push({ name, parentName });
      }
    }
  }

  data.products.forEach(p => {
    if (p.categoryName && p.categoryName.trim() && !catSet.has(p.categoryName.trim())) {
      const pCat = p.categoryName.trim();
      catSet.add(pCat);
      catEntries.push({ name: pCat, parentName: null });
    }
  });

  const allCatNames = Array.from(catSet);
  if (allCatNames.length > 0) {
    const catChunks = [];
    for (let i = 0; i < allCatNames.length; i += 100) {
      catChunks.push(allCatNames.slice(i, i + 100));
    }

    for (const chunk of catChunks) {
      const vals = chunk.map(name => `(gen_random_uuid(), ${esc(name)}, true, NOW(), NOW())`).join(',');
      await prisma.$executeRawUnsafe(`
        INSERT INTO categories (id, name, "isActive", "createdAt", "updatedAt")
        VALUES ${vals}
        ON CONFLICT (name) DO NOTHING;
      `);
    }
  }

  const allDBCats = await prisma.category.findMany();
  const categoryMap = new Map();
  allDBCats.forEach(c => categoryMap.set(c.name, c.id));
  const defaultCatId = categoryMap.get("General") || allDBCats[0]?.id;

  // Link parent categories
  const parentLinks = [];
  for (const c of catEntries) {
    if (c.parentName && categoryMap.has(c.parentName) && categoryMap.has(c.name)) {
      const childId = categoryMap.get(c.name);
      const parentId = categoryMap.get(c.parentName);
      if (childId && parentId && childId !== parentId) {
        parentLinks.push({ childId, parentId });
      }
    }
  }

  if (parentLinks.length > 0) {
    const whenClauses = parentLinks.map(l => `WHEN id = ${esc(l.childId)} THEN ${esc(l.parentId)}`).join(' ');
    const childIds = parentLinks.map(l => esc(l.childId)).join(',');
    await prisma.$executeRawUnsafe(`
      UPDATE categories 
      SET "parentId" = CASE ${whenClauses} END, "updatedAt" = NOW()
      WHERE id IN (${childIds});
    `);
    console.log(`  -> Linked ${parentLinks.length} category hierarchy relations in batch.`);
  }

  console.log(`  -> Synced ${allDBCats.length} total categories in database.`);

  // -----------------------------------------------------------------------------
  // STEP 2: Products & Stock Sync
  // -----------------------------------------------------------------------------
  console.log("\n[2/3] Syncing Products, Stock, Prices & HSN codes...");
  const existingProducts = await prisma.product.findMany({
    select: { id: true, sku: true, name: true, stock: true }
  });

  const existingBySku = new Map();
  const existingByName = new Map();
  existingProducts.forEach(p => {
    existingBySku.set(p.sku, p);
    if (!existingByName.has(p.name)) {
      existingByName.set(p.name, p);
    }
  });

  // Prepare batch updates and batch inserts
  let updatedCount = 0;
  let insertedCount = 0;

  const toInsert = [];
  const toUpdate = [];

  for (const p of data.products) {
    const sku = p.sku.trim();
    const name = p.name.trim();
    const catId = categoryMap.get(p.categoryName) || defaultCatId;
    const price = typeof p.salePrice === 'number' ? p.salePrice : 0;
    const costPrice = typeof p.purPrice === 'number' && p.purPrice > 0 ? p.purPrice : null;
    const stock = typeof p.stock === 'number' ? p.stock : 0;
    const hsn = p.hsnCode && p.hsnCode.trim() ? p.hsnCode.trim() : null;
    const isActive = p.isActive !== false;

    // Check if product exists by SKU or Name
    const match = existingBySku.get(sku) || existingByName.get(name);

    if (match) {
      toUpdate.push({
        id: match.id,
        sku,
        name,
        categoryId: catId,
        price,
        costPrice,
        stock,
        hsnCode: hsn,
        isActive
      });
    } else {
      toInsert.push({
        sku,
        name,
        categoryId: catId,
        price,
        costPrice,
        stock,
        hsnCode: hsn,
        isActive
      });
    }
  }

  // Execute Product Updates in chunks
  console.log(`  -> Updating ${toUpdate.length} existing products...`);
  const updateChunkSize = 250;
  for (let i = 0; i < toUpdate.length; i += updateChunkSize) {
    const chunk = toUpdate.slice(i, i + updateChunkSize);
    
    // Construct single batch UPDATE using VALUES table
    const valuesList = chunk.map(p => 
      `('${p.id}'::text, ${esc(p.sku)}, ${esc(p.name)}, '${p.categoryId}'::text, ${p.price}::numeric, ${p.costPrice !== null ? p.costPrice : 'NULL'}::numeric, ${p.stock}::integer, ${esc(p.hsnCode)}, ${p.isActive}::boolean)`
    ).join(',');

    await prisma.$executeRawUnsafe(`
      UPDATE products AS p
      SET 
        sku = v.sku,
        name = v.name,
        "categoryId" = v.categoryId,
        price = CASE WHEN v.price > 0 THEN v.price ELSE p.price END,
        "costPrice" = COALESCE(v.costPrice, p."costPrice"),
        stock = v.stock,
        "hsnCode" = COALESCE(v.hsnCode, p."hsnCode"),
        "isBusySynced" = true,
        "isActive" = v.isActive,
        "updatedAt" = NOW()
      FROM (VALUES ${valuesList}) AS v(id, sku, name, categoryId, price, costPrice, stock, hsnCode, isActive)
      WHERE p.id = v.id
        AND (
          p.sku IS DISTINCT FROM v.sku
          OR p.name IS DISTINCT FROM v.name
          OR p."categoryId" IS DISTINCT FROM v.categoryId
          OR p.price IS DISTINCT FROM (CASE WHEN v.price > 0 THEN v.price ELSE p.price END)
          OR p."costPrice" IS DISTINCT FROM COALESCE(v.costPrice, p."costPrice")
          OR p.stock IS DISTINCT FROM v.stock
          OR p."hsnCode" IS DISTINCT FROM COALESCE(v.hsnCode, p."hsnCode")
          OR p."isBusySynced" IS DISTINCT FROM true
          OR p."isActive" IS DISTINCT FROM v.isActive
        );
    `);
    updatedCount += chunk.length;
  }

  // Execute Product Inserts in chunks
  if (toInsert.length > 0) {
    console.log(`  -> Inserting ${toInsert.length} new products...`);
    const insertChunkSize = 250;
    for (let i = 0; i < toInsert.length; i += insertChunkSize) {
      const chunk = toInsert.slice(i, i + insertChunkSize);
      const valuesList = chunk.map(p => 
        `(gen_random_uuid(), ${esc(p.sku)}, ${esc(p.name)}, '${p.categoryId}'::text, 'PIECE', ${p.price}, ${p.costPrice !== null ? p.costPrice : 'NULL'}, ${p.stock}, ${esc(p.hsnCode)}, NULL, false, true, ${p.isActive}, NOW(), NOW())`
      ).join(',');

      await prisma.$executeRawUnsafe(`
        INSERT INTO products (id, sku, name, "categoryId", unit, price, "costPrice", stock, "hsnCode", "taxRate", "hasVariants", "isBusySynced", "isActive", "createdAt", "updatedAt")
        VALUES ${valuesList}
        ON CONFLICT (sku) DO UPDATE SET
          name = EXCLUDED.name,
          "categoryId" = EXCLUDED."categoryId",
          price = CASE WHEN EXCLUDED.price > 0 THEN EXCLUDED.price ELSE products.price END,
          "costPrice" = COALESCE(EXCLUDED."costPrice", products."costPrice"),
          stock = EXCLUDED.stock,
          "hsnCode" = COALESCE(EXCLUDED."hsnCode", products."hsnCode"),
          "isBusySynced" = true,
          "isActive" = EXCLUDED."isActive",
          "updatedAt" = NOW()
        WHERE products.name IS DISTINCT FROM EXCLUDED.name
           OR products."categoryId" IS DISTINCT FROM EXCLUDED."categoryId"
           OR products.price IS DISTINCT FROM (CASE WHEN EXCLUDED.price > 0 THEN EXCLUDED.price ELSE products.price END)
           OR products."costPrice" IS DISTINCT FROM COALESCE(EXCLUDED."costPrice", products."costPrice")
           OR products.stock IS DISTINCT FROM EXCLUDED.stock
           OR products."hsnCode" IS DISTINCT FROM COALESCE(EXCLUDED."hsnCode", products."hsnCode")
           OR products."isBusySynced" IS DISTINCT FROM true
           OR products."isActive" IS DISTINCT FROM EXCLUDED."isActive";
      `);
      insertedCount += chunk.length;
    }
  }

  // Auto-heal order_items whose product is now synced from Busy
  try {
    const healedCount = await prisma.$executeRawUnsafe(`
      UPDATE order_items AS oi
      SET "isBusySynced" = true
      FROM products AS p
      WHERE oi."productId" = p.id AND p."isBusySynced" = true AND oi."isBusySynced" = false;
    `);
    if (healedCount > 0) {
      console.log(`  -> Auto-healed ${healedCount} order items to isBusySynced=true!`);
    }
  } catch (err) {
    console.warn('  -> Could not auto-heal order items:', err.message);
  }

  console.log(`  -> Products sync complete! Updated: ${updatedCount}, Inserted: ${insertedCount}.`);

  // Prune products not present in latest sync payload
  try {
    const payloadSkuSet = new Set(data.products.map(p => p.sku.trim()));
    const allDbProducts = await prisma.product.findMany({ select: { id: true, sku: true } });
    const staleProducts = allDbProducts.filter(p => !payloadSkuSet.has(p.sku.trim()));
    if (staleProducts.length > 0) {
      const staleProdIds = staleProducts.map(p => p.id);
      const usedOrderItems = await prisma.orderItem.findMany({
        where: { productId: { in: staleProdIds } },
        select: { productId: true }
      });
      const usedReqItems = await prisma.orderRequestItem.findMany({
        where: { productId: { in: staleProdIds } },
        select: { productId: true }
      });
      const referencedProdIds = new Set([
        ...usedOrderItems.map(i => i.productId),
        ...usedReqItems.map(i => i.productId)
      ]);

      const safeToDeleteProdIds = staleProdIds.filter(id => !referencedProdIds.has(id));
      const toDeactivateProdIds = staleProdIds.filter(id => referencedProdIds.has(id));

      if (safeToDeleteProdIds.length > 0) {
        await prisma.historicalPrice.deleteMany({
          where: { productId: { in: safeToDeleteProdIds } }
        });
        const deleted = await prisma.product.deleteMany({
          where: { id: { in: safeToDeleteProdIds } }
        });
        console.log(`  -> Pruned ${deleted.count} stale/unreferenced products not in latest sync.`);
      }

      if (toDeactivateProdIds.length > 0) {
        await prisma.product.updateMany({
          where: { id: { in: toDeactivateProdIds } },
          data: { isActive: false, stock: 0 }
        });
        console.log(`  -> Deactivated ${toDeactivateProdIds.length} historical products (kept for past order history).`);
      }
    }
  } catch (err) {
    console.warn('  -> Could not prune stale products:', err.message);
  }

  // -----------------------------------------------------------------------------
  // STEP 3: Customers Sync
  // -----------------------------------------------------------------------------
  console.log("\n[3/3] Syncing Customers & Addresses...");
  const existingCustomers = await prisma.customer.findMany({
    select: { id: true, customerCode: true, name: true }
  });

  const existingCustByCode = new Map();
  const existingCustByName = new Map();
  existingCustomers.forEach(c => {
    if (c.customerCode) existingCustByCode.set(c.customerCode, c);
    if (!existingCustByName.has(c.name)) existingCustByName.set(c.name, c);
  });

  const custToUpdate = [];
  const custToInsert = [];

  for (const c of data.customers) {
    const code = c.customerCode.trim();
    const name = c.name.trim();
    const company = c.company ? c.company.trim() : name;
    const alias = c.alias ? c.alias.trim() : null;
    const phone = c.phone ? c.phone.trim() : "0000000000";
    const address = c.address ? c.address.trim() : null;
    const pincode = c.pincode ? c.pincode.trim() : null;
    const gst = c.gstNumber ? c.gstNumber.trim() : null;
    const city = c.city ? c.city.trim() : "Mysore";

    const match = existingCustByCode.get(code) || existingCustByName.get(name);

    if (match) {
      custToUpdate.push({
        id: match.id,
        customerCode: code,
        name,
        company,
        alias,
        phone,
        address,
        pincode,
        gstNumber: gst,
        city
      });
    } else {
      custToInsert.push({
        customerCode: code,
        name,
        company,
        alias,
        phone,
        address,
        pincode,
        gstNumber: gst,
        city
      });
    }
  }

  // Update existing customers
  console.log(`  -> Updating ${custToUpdate.length} existing customers...`);
  let custUpdatedCount = 0;
  const custChunkSize = 200;
  for (let i = 0; i < custToUpdate.length; i += custChunkSize) {
    const chunk = custToUpdate.slice(i, i + custChunkSize);
    const valuesList = chunk.map(c => 
      `('${c.id}'::text, ${esc(c.customerCode)}, ${esc(c.name)}, ${esc(c.company)}, ${esc(c.alias)}, ${esc(c.phone)}, ${esc(c.address)}, ${esc(c.pincode)}, ${esc(c.gstNumber)}, ${esc(c.city)})`
    ).join(',');

    await prisma.$executeRawUnsafe(`
      UPDATE customers AS c
      SET 
        "customerCode" = v.customerCode,
        name = v.name,
        company = v.company,
        alias = v.alias,
        phone = CASE WHEN v.phone <> '0000000000' AND v.phone <> '' THEN v.phone ELSE c.phone END,
        address = COALESCE(v.address, c.address),
        pincode = COALESCE(v.pincode, c.pincode),
        "gstNumber" = COALESCE(v.gstNumber, c."gstNumber"),
        city = COALESCE(v.city, c.city),
        "isBusySynced" = true,
        "is_busy_synced" = true,
        "isActive" = true,
        "updatedAt" = NOW()
      FROM (VALUES ${valuesList}) AS v(id, customerCode, name, company, alias, phone, address, pincode, gstNumber, city)
      WHERE c.id = v.id
        AND (
          c."customerCode" IS DISTINCT FROM v.customerCode
          OR c.name IS DISTINCT FROM v.name
          OR c.company IS DISTINCT FROM v.company
          OR c.alias IS DISTINCT FROM v.alias
          OR c.phone IS DISTINCT FROM (CASE WHEN v.phone <> '0000000000' AND v.phone <> '' THEN v.phone ELSE c.phone END)
          OR c.address IS DISTINCT FROM COALESCE(v.address, c.address)
          OR c.pincode IS DISTINCT FROM COALESCE(v.pincode, c.pincode)
          OR c."gstNumber" IS DISTINCT FROM COALESCE(v.gstNumber, c."gstNumber")
          OR c.city IS DISTINCT FROM COALESCE(v.city, c.city)
          OR c."isBusySynced" IS DISTINCT FROM true
          OR c."is_busy_synced" IS DISTINCT FROM true
          OR c."isActive" IS DISTINCT FROM true
        );
    `);
    custUpdatedCount += chunk.length;
  }

  // Insert new customers
  let custInsertedCount = 0;
  if (custToInsert.length > 0) {
    console.log(`  -> Inserting ${custToInsert.length} new customers...`);
    for (let i = 0; i < custToInsert.length; i += custChunkSize) {
      const chunk = custToInsert.slice(i, i + custChunkSize);
      const valuesList = chunk.map(c => 
        `(gen_random_uuid(), ${esc(c.customerCode)}, ${esc(c.name)}, ${esc(c.company)}, ${esc(c.alias)}, ${esc(c.phone)}, ${esc(c.address)}, ${esc(c.pincode)}, ${esc(c.gstNumber)}, ${esc(c.city)}, 'Net 30 Days', 'BRONZE', false, true, NOW(), NOW())`
      ).join(',');

      await prisma.$executeRawUnsafe(`
        INSERT INTO customers (id, "customerCode", name, company, alias, phone, address, pincode, "gstNumber", city, "paymentTerms", "privilegeTier", "isPriorityClient", "isActive", "createdAt", "updatedAt")
        VALUES ${valuesList}
        ON CONFLICT ("customerCode") DO UPDATE SET
          name = EXCLUDED.name,
          company = EXCLUDED.company,
          phone = EXCLUDED.phone,
          address = COALESCE(EXCLUDED.address, customers.address),
          pincode = COALESCE(EXCLUDED.pincode, customers.pincode),
          "gstNumber" = COALESCE(EXCLUDED."gstNumber", customers."gstNumber"),
          city = COALESCE(EXCLUDED.city, customers.city),
          "isActive" = true,
          "updatedAt" = NOW()
        WHERE customers.name IS DISTINCT FROM EXCLUDED.name
           OR customers.company IS DISTINCT FROM EXCLUDED.company
           OR customers.phone IS DISTINCT FROM EXCLUDED.phone
           OR customers.address IS DISTINCT FROM COALESCE(EXCLUDED.address, customers.address)
           OR customers.pincode IS DISTINCT FROM COALESCE(EXCLUDED.pincode, customers.pincode)
           OR customers."gstNumber" IS DISTINCT FROM COALESCE(EXCLUDED."gstNumber", customers."gstNumber")
           OR customers.city IS DISTINCT FROM COALESCE(EXCLUDED.city, customers.city)
           OR customers."isActive" IS DISTINCT FROM true;
      `);
      custInsertedCount += chunk.length;
    }
  }

  console.log(`  -> Customers sync complete! Updated: ${custUpdatedCount}, Inserted: ${custInsertedCount}.`);

  // Prune customers not present in latest sync payload (removes suppliers, old seed data, etc.)
  try {
    const payloadCustCodeSet = new Set(data.customers.map(c => c.customerCode.trim()));
    const allDbCustomers = await prisma.customer.findMany({ select: { id: true, customerCode: true } });
    const staleCustomers = allDbCustomers.filter(c => !c.customerCode || !payloadCustCodeSet.has(c.customerCode.trim()));
    if (staleCustomers.length > 0) {
      const staleCustIds = staleCustomers.map(c => c.id);
      const usedOrders = await prisma.order.findMany({
        where: { customerId: { in: staleCustIds } },
        select: { customerId: true }
      });
      const referencedCustIds = new Set(usedOrders.map(o => o.customerId));

      const safeToDeleteCustIds = staleCustIds.filter(id => !referencedCustIds.has(id));
      const toDeactivateCustIds = staleCustIds.filter(id => referencedCustIds.has(id));

      if (safeToDeleteCustIds.length > 0) {
        await prisma.customerAddress.deleteMany({
          where: { customerId: { in: safeToDeleteCustIds } }
        });
        await prisma.historicalPrice.deleteMany({
          where: { customerId: { in: safeToDeleteCustIds } }
        });
        const deleted = await prisma.customer.deleteMany({
          where: { id: { in: safeToDeleteCustIds } }
        });
        console.log(`  -> Pruned ${deleted.count} stale/supplier/unreferenced customers not in latest sync.`);
      }

      if (toDeactivateCustIds.length > 0) {
        await prisma.customer.updateMany({
          where: { id: { in: toDeactivateCustIds } },
          data: { isActive: false }
        });
        console.log(`  -> Deactivated ${toDeactivateCustIds.length} historical customers (kept for past order history).`);
      }
    }
  } catch (err) {
    console.warn('  -> Could not prune stale customers:', err.message);
  }

  // -----------------------------------------------------------------------------
  // STEP 4: Historical Prices Sync (Last Billed Rates from BUSY Invoices)
  // -----------------------------------------------------------------------------
  if (data.historicalPrices && data.historicalPrices.length > 0) {
    console.log("\n[4/4] Syncing Latest Billed Prices (Last Price)...");
    
    const allDbCustomers = await prisma.customer.findMany({
      select: { id: true, customerCode: true }
    });
    const custMap = new Map();
    allDbCustomers.forEach(c => {
      if (c.customerCode) custMap.set(c.customerCode, c.id);
    });

    const allDbProducts = await prisma.product.findMany({
      select: { id: true, sku: true, name: true, taxRate: true }
    });
    const prodBySku = new Map();
    const prodByName = new Map();
    allDbProducts.forEach(p => {
      if (p.sku) prodBySku.set(p.sku.toLowerCase().trim(), p);
      if (p.name) prodByName.set(p.name.toLowerCase().trim(), p);
    });

    const payloadProdMap = new Map();
    data.products.forEach(p => payloadProdMap.set(p.busyCode, p));

    const pricesToUpsert = [];
    for (const hp of data.historicalPrices) {
      const custId = custMap.get(hp.custCode);
      const pp = payloadProdMap.get(hp.prodBusyCode);
      if (!custId || !pp) continue;

      const prod = prodBySku.get(pp.sku.toLowerCase().trim()) || prodByName.get(pp.name.toLowerCase().trim());
      if (!prod) continue;

      const rawRate = Number(hp.rate) || 0;
      const taxRate = prod.taxRate ? Number(prod.taxRate) : 18;
      let unitPrice, basePrice;
      if (hp.isTaxInclusive) {
        unitPrice = rawRate;
        basePrice = Number((rawRate / (1 + taxRate / 100)).toFixed(2));
      } else {
        basePrice = rawRate;
        unitPrice = Number((rawRate * (1 + taxRate / 100)).toFixed(2));
      }

      pricesToUpsert.push({
        customerId: custId,
        productId: prod.id,
        unitPrice,
        basePrice,
        taxRate,
        isTaxInclusive: Boolean(hp.isTaxInclusive),
        voucherNo: hp.voucherNo,
        voucherDate: hp.voucherDate,
        quantity: hp.quantity,
        unit: 'PIECE',
        source: 'BUSY'
      });
    }

    console.log(`  -> Matched ${pricesToUpsert.length} / ${data.historicalPrices.length} historical price pairs.`);

    const hpChunkSize = 100;
    let hpSyncedCount = 0;
    for (let i = 0; i < pricesToUpsert.length; i += hpChunkSize) {
      const chunk = pricesToUpsert.slice(i, i + hpChunkSize);
      const valuesList = chunk.map(h => 
        `(gen_random_uuid(), '${h.customerId}'::text, '${h.productId}'::text, ${h.unitPrice}, ${h.basePrice}, ${h.taxRate}, true, ${esc(h.voucherNo)}, '${h.voucherDate}'::timestamp, ${h.quantity}, 'PIECE', 'BUSY', NOW(), NOW())`
      ).join(',');

      await prisma.$executeRawUnsafe(`
        INSERT INTO historical_prices (
          id, "customerId", "productId", "unitPrice", "basePrice", "taxRate", "isTaxInclusive", 
          "voucherNo", "voucherDate", quantity, unit, source, "createdAt", "updatedAt"
        )
        VALUES ${valuesList}
        ON CONFLICT ("customerId", "productId") DO UPDATE SET
          "unitPrice" = EXCLUDED."unitPrice",
          "basePrice" = EXCLUDED."basePrice",
          "taxRate" = EXCLUDED."taxRate",
          "voucherNo" = EXCLUDED."voucherNo",
          "voucherDate" = EXCLUDED."voucherDate",
          quantity = EXCLUDED.quantity,
          source = 'BUSY',
          "updatedAt" = NOW()
        WHERE (historical_prices.source = 'BUSY' OR EXCLUDED."voucherDate" >= historical_prices."voucherDate")
          AND (
            historical_prices."unitPrice" IS DISTINCT FROM EXCLUDED."unitPrice"
            OR historical_prices."basePrice" IS DISTINCT FROM EXCLUDED."basePrice"
            OR historical_prices."taxRate" IS DISTINCT FROM EXCLUDED."taxRate"
            OR historical_prices."voucherNo" IS DISTINCT FROM EXCLUDED."voucherNo"
            OR historical_prices."voucherDate" IS DISTINCT FROM EXCLUDED."voucherDate"
            OR historical_prices.quantity IS DISTINCT FROM EXCLUDED.quantity
            OR historical_prices.source IS DISTINCT FROM 'BUSY'
          );
      `);
      hpSyncedCount += chunk.length;
    }

    if (pricesToUpsert.length > 0) {
      const validPairsJson = JSON.stringify(
        pricesToUpsert.map(h => ({ c: h.customerId, p: h.productId }))
      );
      const removedCount = await prisma.$executeRawUnsafe(
        `DELETE FROM historical_prices hp
         WHERE hp.source = 'BUSY'
           AND NOT EXISTS (
             SELECT 1
             FROM jsonb_to_recordset($1::jsonb) AS v(c text, p text)
             WHERE v.c = hp."customerId" AND v.p = hp."productId"
           )`,
        validPairsJson
      );
      if (removedCount > 0) {
        console.log(`  -> Cleaned up ${removedCount} stale BUSY historical price records.`);
      }
    }
    console.log(`  -> Synced ${hpSyncedCount} latest billed prices to database.`);
  }

  // -----------------------------------------------------------------------------
  // STEP 5: BUSY Vouchers Sync (Voucher Explorer)
  // -----------------------------------------------------------------------------
  if (data.vouchers && data.vouchers.length > 0) {
    console.log("\n[5/5] Syncing Full Sales Vouchers (Voucher Explorer)...");

    const vchChunkSize = 100;
    let vchSyncedCount = 0;

    for (let i = 0; i < data.vouchers.length; i += vchChunkSize) {
      const chunk = data.vouchers.slice(i, i + vchChunkSize);
      const valuesList = chunk.map(v => {
        let itemsArr = [];
        if (Array.isArray(v.items)) {
          itemsArr = v.items;
        } else if (v.items && typeof v.items === 'object' && Object.keys(v.items).length > 0) {
          itemsArr = [v.items];
        }
        // Filter out empty or invalid item objects (e.g. [{}] from empty PowerShell serialization)
        itemsArr = itemsArr.filter(it => it && typeof it === 'object' && Object.keys(it).length > 0 && it.name);
        const iCount = itemsArr.length;
        const tot = Number(v.totalAmount) || 0;
        const taxable = Number(v.taxableAmount) || 0;
        const taxAmt = Number(v.taxAmount) || 0;
        const cgst = Number(v.cgstAmount) || 0;
        const sgst = Number(v.sgstAmount) || 0;
        const igst = Number(v.igstAmount) || 0;
        const itemsJson = JSON.stringify(itemsArr);
        return `(gen_random_uuid(), ${esc(v.voucherNo)}, ${v.voucherType || 9}, ${esc(v.series || 'SMG')}, '${v.voucherDate}'::timestamp, ${esc(v.customerCode)}, ${esc(v.customerName)}, ${tot}, ${taxable}, ${taxAmt}, ${cgst}, ${sgst}, ${igst}, ${iCount}, ${esc(itemsJson)}::jsonb, NOW(), NOW())`;
      }).join(',');

      await prisma.$executeRawUnsafe(`
        INSERT INTO busy_vouchers (
          id, "voucherNo", "voucherType", series, "voucherDate", "customerCode", "customerName",
          "totalAmount", "taxableAmount", "taxAmount", "cgstAmount", "sgstAmount", "igstAmount", "itemCount", items, "createdAt", "updatedAt"
        )
        VALUES ${valuesList}
        ON CONFLICT ("voucherNo") DO UPDATE SET
          "voucherType" = EXCLUDED."voucherType",
          series = EXCLUDED.series,
          "voucherDate" = EXCLUDED."voucherDate",
          "customerCode" = EXCLUDED."customerCode",
          "customerName" = EXCLUDED."customerName",
          "totalAmount" = EXCLUDED."totalAmount",
          "taxableAmount" = EXCLUDED."taxableAmount",
          "taxAmount" = EXCLUDED."taxAmount",
          "cgstAmount" = EXCLUDED."cgstAmount",
          "sgstAmount" = EXCLUDED."sgstAmount",
          "igstAmount" = EXCLUDED."igstAmount",
          "itemCount" = EXCLUDED."itemCount",
          items = EXCLUDED.items,
          "updatedAt" = NOW()
        WHERE busy_vouchers."voucherType" IS DISTINCT FROM EXCLUDED."voucherType"
           OR busy_vouchers.series IS DISTINCT FROM EXCLUDED.series
           OR busy_vouchers."voucherDate" IS DISTINCT FROM EXCLUDED."voucherDate"
           OR busy_vouchers."customerCode" IS DISTINCT FROM EXCLUDED."customerCode"
           OR busy_vouchers."customerName" IS DISTINCT FROM EXCLUDED."customerName"
           OR busy_vouchers."totalAmount" IS DISTINCT FROM EXCLUDED."totalAmount"
           OR busy_vouchers."taxableAmount" IS DISTINCT FROM EXCLUDED."taxableAmount"
           OR busy_vouchers."taxAmount" IS DISTINCT FROM EXCLUDED."taxAmount"
           OR busy_vouchers."cgstAmount" IS DISTINCT FROM EXCLUDED."cgstAmount"
           OR busy_vouchers."sgstAmount" IS DISTINCT FROM EXCLUDED."sgstAmount"
           OR busy_vouchers."igstAmount" IS DISTINCT FROM EXCLUDED."igstAmount"
           OR busy_vouchers."itemCount" IS DISTINCT FROM EXCLUDED."itemCount"
           OR busy_vouchers.items IS DISTINCT FROM EXCLUDED.items;
      `);
      vchSyncedCount += chunk.length;
    }
    console.log(`  -> Synced ${vchSyncedCount} full vouchers with items into database.`);
  }

  // -----------------------------------------------------------------------------
  // STEP 6: BUSY Purchases Sync
  // -----------------------------------------------------------------------------
  if (data.purchases && data.purchases.length > 0) {
    console.log(`\n[6/6] Syncing ${data.purchases.length} Purchase Invoices (busy_purchases)...`);

    const suppBillMap = fetchSupplierInvoiceMapFromClone();
    if (suppBillMap.size > 0) {
      console.log(`  -> Loaded ${suppBillMap.size} supplier bill numbers from BUSY Clone (VchOtherInfo.PurchaseBillNo).`);
    }

    const purchChunkSize = 100;
    let purchSyncedCount = 0;

    for (let i = 0; i < data.purchases.length; i += purchChunkSize) {
      const chunk = data.purchases.slice(i, i + purchChunkSize);
      const valuesList = chunk.map(p => {
        let itemsArr = [];
        if (Array.isArray(p.items)) {
          itemsArr = p.items;
        } else if (p.items && typeof p.items === 'object' && Object.keys(p.items).length > 0) {
          itemsArr = [p.items];
        }
        itemsArr = itemsArr.filter(it => it && typeof it === 'object' && Object.keys(it).length > 0 && it.name);
        const iCount = itemsArr.length;
        const tot = Number(p.totalAmount) || 0;
        const taxable = Number(p.taxableAmount) || 0;
        const taxAmt = Number(p.taxAmount) || 0;
        const cgst = Number(p.cgstAmount) || 0;
        const sgst = Number(p.sgstAmount) || 0;
        const igst = Number(p.igstAmount) || 0;
        const itemsJson = JSON.stringify(itemsArr);
        const suppInvNo = (p.supplierInvoiceNo || suppBillMap.get(String(p.voucherNo || '').trim()) || null);
        return `(gen_random_uuid(), ${esc(p.voucherNo)}, ${esc(suppInvNo)}, ${p.voucherType || 2}, ${esc(p.series || 'Main')}, '${p.voucherDate}'::timestamp, ${esc(p.supplierCode)}, ${esc(p.supplierName)}, ${tot}, ${taxable}, ${taxAmt}, ${cgst}, ${sgst}, ${igst}, ${iCount}, ${esc(itemsJson)}::jsonb, NOW(), NOW())`;
      }).join(',');

      await prisma.$executeRawUnsafe(`
        INSERT INTO busy_purchases (
          id, "voucherNo", "supplierInvoiceNo", "voucherType", series, "voucherDate", "supplierCode", "supplierName",
          "totalAmount", "taxableAmount", "taxAmount", "cgstAmount", "sgstAmount", "igstAmount", "itemCount", items, "createdAt", "updatedAt"
        )
        VALUES ${valuesList}
        ON CONFLICT ("voucherNo") DO UPDATE SET
          "supplierInvoiceNo" = COALESCE(EXCLUDED."supplierInvoiceNo", busy_purchases."supplierInvoiceNo"),
          "voucherType" = EXCLUDED."voucherType",
          series = EXCLUDED.series,
          "voucherDate" = EXCLUDED."voucherDate",
          "supplierCode" = EXCLUDED."supplierCode",
          "supplierName" = EXCLUDED."supplierName",
          "totalAmount" = EXCLUDED."totalAmount",
          "taxableAmount" = EXCLUDED."taxableAmount",
          "taxAmount" = EXCLUDED."taxAmount",
          "cgstAmount" = EXCLUDED."cgstAmount",
          "sgstAmount" = EXCLUDED."sgstAmount",
          "igstAmount" = EXCLUDED."igstAmount",
          "itemCount" = EXCLUDED."itemCount",
          items = EXCLUDED.items,
          "updatedAt" = NOW()
        WHERE busy_purchases."supplierInvoiceNo" IS DISTINCT FROM COALESCE(EXCLUDED."supplierInvoiceNo", busy_purchases."supplierInvoiceNo")
           OR busy_purchases."voucherType" IS DISTINCT FROM EXCLUDED."voucherType"
           OR busy_purchases.series IS DISTINCT FROM EXCLUDED.series
           OR busy_purchases."voucherDate" IS DISTINCT FROM EXCLUDED."voucherDate"
           OR busy_purchases."supplierCode" IS DISTINCT FROM EXCLUDED."supplierCode"
           OR busy_purchases."supplierName" IS DISTINCT FROM EXCLUDED."supplierName"
           OR busy_purchases."totalAmount" IS DISTINCT FROM EXCLUDED."totalAmount"
           OR busy_purchases."taxableAmount" IS DISTINCT FROM EXCLUDED."taxableAmount"
           OR busy_purchases."taxAmount" IS DISTINCT FROM EXCLUDED."taxAmount"
           OR busy_purchases."cgstAmount" IS DISTINCT FROM EXCLUDED."cgstAmount"
           OR busy_purchases."sgstAmount" IS DISTINCT FROM EXCLUDED."sgstAmount"
           OR busy_purchases."igstAmount" IS DISTINCT FROM EXCLUDED."igstAmount"
           OR busy_purchases."itemCount" IS DISTINCT FROM EXCLUDED."itemCount"
           OR busy_purchases.items IS DISTINCT FROM EXCLUDED.items;
      `);
      purchSyncedCount += chunk.length;
    }
    console.log(`  -> Synced ${purchSyncedCount} purchase invoices to database.`);
  }

  // -----------------------------------------------------------------------------
  // STEP 7: BUSY Suppliers (Sundry Creditors) Master Sync (Non-fatal)
  // -----------------------------------------------------------------------------
  try {
    const busySuppliers = fetchSuppliersFromClone();
    if (busySuppliers.length > 0) {
      const payload = JSON.stringify({
        syncedAt: new Date().toISOString(),
        count: busySuppliers.length,
        suppliers: busySuppliers
      });
      await prisma.systemSetting.upsert({
        where: { key: 'busy_suppliers_data' },
        update: { value: payload },
        create: { key: 'busy_suppliers_data', value: payload }
      });
      console.log(`  -> Synced ${busySuppliers.length} BUSY suppliers (Sundry Creditors) to system_settings.`);
    }
  } catch (e) {
    console.log(`  [BUSY Suppliers Sync Note] Skipped (${e.message || 'non-fatal'})`);
  }

  // -----------------------------------------------------------------------------
  // VERIFICATION
  // -----------------------------------------------------------------------------
  const totalProducts = await prisma.product.count();
  const productsWithStock = await prisma.product.count({ where: { stock: { not: 0 } } });
  const totalCustomers = await prisma.customer.count();
  const totalCategories = await prisma.category.count();

  // Spot-check calibrated items
  const testItems = await prisma.product.findMany({
    where: {
      name: {
        in: [
          '3.3 HDWR GR (GREEN)',
          '11 HDWR GR (GREEN)',
          '1MMOTH Paper Base Laminate',
          'FEVICOL HEATX 1 LTR',
          'FEVICOL 500 GMS PROBOND ADHESIVE'
        ]
      }
    },
    select: { name: true, sku: true, stock: true, price: true }
  });

  // Update last_synced and analytics datasets in system settings
  await prisma.systemSetting.upsert({
    where: { key: 'last_synced' },
    update: { value: new Date().toISOString() },
    create: { key: 'last_synced', value: new Date().toISOString() }
  });

  // Broadcast instant realtime event so open dashboards refresh timestamp without reload
  try {
    const { createClient } = require('@supabase/supabase-js');
    const sbUrl = process.env.NUXT_PUBLIC_SUPABASE_URL || 'https://xfzvkqjkbwwdqtxgasrh.supabase.co';
    const sbKey = process.env.NUXT_PUBLIC_SUPABASE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhmenZrcWprYnd3ZHF0eGdhc3JoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg1Njg1MzYsImV4cCI6MjEwNDE0NDUzNn0.0D6O8IL-2Dg53GIuMoti0yA2seDfj4XVpPj1aarfb4s';
    const sbClient = createClient(sbUrl, sbKey);
    const channel = sbClient.channel('sm_orders_realtime');
    await new Promise((resolve) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.send({
            type: 'broadcast',
            event: 'SYNC_CHANGE',
            payload: { type: 'SYNC_CHANGE', timestamp: Date.now() }
          }).then(() => {
            sbClient.removeChannel(channel);
            resolve();
          }).catch(() => resolve());
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          resolve();
        }
      });
      // Safety timeout after 2 seconds
      setTimeout(resolve, 2000);
    });
    console.log("  -> Sent instant SYNC_CHANGE realtime broadcast to all active dashboards.");
  } catch (bErr) {
    // Non-blocking note
  }

  if (data.monthlyFlow && data.monthlyFlow.length > 0) {
    await prisma.systemSetting.upsert({
      where: { key: 'busy_monthly_flow' },
      update: { value: JSON.stringify(data.monthlyFlow) },
      create: { key: 'busy_monthly_flow', value: JSON.stringify(data.monthlyFlow) }
    });
  }

  if (data.topBilledCustomers && data.topBilledCustomers.length > 0) {
    await prisma.systemSetting.upsert({
      where: { key: 'busy_top_billed_customers' },
      update: { value: JSON.stringify(data.topBilledCustomers) },
      create: { key: 'busy_top_billed_customers', value: JSON.stringify(data.topBilledCustomers) }
    });
  }

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log("\n==================================================================");
  console.log(`   SYNC FINISHED IN ${durationSec} SECONDS! [Script v2.1]`);
  console.log("==================================================================");
  console.log(`- Total Categories in AWS DB: ${totalCategories}`);
  console.log(`- Total Products in AWS DB:   ${totalProducts} (${productsWithStock} with non-zero stock)`);
  console.log(`- Total Customers in AWS DB:  ${totalCustomers}`);
  console.log("\nSpot-check verification:");
  testItems.forEach(item => {
    console.log(`   * ${item.name}: Stock = ${item.stock}, Price = ₹${item.price}`);
  });
  console.log("==================================================================");
}

runSync()
  .catch(err => {
    console.error("SYNC FAILED WITH ERROR:", err.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    if (process.exitCode && process.exitCode !== 0) {
      process.exit(process.exitCode);
    }
  });
