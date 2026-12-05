$p = "D:\BusyWin Data\SM\Clone\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")

$rs = $conn.Execute("SELECT NameOrAlias, COUNT(*) FROM Help1 WHERE MasterType = 6 GROUP BY NameOrAlias")
while (-not $rs.EOF) {
    Write-Host "NameOrAlias: " $rs.Fields.Item(0).Value " Count: " $rs.Fields.Item(1).Value
    $rs.MoveNext()
}

$rs_status = $conn.Execute("SELECT Status, COUNT(*) FROM Help1 WHERE MasterType = 6 GROUP BY Status")
while (-not $rs_status.EOF) {
    Write-Host "Status: " $rs_status.Fields.Item(0).Value " Count: " $rs_status.Fields.Item(1).Value
    $rs_status.MoveNext()
}

$conn.Close()
