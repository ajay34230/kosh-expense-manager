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
        super(context, "native-ledger.db", null, 3);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE expense (id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "day TEXT NOT NULL, title TEXT NOT NULL, paise INTEGER NOT NULL CHECK(paise > 0), " +
            "shop TEXT NOT NULL, beneficiary TEXT NOT NULL, purpose TEXT NOT NULL)");
        db.execSQL("CREATE INDEX expense_day ON expense(day DESC,id DESC)");
        createImportTable(db);
        createAccounts(db);
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        if (to != 3 || from < 1 || from > 2)
            throw new IllegalStateException("Missing database migration " + from + " to " + to);
        if (from == 1) createImportTable(db);
        createAccounts(db);
    }

    @Override public void onConfigure(SQLiteDatabase db) {
        db.setForeignKeyConstraintsEnabled(true);
    }

    private void createAccounts(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE account (id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "name TEXT NOT NULL COLLATE NOCASE UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('Cash','Bank')), " +
            "opening INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("INSERT INTO account(id,name,kind,opening) VALUES (1,'Cash','Cash',0)");
        db.execSQL("ALTER TABLE expense ADD COLUMN account_id INTEGER NOT NULL DEFAULT 1");
        db.execSQL("CREATE INDEX expense_account ON expense(account_id)");
        db.execSQL("CREATE TABLE transfer (id INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "day TEXT NOT NULL, from_id INTEGER NOT NULL REFERENCES account(id), " +
            "to_id INTEGER NOT NULL REFERENCES account(id), paise INTEGER NOT NULL CHECK(paise > 0), " +
            "note TEXT NOT NULL, CHECK(from_id <> to_id))");
        db.execSQL("CREATE INDEX transfer_from ON transfer(from_id)");
        db.execSQL("CREATE INDEX transfer_to ON transfer(to_id)");
    }

    public Cursor accountChoices() {
        return getReadableDatabase().rawQuery("SELECT id,name,archived FROM account ORDER BY archived,id", null);
    }

    public Cursor accounts() {
        return getReadableDatabase().rawQuery("SELECT a.id,a.name,a.kind,a.opening,a.archived, " +
            "a.opening - COALESCE((SELECT SUM(paise) FROM expense WHERE account_id=a.id),0) " +
            "- COALESCE((SELECT SUM(paise) FROM transfer WHERE from_id=a.id),0) " +
            "+ COALESCE((SELECT SUM(paise) FROM transfer WHERE to_id=a.id),0) " +
            "FROM account a ORDER BY a.archived,a.id", null);
    }

    public long saveAccount(long id, String name, String kind, String opening, boolean archived) {
        if (name.trim().isEmpty()) throw new IllegalArgumentException("Enter an account name.");
        if (!"Cash".equals(kind) && !"Bank".equals(kind)) throw new IllegalArgumentException("Choose Cash or Bank.");
        String value = opening.trim();
        boolean negative = value.startsWith("-");
        String unsigned = negative ? value.substring(1) : value;
        if (!unsigned.matches("[0-9]{1,9}([.][0-9]{1,2})?"))
            throw new IllegalArgumentException("Enter an opening balance with up to two decimal places.");
        long amount = new BigDecimal(value).movePointRight(2).longValueExact();
        ContentValues row = new ContentValues();
        row.put("name", name.trim());
        row.put("kind", kind);
        row.put("opening", amount);
        row.put("archived", id == 1 ? false : archived);
        try {
            return put("account", id, row);
        } catch (android.database.sqlite.SQLiteConstraintException ex) {
            throw new IllegalArgumentException("An account already uses that name.");
        }
    }

    public long saveTransfer(long id, String date, long from, long to, String amount, String note) {
        if (from == to) throw new IllegalArgumentException("Choose two different accounts.");
        requireAccount(from);
        requireAccount(to);
        ContentValues row = new ContentValues();
        row.put("day", ledgerDay(date));
        row.put("from_id", from);
        row.put("to_id", to);
        row.put("paise", paise(amount));
        row.put("note", note.trim());
        return put("transfer", id, row);
    }

    public Cursor transfers() {
        return getReadableDatabase().rawQuery("SELECT t.id,t.day,t.from_id,t.to_id,t.paise,t.note," +
            "a.name,b.name FROM transfer t JOIN account a ON a.id=t.from_id " +
            "JOIN account b ON b.id=t.to_id ORDER BY t.day DESC,t.id DESC", null);
    }

    public boolean removeTransfer(long id) {
        return delete("transfer", id);
    }

    private void requireAccount(long id) {
        try (Cursor row = getReadableDatabase().rawQuery("SELECT id FROM account WHERE id=?",
                new String[]{Long.toString(id)})) {
            if (!row.moveToFirst()) throw new IllegalArgumentException("Choose an existing account.");
        }
    }

    private long put(String table, long id, ContentValues row) {
        SQLiteDatabase db = getWritableDatabase();
        if (id == 0) return db.insertOrThrow(table, null, row);
        if (db.update(table, row, "id=?", new String[]{Long.toString(id)}) != 1)
            throw new IllegalStateException("This entry no longer exists.");
        return id;
    }

    private boolean delete(String table, long id) {
        return getWritableDatabase().delete(table, "id=?", new String[]{Long.toString(id)}) == 1;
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
        return save(id, date, title, amount, shop, person, purpose, 1);
    }

    private static String ledgerDay(String date) {
        LocalDate day;
        try { day = LocalDate.parse(date.trim()); }
        catch (java.time.DateTimeException ex) { throw new IllegalArgumentException("Use YYYY-MM-DD for the date."); }
        if (day.isAfter(LocalDate.now())) throw new IllegalArgumentException("Choose today or an earlier date.");
        return day.toString();
    }

    public long save(long id, String date, String title, String amount, String shop,
                     String person, String purpose, long accountId) {
        requireAccount(accountId);
        if (title.trim().isEmpty()) throw new IllegalArgumentException("Enter what you bought.");
        ContentValues values = new ContentValues();
        values.put("day", ledgerDay(date));
        values.put("account_id", accountId);
        values.put("title", title.trim());
        values.put("paise", paise(amount));
        values.put("shop", shop.trim());
        values.put("beneficiary", person.trim());
        values.put("purpose", purpose.trim());
        return put("expense", id, values);
    }

    public boolean remove(long id) {
        return delete("expense", id);
    }

    public Cursor entries() {
        return getReadableDatabase().rawQuery(
            "SELECT e.id,e.day,e.title,e.paise,e.shop,e.beneficiary,e.purpose,e.account_id,a.name FROM expense e JOIN account a ON a.id=e.account_id ORDER BY e.day DESC,e.id DESC", null);
    }
}
