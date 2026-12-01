package in.kosh.book;

import android.content.Context;
import android.database.Cursor;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public final class LedgerStoreTest {
    private Context context;
    private LedgerStore store;
    @Before public void setup() {
        context = RuntimeEnvironment.getApplication();
        context.deleteDatabase("native-ledger.db");
        store = new LedgerStore(context);
    }
    @After public void close() { store.close(); }

    @Test public void editReopenDeletePreservesIdentityAndMoney() {
        long id = store.save(0,"2025-01-02","Lunch","12.50","Cafe","Home","");
        assertEquals(id,store.save(id,"2025-01-02","Lunch","10.25","Cafe","Wife","Delivery"));
        store.close();
        store = new LedgerStore(context);
        try (Cursor rows = store.entries()) {
            assertEquals(1,rows.getCount());
            assertTrue(rows.moveToFirst());
            assertEquals(1025L,rows.getLong(3));
            assertEquals("Wife",rows.getString(5));
        }
        assertTrue(store.remove(id));
        assertFalse(store.remove(id));
        try (Cursor rows = store.entries()) { assertEquals(0,rows.getCount()); }
    }

    @Test public void invalidEditLeavesOriginalAmount() {
        long id = store.save(0,"2025-01-02","Market","123.45","","","");
        for (String input : new String[]{"0","-1","12.345","NaN","1e9",""}) {
            assertThrows(IllegalArgumentException.class,
                () -> store.save(id,"2025-01-02","Changed",input,"","",""));
        }
        try (Cursor rows = store.entries()) {
            assertTrue(rows.moveToFirst());
            assertEquals("Market",rows.getString(2));
            assertEquals(12345L,rows.getLong(3));
        }
    }
}
