import win32com.client

conn = win32com.client.Dispatch("ADODB.Connection")
conn.Open("Provider=Microsoft.Jet.OLEDB.4.0;Data Source=D:\\BusyWin Data\\SM\\Clone\\db12026.bds;Jet OLEDB:Database Password=ILoveMyINDIA;")

# 1. Total records in Master1 where MasterType = 6
rs = conn.Execute("SELECT COUNT(*) FROM Master1 WHERE MasterType = 6")
print("Total MasterType=6:", rs.Fields(0).Value)

# 2. Check if there are inactive or deactivated items or flags in Master1
# Let's inspect column names of Master1
rs_cols = conn.Execute("SELECT TOP 1 * FROM Master1 WHERE MasterType = 6")
col_names = [rs_cols.Fields(i).Name for i in range(rs_cols.Fields.Count)]
print("Master1 columns:", col_names)

# Check distinct flags or fields
for col in ['CM1', 'CM2', 'CM3', 'DeActive', 'Blocked', 'Status']:
    if col in col_names:
        rs_test = conn.Execute(f"SELECT {col}, COUNT(*) FROM Master1 WHERE MasterType = 6 GROUP BY {col}")
        while not rs_test.EOF:
            print(f"  {col}={rs_test.Fields(0).Value}: {rs_test.Fields(1).Value}")
            rs_test.MoveNext()

# 3. Check items that actually have transactions in Tran2 (items used in vouchers)
rs_trans = conn.Execute("SELECT COUNT(DISTINCT MasterCode1) FROM Tran2")
print("Items with transactions in Tran2:", rs_trans.Fields(0).Value)

# 4. Check items with non-zero opening balance
# In MasterAddress or Tran2 or Master1? Let's check
conn.Close()
