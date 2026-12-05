$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=D:\BusyWin Data\SM\Clone\db12026.bds;Jet OLEDB:Database Password=ILoveMyINDIA;")

$rs_deactive = $conn.Execute("SELECT DeactiveMaster, COUNT(*) FROM Master1 WHERE MasterType = 6 GROUP BY DeactiveMaster")
while (-not $rs_deactive.EOF) {
    Write-Host "DeactiveMaster: " $rs_deactive.Fields.Item(0).Value " Count: " $rs_deactive.Fields.Item(1).Value
    $rs_deactive.MoveNext()
}

$rs_blocked = $conn.Execute("SELECT BlockedMaster, COUNT(*) FROM Master1 WHERE MasterType = 6 GROUP BY BlockedMaster")
while (-not $rs_blocked.EOF) {
    Write-Host "BlockedMaster: " $rs_blocked.Fields.Item(0).Value " Count: " $rs_blocked.Fields.Item(1).Value
    $rs_blocked.MoveNext()
}

# Check MasterSeriesGrp
$rs_msg = $conn.Execute("SELECT MasterSeriesGrp, COUNT(*) FROM Master1 WHERE MasterType = 6 GROUP BY MasterSeriesGrp")
while (-not $rs_msg.EOF) {
    Write-Host "MasterSeriesGrp: " $rs_msg.Fields.Item(0).Value " Count: " $rs_msg.Fields.Item(1).Value
    $rs_msg.MoveNext()
}

$conn.Close()
