$cloneDir = "D:\BusyWin Data\SM\Clone"
$dbFile = Get-ChildItem -Path $cloneDir -Filter "db1*.bds" | Select-Object -First 1

if (-not $dbFile) {
    Write-Error "No db1*.bds found"
    exit 1
}

$tmpDb = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "busy_test_" + [System.Guid]::NewGuid().ToString("N") + ".mdb")
Copy-Item -Path $dbFile.FullName -Destination $tmpDb -Force

$conn = New-Object -ComObject ADODB.Connection
$prov = "Microsoft.ACE.OLEDB.12.0"
$conn.Open("Provider=$prov;Data Source=$tmpDb;Jet OLEDB:Database Password=ILoveMyINDIA;Mode=Read;")

$rs = $conn.Execute("SELECT COUNT(*) AS Total FROM Master1 WHERE MasterType = 6")
Write-Output "Total Item Masters in BUSY: $($rs.Fields.Item('Total').Value)"

$rsSample = $conn.Execute("SELECT TOP 10 Code, Name, Alias, PrintName FROM Master1 WHERE MasterType = 6 ORDER BY Code")
while (-not $rsSample.EOF) {
    $c = $rsSample.Fields.Item("Code").Value
    $n = $rsSample.Fields.Item("Name").Value
    $a = $rsSample.Fields.Item("Alias").Value
    Write-Output "Code: $c | Name: $n | Alias: $a"
    $rsSample.MoveNext()
}

$conn.Close()
Remove-Item -Path $tmpDb -Force
