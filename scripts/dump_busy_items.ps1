$cloneDir = "D:\BusyWin Data\SM\Clone"
$dbFile = Get-ChildItem -Path $cloneDir -Filter "db1*.bds" | Select-Object -First 1

if (-not $dbFile) {
    Write-Error "No db1*.bds found"
    exit 1
}

$tmpDb = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "busy_dump_" + [System.Guid]::NewGuid().ToString("N") + ".mdb")
Copy-Item -Path $dbFile.FullName -Destination $tmpDb -Force

$conn = New-Object -ComObject ADODB.Connection
$prov = "Microsoft.ACE.OLEDB.12.0"
$conn.Open("Provider=$prov;Data Source=$tmpDb;Jet OLEDB:Database Password=ILoveMyINDIA;Mode=Read;")

# Groups map
$catMap = @{}
$rsCat = $conn.Execute("SELECT Code, Name FROM Master1 WHERE MasterType = 5")
while (-not $rsCat.EOF) {
    $c = $rsCat.Fields.Item("Code").Value
    $n = $rsCat.Fields.Item("Name").Value
    $catMap[$c] = $n
    $rsCat.MoveNext()
}

# Items
$items = [System.Collections.Generic.List[PSCustomObject]]::new()
$rsP = $conn.Execute("SELECT Code, Name, Alias, PrintName, ParentGrp, DeactiveMaster FROM Master1 WHERE MasterType = 6 ORDER BY Name")
while (-not $rsP.EOF) {
    $code = $rsP.Fields.Item("Code").Value
    $name = if ($rsP.Fields.Item("Name").Value -ne $null) { $rsP.Fields.Item("Name").Value.ToString().Trim() } else { "" }
    $alias = if ($rsP.Fields.Item("Alias").Value -ne $null) { $rsP.Fields.Item("Alias").Value.ToString().Trim() } else { "" }
    $printName = if ($rsP.Fields.Item("PrintName").Value -ne $null) { $rsP.Fields.Item("PrintName").Value.ToString().Trim() } else { "" }
    $pGrp = $rsP.Fields.Item("ParentGrp").Value
    $deactive = $rsP.Fields.Item("DeactiveMaster").Value

    $grpName = if ($pGrp -ne $null -and $catMap.ContainsKey($pGrp)) { $catMap[$pGrp] } else { "General" }

    $items.Add([PSCustomObject]@{
        Code = $code
        Name = $name
        Alias = $alias
        PrintName = $printName
        GroupName = $grpName
        Deactive = $deactive
    })
    $rsP.MoveNext()
}

$conn.Close()
Remove-Item -Path $tmpDb -Force

$jsonOut = "C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json"
$items | ConvertTo-Json -Depth 3 | Set-Content -Path $jsonOut -Encoding UTF8
Write-Output "Successfully dumped $($items.Count) BUSY items to $jsonOut"
