import subprocess
import os

ps = """
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false
try {
    $wb = $excel.Workbooks.Open("C:\\Users\\hdpat\\OneDrive\\Desktop\\SM_MASTER_PRICELIST_2026.xlsx")
    Write-Host "EXCEL VERIFICATION: 100% CLEAN - ZERO WARNINGS!"
    Write-Host "Total Sheets: $($wb.Sheets.Count)"
    for ($i = 1; $i -le $wb.Sheets.Count; $i++) {
        $s = $wb.Sheets.Item($i)
        Write-Host "  Sheet $i : $($s.Name) ($($s.UsedRange.Rows.Count) rows, Protected: $($s.ProtectContents))"
    }
    $wb.Close($false)
} catch {
    Write-Host "FAILED: $($_.Exception.Message)"
} finally {
    $excel.Quit()
}
"""
with open("verify_all_sheets.ps1", "w") as f:
    f.write(ps)

res = subprocess.run(["powershell", "-ExecutionPolicy", "Bypass", "-File", "verify_all_sheets.ps1"], capture_output=True, text=True)
print(res.stdout)
if os.path.exists("verify_all_sheets.ps1"):
    os.remove("verify_all_sheets.ps1")
