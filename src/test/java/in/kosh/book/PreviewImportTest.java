package in.kosh.book;

import android.database.Cursor;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public final class PreviewImportTest {
    private static final String EXPENSE = "{\"kind\":\"Expense\",\"id\":\"1\",\"date\":\"2025-01-02\","
        + "\"item\":\"Lunch\",\"p\":1250,\"shop\":\"Cafe\",\"platform\":\"Delivery\",\"who\":\"Home\"}";

    private static String snapshot(String rows) {
        return "{\"v\":1,\"entries\":[" + rows + "],\"rules\":[]}";
    }

    @Test public void copiesExpenseOnceAndLeavesCardDataForLater() throws Exception {
        try (LedgerStore store = new LedgerStore(RuntimeEnvironment.getApplication())) {
            String source = snapshot(EXPENSE + ",{\"kind\":\"Card purchase\"}");
            assertEquals(1, store.importPreviewExpenses(source));
            assertEquals(0, store.importPreviewExpenses(source));
            try (Cursor rows = store.entries()) {
                assertEquals(1, rows.getCount());
                assertTrue(rows.moveToFirst());
                assertEquals(1250, rows.getLong(3));
                assertEquals("Cafe · Delivery", rows.getString(4));
            }
        }
    }

    @Test public void invalidRowRollsBackExpenseAndImportReceipt() throws Exception {
        try (LedgerStore store = new LedgerStore(RuntimeEnvironment.getApplication())) {
            String bad = EXPENSE.replace("\"1\"", "\"2\"").replace("1250", "-1");
            assertThrows(IllegalArgumentException.class,
                () -> store.importPreviewExpenses(snapshot(EXPENSE + "," + bad)));
            try (Cursor rows = store.entries()) { assertEquals(0, rows.getCount()); }
            assertEquals(1, store.importPreviewExpenses(snapshot(EXPENSE)));
        }
    }
}
