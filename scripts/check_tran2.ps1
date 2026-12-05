$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=D:\BusyWin Data\SM\Clone\db12026.bds;Jet OLEDB:Database Password=ILoveMyINDIA;")

$rs = $conn.Execute("SELECT COUNT(*) FROM (SELECT DISTINCT MasterCode1 FROM Tran2)")
Write-Host "Items with transactions in Tran2: " $rs.Fields.Item(0).Value

$conn.Close()
