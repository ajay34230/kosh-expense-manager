package in.kosh.book;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public final class AccountTransferTest {
    private Map<Long, Long> balances(LedgerStore store) {
        Map<Long, Long> result = new HashMap<>();
        try (Cursor rows = store.accounts()) {
            while (rows.moveToNext()) result.put(rows.getLong(0), rows.getLong(5));
        }
        return result;
    }

    @Test public void transferEditDeleteAndExpenseReassignmentReconcile() {
        try (LedgerStore store = new LedgerStore(RuntimeEnvironment.getApplication())) {
            long bank = store.saveAccount(0,"Savings","Bank","1000",false);
            long transfer = store.saveTransfer(0,"2025-01-02",bank,1,"200","Withdrawal");
            assertEquals(Long.valueOf(20000),balances(store).get(1L));
            assertEquals(Long.valueOf(80000),balances(store).get(bank));

            assertThrows(IllegalArgumentException.class,
                () -> store.saveTransfer(transfer,"2025-01-02",bank,bank,"1",""));
            assertEquals(Long.valueOf(80000),balances(store).get(bank));
            store.saveTransfer(transfer,"2025-01-02",bank,1,"125.50","");
            long expense = store.save(0,"2025-01-02","Fuel","20","","","",1);
            store.save(expense,"2025-01-02","Fuel","20","","","",bank);
            assertEquals(Long.valueOf(12550),balances(store).get(1L));
            assertEquals(Long.valueOf(85450),balances(store).get(bank));
            assertTrue(store.removeTransfer(transfer));
            assertEquals(Long.valueOf(0),balances(store).get(1L));
            assertEquals(Long.valueOf(98000),balances(store).get(bank));
        }
    }

    @Test public void existingDatabaseKeepsExpenseAndAssignsCash() {
        Context context = RuntimeEnvironment.getApplication();
        context.deleteDatabase("native-ledger.db");
        try (SQLiteDatabase old = context.openOrCreateDatabase("native-ledger.db",0,null)) {
            old.execSQL("CREATE TABLE expense (id INTEGER PRIMARY KEY,day TEXT,title TEXT,paise INTEGER,shop TEXT,beneficiary TEXT,purpose TEXT)");
            old.execSQL("INSERT INTO expense VALUES(42,'2025-01-02','Fuel',1234,'','','')");
            old.setVersion(1);
        }
        try (LedgerStore store = new LedgerStore(context); Cursor entries = store.entries()) {
            assertTrue(entries.moveToFirst());
            assertEquals(42, entries.getLong(0));
            assertEquals(1, entries.getLong(7));
            assertEquals(Long.valueOf(-1234),balances(store).get(1L));
        }
    }
}
