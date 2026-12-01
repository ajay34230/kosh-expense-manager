package in.kosh.book;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.ViewGroup;
import android.widget.*;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.Locale;

public final class NativeHome extends Activity {
    private LedgerStore store;
    private LinearLayout page;
    private AlertDialog editor;
    private EditText[] inputs;
    private long activeId;
    private final NumberFormat currency = NumberFormat.getCurrencyInstance(new Locale("en","IN"));

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        store = new LedgerStore(this);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        page = column();
        scroll.addView(page);
        setContentView(scroll);
        scroll.setOnApplyWindowInsetsListener((v,i) -> {
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i;
        });
        refresh();
        if (state != null && state.containsKey("draft"))
            edit(state.getLong("id"), state.getStringArray("draft"));
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        int gap = dp(16);
        layout.setPadding(gap,gap,gap,gap);
        return layout;
    }

    private TextView text(LinearLayout parent, String value, int size, boolean bold) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextSize(size);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        parent.addView(label);
        return label;
    }

    private void action(LinearLayout parent, String name, Runnable callback) {
        Button button = new Button(this);
        button.setText(name);
        button.setAllCaps(false);
        button.setOnClickListener(v -> callback.run());
        parent.addView(button);
    }

    private void refresh() {
        page.removeAllViews();
        text(page, "Kosh", 32, true);
        text(page, "Native expense ledger", 16, false);
        TextView balance = text(page, "", 28, true);
        action(page,"Add expense", () -> edit(0,new String[]{"","",LocalDate.now().toString(),"","",""}));
        action(page,"Open preview ledger and tools", () -> startActivity(new Intent(this,Home.class)));
        action(page,"Copy preview expenses", this::confirmImport);
        text(page,"Native totals cover expenses copied here and entries you add here. Other preview records stay in the preview ledger.",14,false);
        BigDecimal total = BigDecimal.ZERO;
        try (Cursor rows = store.entries()) {
            if (rows.getCount() == 0) text(page,"Your first expense will appear here.",16,false);
            while (rows.moveToNext()) {
                long id = rows.getLong(0);
                BigDecimal amount = BigDecimal.valueOf(rows.getLong(3),2);
                total = total.add(amount);
                String[] fields = {rows.getString(2),amount.toPlainString(),rows.getString(1),
                        rows.getString(4),rows.getString(5),rows.getString(6)};
                action(page,fields[0] + "   " + currency.format(amount) + "\n" +
                    fields[2] + (fields[4].isEmpty() ? "" : " · " + fields[4]), () -> edit(id,fields));
            }
            balance.setText("Spent  " + currency.format(total));
        } catch (android.database.SQLException ex) {
            balance.setText("Ledger could not be opened");
        }
    }

    private void confirmImport() {
        new AlertDialog.Builder(this).setTitle("Copy preview expenses?")
            .setMessage("Copies cash expenses into the native ledger. Existing preview records remain available. Each saved preview expense ID can be copied once.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Copy", (dialog, which) -> {
                try {
                    int count = store.importPreviewExpenses(Bell.prefs(this).getString("state", ""));
                    refresh();
                    Toast.makeText(this, count + " new expenses copied", Toast.LENGTH_LONG).show();
                } catch (org.json.JSONException | IllegalArgumentException | ArithmeticException |
                        android.database.SQLException ex) {
                    Toast.makeText(this, "Could not copy expenses. Preview entries are intact.", Toast.LENGTH_LONG).show();
                }
            }).show();
    }

    private void edit(long id, String[] values) {
        activeId = id;
        LinearLayout form = column();
        ScrollView scroll = new ScrollView(this);
        scroll.addView(form);
        String[] labels = {"What did you buy?","Amount in rupees","Date (YYYY-MM-DD)",
                "Shop or platform","Purchased for","Purpose"};
        inputs = new EditText[labels.length];
        for (int i=0;i<labels.length;i++) {
            TextView label = text(form, labels[i],14,false);
            EditText field = new EditText(this);
            field.setId(android.view.View.generateViewId());
            label.setLabelFor(field.getId());
            field.setSingleLine(true);
            if (i==1) field.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
            field.setText(values[i]);
            inputs[i] = field;
            form.addView(field,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        TextView error = text(form,"",14,false);
        error.setAccessibilityLiveRegion(android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE);
        AlertDialog.Builder builder = new AlertDialog.Builder(this).setTitle(id==0?"Add expense":"Edit expense")
            .setView(scroll).setPositiveButton("Save",null).setNegativeButton("Cancel",null);
        if (id!=0) builder.setNeutralButton("Delete",null);
        editor = builder.create();
        editor.show();
        editor.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String[] data = draft();
            try {
                store.save(id,data[2],data[0],data[1],data[3],data[4],data[5]);
                editor.dismiss();
                refresh();
            } catch (IllegalArgumentException | IllegalStateException ex) { error.setText(ex.getMessage()); }
            catch (android.database.SQLException ex) { error.setText("Save failed. Check available storage and retry."); }
        });
        if (id!=0) editor.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v ->
            new AlertDialog.Builder(this).setTitle("Delete this expense?").setMessage(values[0])
                .setNegativeButton("Keep",null).setPositiveButton("Delete",(dialog,which) -> {
                    try {
                        if (!store.remove(id)) {error.setText("This entry no longer exists.");return;}
                        editor.dismiss(); refresh();
                    } catch (android.database.SQLException ex) {error.setText("Delete failed. Please retry.");}
                }).show());
    }

    private String[] draft() {
        String[] data = new String[inputs.length];
        for (int i=0;i<inputs.length;i++) data[i]=inputs[i].getText().toString();
        return data;
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (editor!=null && editor.isShowing()) {state.putLong("id",activeId);state.putStringArray("draft",draft());}
    }
    @Override protected void onDestroy() {store.close();super.onDestroy();}
}
