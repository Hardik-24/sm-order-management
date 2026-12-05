$bdsFiles = Get-ChildItem -Path "D:\BusyWin Data" -Recurse -Filter "*.bds"

foreach ($file in $bdsFiles) {
    try {
        $conn = New-Object -ComObject ADODB.Connection
        $conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$($file.FullName);Jet OLEDB:Database Password=ILoveMyINDIA;")
        $rs = $conn.Execute("SELECT COUNT(*) FROM Master1 WHERE MasterType = 6")
        $cnt = $rs.Fields.Item(0).Value
        Write-Host "$($file.FullName) -> Items: $cnt"
        $conn.Close()
    } catch {
        # ignore
    }
}
