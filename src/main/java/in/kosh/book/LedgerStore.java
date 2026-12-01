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
        super(context, "native-ledger.db", null, 2);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE expense (id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "day TEXT NOT NULL, title TEXT NOT NULL, paise INTEGER NOT NULL CHECK(paise > 0), " +
            "shop TEXT NOT NULL, beneficiary TEXT NOT NULL, purpose TEXT NOT NULL)");
        db.execSQL("CREATE INDEX expense_day ON expense(day DESC,id DESC)");
        createImportTable(db);
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        if (from == 1 && to == 2) { createImportTable(db); return; }
        throw new IllegalStateException("Missing database migration " + from + " to " + to);
    }

    private void createImportTable(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE preview_import (legacy_id TEXT PRIMARY KEY NOT NULL, original TEXT NOT NULL)");
    }

    public int importPreviewExpenses(String snapshot) throws org.json.JSONException {
        if (snapshot.isEmpty()) return 0;
        org.json.JSONObject root = new org.json.JSONObject(snapshot);
        if (root.getInt("v") != 1) throw new org.json.JSONException("Unsupported preview version.");
        org.json.JSONArray entries = root.getJSONArray("entries");
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            int added = 0;
            for (int i = 0; i < entries.length(); i++) {
                org.json.JSONObject item = entries.getJSONObject(i);
                if (!"Expense".equals(item.getString("kind"))) continue;
                String id = item.getString("id");
                if (id.isEmpty()) throw new org.json.JSONException("Missing expense ID.");
                ContentValues receipt = new ContentValues();
                receipt.put("legacy_id", id);
                receipt.put("original", item.toString());
                if (db.insertWithOnConflict("preview_import", null, receipt,
                        SQLiteDatabase.CONFLICT_IGNORE) == -1) continue;
                Object raw = item.get("p");
                if (!(raw instanceof Number)) throw new org.json.JSONException("Invalid expense amount.");
                long amount = new BigDecimal(raw.toString()).longValueExact();
                String shop = item.optString("shop");
                String platform = item.optString("platform");
                if (!platform.isEmpty()) shop = shop.isEmpty() ? platform : shop + " · " + platform;
                save(0, item.getString("date"), item.getString("item"),
                    BigDecimal.valueOf(amount, 2).toPlainString(), shop,
                    item.optString("who"), item.optString("note"));
                added++;
            }
            db.setTransactionSuccessful();
            return added;
        } finally {
            db.endTransaction();
        }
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
