$p = "D:\BusyWin Data\DDR\DATA\COMP0003\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")
$rs = $conn.Execute("SELECT COUNT(*) FROM Master1 WHERE MasterType = 6")
Write-Host "$p -> MasterType=6 count: " $rs.Fields.Item(0).Value
$conn.Close()
