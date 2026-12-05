$p = "D:\BusyWin Data\SM\Clone\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")

# Test various queries
$queries = @{
    "Total Items" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6";
    "Items with ParentGrp > 0" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND ParentGrp > 0";
    "Items with non-empty CM1" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND CM1 IS NOT NULL AND CM1 <> ''";
    "Items with non-empty CM2" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND CM2 IS NOT NULL AND CM2 <> ''";
    "Items with non-empty CM3" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND CM3 IS NOT NULL AND CM3 <> ''";
    "Items with non-empty HSNCode" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND HSNCode IS NOT NULL AND HSNCode <> ''";
    "Items with D1 > 0" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND D1 > 0";
    "Items with D2 > 0" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND D2 > 0";
    "Items with D3 > 0" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND D3 > 0";
    "Items with I1 > 0" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND I1 > 0";
    "Items with B1 = True" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND B1 = True";
    "Items with B2 = True" = "SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND B2 = True";
    "Items in MasterAddress" = "SELECT COUNT(*) FROM MasterAddress WHERE MasterCode IN (SELECT Code FROM Master1 WHERE MasterType = 6)";
    "Items in ItemBal" = "SELECT COUNT(*) FROM ItemBal";
    "Items in Tran2" = "SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2)";
}

foreach ($name in $queries.Keys) {
    try {
        $rs = $conn.Execute($queries[$name])
        Write-Host "$name : " $rs.Fields.Item(0).Value
    } catch {
        Write-Host "$name : Error - " $_.Exception.Message
    }
}

$conn.Close()
