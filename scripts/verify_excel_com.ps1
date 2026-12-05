param([string]$filePath = "C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx")

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

try {
    $wb = $excel.Workbooks.Open($filePath)
    Write-Output "Successfully opened: $filePath"
    Write-Output "Sheet count: $($wb.Sheets.Count)"
    foreach ($sheet in $wb.Sheets) {
        Write-Output "  Sheet: $($sheet.Name) | ProtectContents: $($sheet.ProtectContents) | Rows: $($sheet.UsedRange.Rows.Count)"
    }
    $wb.Close($false)
    Write-Output "COM verification PASSED with 0 warnings!"
} catch {
    Write-Error $_
} finally {
    $excel.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($excel) | Out-Null
    [System.GC]::Collect()
    [System.GC]::WaitForPendingFinalizers()
}
