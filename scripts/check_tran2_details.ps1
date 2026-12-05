$p = "D:\BusyWin Data\SM\Clone\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")

# Check Tran2 date range
$rs_dates = $conn.Execute("SELECT MIN(Date), MAX(Date) FROM Tran2")
Write-Host "Tran2 Date Range: " $rs_dates.Fields.Item(0).Value " to " $rs_dates.Fields.Item(1).Value

# Check items with transactions in specific date range or sales only
$rs_sales = $conn.Execute("SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2 WHERE VchType IN (9, 10))")
Write-Host "Items with Sales/Sales Return transactions: " $rs_sales.Fields.Item(0).Value

# Check items with transactions in VchType = 9 (Sales)
$rs_sale_only = $conn.Execute("SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2 WHERE VchType = 9)")
Write-Host "Items in Sales Vouchers (VchType=9): " $rs_sale_only.Fields.Item(0).Value

# Check items with OpBal > 0 or OpQty > 0
# Where does BUSY store Item Opening Balance?
# Let's inspect columns of Master1 that might be OpQty: D1, D2, D3, etc.
# In BUSY:
# D1 = Sale Price, D2 = Purc Price, D3 = MRP
# What about Opening Balance?
# In BUSY, Opening Balance is often in Tran2 with VchType = 1 (Opening Balance) or in MasterAddressInfo
$rs_op = $conn.Execute("SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2 WHERE VchType = 1)")
Write-Host "Items with Opening Balance voucher (VchType=1): " $rs_op.Fields.Item(0).Value

# Check items with stock transactions
$rs_stock_items = $conn.Execute("SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2 WHERE MasterCode1 > 0 AND D1 <> 0)")
Write-Host "Items with non-zero D1 in Tran2: " $rs_stock_items.Fields.Item(0).Value

# What about distinct items in Tran2 where MasterCode1 in (SELECT Code FROM Master1 WHERE MasterType = 6)
$rs_valid_items = $conn.Execute("SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2 WHERE MasterCode1 IN (SELECT Code FROM Master1 WHERE MasterType = 6))")
Write-Host "Valid items in Tran2: " $rs_valid_items.Fields.Item(0).Value

$conn.Close()
