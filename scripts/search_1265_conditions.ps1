$p = "D:\BusyWin Data\SM\Clone\db12026.bds"
$conn = New-Object -ComObject ADODB.Connection
$conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$p;Jet OLEDB:Database Password=ILoveMyINDIA;")

# Let's inspect fields in Master1
$rs = $conn.Execute("SELECT * FROM Master1 WHERE MasterType = 6")
$records = @()
while (-not $rs.EOF) {
    $row = @{
        Code = $rs.Fields.Item("Code").Value
        Name = $rs.Fields.Item("Name").Value
        Alias = $rs.Fields.Item("Alias").Value
        ParentGrp = $rs.Fields.Item("ParentGrp").Value
        HSNCode = $rs.Fields.Item("HSNCode").Value
        D1 = $rs.Fields.Item("D1").Value
        D2 = $rs.Fields.Item("D2").Value
        D3 = $rs.Fields.Item("D3").Value
        I1 = $rs.Fields.Item("I1").Value
        B1 = $rs.Fields.Item("B1").Value
        Stamp = $rs.Fields.Item("Stamp").Value
    }
    $records += $row
    $rs.MoveNext()
}
$conn.Close()

Write-Host "Total records fetched: " $records.Count

# Let's test combinations
# 1. HSNCode not empty
$with_hsn = ($records | Where-Object { -not [string]::IsNullOrWhiteSpace($_.HSNCode) }).Count
Write-Host "With HSN: $with_hsn"

# 2. D1 > 0
$d1_pos = ($records | Where-Object { $_.D1 -gt 0 }).Count
Write-Host "D1 > 0: $d1_pos"

# 3. D3 > 0 (MRP > 0)
$d3_pos = ($records | Where-Object { $_.D3 -gt 0 }).Count
Write-Host "D3 > 0: $d3_pos"

# 4. B1 is false
$b1_false = ($records | Where-Object { $_.B1 -eq $false }).Count
Write-Host "B1 is false: $b1_false"

# 5. Check if any ParentGrp filter gives 1265
$grp_counts = $records | Group-Object ParentGrp
foreach ($g in $grp_counts) {
    if ($g.Count -eq 1265) {
        Write-Host "FOUND 1265 in ParentGrp: " $g.Name
    }
}
