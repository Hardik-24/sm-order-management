$p = "D:\BusyWin Data\SM\Clone\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")

$schema = $conn.OpenSchema(20) # adSchemaTables
$tables = @()
while (-not $schema.EOF) {
    if ($schema.Fields.Item("TABLE_TYPE").Value -eq "TABLE") {
        $tables += $schema.Fields.Item("TABLE_NAME").Value
    }
    $schema.MoveNext()
}
Write-Host "Tables: " ($tables -join ", ")

$conn.Close()
