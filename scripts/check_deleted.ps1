$p = "D:\BusyWin Data\SM\Clone\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")

$rs_del = $conn.Execute("SELECT COUNT(*) FROM DeletedMasters WHERE MasterType = 6")
Write-Host "DeletedMasters (MasterType=6): " $rs_del.Fields.Item(0).Value

# Let's check DeletedInfo
$rs_del_info = $conn.Execute("SELECT COUNT(*) FROM DeletedInfo")
Write-Host "DeletedInfo: " $rs_del_info.Fields.Item(0).Value

# Let's check Config or other tables
$rs_cfg = $conn.Execute("SELECT COUNT(*) FROM Config")
Write-Host "Config rows: " $rs_cfg.Fields.Item(0).Value

$conn.Close()
