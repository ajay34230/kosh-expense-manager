package in.kosh.book;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import java.math.BigDecimal;
import java.time.LocalDate;

public final class LedgerStore extends SQLiteOpenHelper {
    public LedgerStore(Context context) {
        super(context, "native-ledger.db", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE expense (id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "day TEXT NOT NULL, title TEXT NOT NULL, paise INTEGER NOT NULL CHECK(paise > 0), " +
            "shop TEXT NOT NULL, beneficiary TEXT NOT NULL, purpose TEXT NOT NULL)");
        db.execSQL("CREATE INDEX expense_day ON expense(day DESC,id DESC)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        throw new IllegalStateException("Missing database migration " + from + " to " + to);
    }

    public static long paise(String input) {
        String raw = input.trim();
        if (!raw.matches("[0-9]{1,9}([.][0-9]{1,2})?")) {
            throw new IllegalArgumentException("Enter an amount with up to two decimal places.");
        }
        long value = new BigDecimal(raw).movePointRight(2).longValueExact();
        if (value < 1) throw new IllegalArgumentException("Enter a positive amount.");
        return value;
    }

    public long save(long id, String date, String title, String amount, String shop,
                     String person, String purpose) {
        LocalDate day;
        try { day = LocalDate.parse(date.trim()); }
        catch (java.time.DateTimeException ex) { throw new IllegalArgumentException("Use YYYY-MM-DD for the date."); }
        if (day.isAfter(LocalDate.now())) throw new IllegalArgumentException("Choose today or an earlier date.");
        if (title.trim().isEmpty()) throw new IllegalArgumentException("Enter what you bought.");
        ContentValues values = new ContentValues();
        values.put("day", day.toString());
        values.put("title", title.trim());
        values.put("paise", paise(amount));
        values.put("shop", shop.trim());
        values.put("beneficiary", person.trim());
        values.put("purpose", purpose.trim());
        SQLiteDatabase db = getWritableDatabase();
        if (id == 0) return db.insertOrThrow("expense", null, values);
        if (db.update("expense", values, "id=?", new String[]{Long.toString(id)}) != 1)
            throw new IllegalStateException("This entry no longer exists.");
        return id;
    }

    public boolean remove(long id) {
        return getWritableDatabase().delete("expense", "id=?", new String[]{Long.toString(id)}) == 1;
    }

    public Cursor entries() {
        return getReadableDatabase().rawQuery(
            "SELECT id,day,title,paise,shop,beneficiary,purpose FROM expense ORDER BY day DESC,id DESC", null);
    }
}
