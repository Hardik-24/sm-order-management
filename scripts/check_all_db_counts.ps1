$paths = @(
    "D:\BusyWin Data\COMP0001\db.bds",
    "D:\BusyWin Data\COMP0002\db.bds",
    "D:\BusyWin Data\SM\Clone\db.bds",
    "D:\BusyWin Data\SM\Clone\db12026.bds",
    "D:\BusyWin Data\SM\COMP0009\db.bds",
    "D:\BusyWin Data\SM\COMP0010\db.bds"
)

foreach ($p in $paths) {
    if (Test-Path $p) {
        try {
            $conn = New-Object -ComObject ADODB.Connection
            $conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")
            $rs = $conn.Execute("SELECT COUNT(*) FROM Master1 WHERE MasterType = 6")
            Write-Host "$p -> MasterType=6 count: " $rs.Fields.Item(0).Value
            $conn.Close()
        } catch {
            Write-Host "$p -> Error: " $_.Exception.Message
        }
    }
}
