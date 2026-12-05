$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=D:\BusyWin Data\SM\Clone\db12026.bds;Jet OLEDB:Database Password=ILoveMyINDIA;")

$rs = $conn.Execute("SELECT COUNT(*) FROM Master1 WHERE MasterType = 6")
Write-Host "Total MasterType=6: " $rs.Fields.Item(0).Value

# Check items with transactions
$rs_trans = $conn.Execute("SELECT COUNT(DISTINCT MasterCode1) FROM Tran2")
Write-Host "Items with transactions in Tran2: " $rs_trans.Fields.Item(0).Value

# Check tables
$rs_tables = $conn.Execute("SELECT COUNT(*) FROM Master1 WHERE MasterType = 6 AND DeActive = True")
# Let's see if DeActive column exists
$schema = $conn.OpenSchema(4) # adSchemaColumns
$cols = @()
while (-not $schema.EOF) {
    if ($schema.Fields.Item("TABLE_NAME").Value -eq "Master1") {
        $cols += $schema.Fields.Item("COLUMN_NAME").Value
    }
    $schema.MoveNext()
}
Write-Host "Master1 columns count: " $cols.Count
Write-Host "Sample columns: " ($cols -join ", ")

$conn.Close()
