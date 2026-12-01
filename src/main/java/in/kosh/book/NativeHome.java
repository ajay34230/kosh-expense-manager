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
    private Spinner expenseAccount;
    private long[] expenseAccountIds;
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
        action(page,"Accounts and transfers", this::showAccounts);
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
                        rows.getString(4),rows.getString(5),rows.getString(6),rows.getString(7)};
                action(page,fields[0] + "   " + currency.format(amount) + "\n" +
                    fields[2] + " · " + rows.getString(8) + (fields[4].isEmpty() ? "" : " · " + fields[4]), () -> edit(id,fields));
            }
            balance.setText("Spent  " + currency.format(total));
        } catch (android.database.SQLException ex) {
            balance.setText("Ledger could not be opened");
        }
    }

    private String amount(long paise) {
        return currency.format(BigDecimal.valueOf(paise, 2));
    }

    private void showAccounts() {
        page.removeAllViews();
        action(page,"Back to expenses",this::refresh);
        text(page,"Accounts",28,true);
        action(page,"Add account",() -> editAccount(0,"","Bank","0",false));
        try (Cursor rows = store.accounts()) {
            while (rows.moveToNext()) {
                long id = rows.getLong(0);
                String name = rows.getString(1);
                String kind = rows.getString(2);
                String opening = BigDecimal.valueOf(rows.getLong(3),2).toPlainString();
                boolean archived = rows.getInt(4) != 0;
                action(page,name + " · " + kind + (archived ? " · Archived" : "") +
                    "   " + amount(rows.getLong(5)), () -> editAccount(id,name,kind,opening,archived));
            }
        }
        text(page,"Transfers",24,true);
        action(page,"New transfer",() -> editTransfer(0,LocalDate.now().toString(),1,0,"",""));
        try (Cursor rows = store.transfers()) {
            while (rows.moveToNext()) {
                long id = rows.getLong(0), from = rows.getLong(2), to = rows.getLong(3);
                String date = rows.getString(1), note = rows.getString(5);
                String value = BigDecimal.valueOf(rows.getLong(4),2).toPlainString();
                action(page,rows.getString(6) + " → " + rows.getString(7) + "  " +
                    amount(rows.getLong(4)) + "\n" + date,() -> editTransfer(id,date,from,to,value,note));
            }
        }
    }

    private void editAccount(long id, String name, String kind, String opening, boolean archived) {
        LinearLayout form = column();
        EditText label = formField(form,"Account name",name);
        Spinner type = new Spinner(this);
        options(type,new String[]{"Cash","Bank"});
        type.setSelection("Bank".equals(kind) ? 1 : 0);
        type.setContentDescription("Account type");
        form.addView(type);
        EditText initial = formField(form,"Opening balance in rupees",opening);
        CheckBox archive = new CheckBox(this);
        archive.setText("Archive this account");
        archive.setChecked(archived);
        if (id > 1) form.addView(archive);
        saveDialog(id == 0 ? "Add account" : "Edit account",form,() ->
            store.saveAccount(id,label.getText().toString(),type.getSelectedItem().toString(),
                initial.getText().toString(),archive.isChecked()),null);
    }

    private void editTransfer(long id, String date, long from, long to, String value, String note) {
        LinearLayout form = column();
        Spinner source = new Spinner(this), destination = new Spinner(this);
        long[] sources = accountPicker(form,"From account",source,from);
        long[] targets = accountPicker(form,"To account",destination,to);
        EditText day = formField(form,"Date (YYYY-MM-DD)",date);
        EditText rupees = formField(form,"Transfer amount in rupees",value);
        EditText memo = formField(form,"Note",note);
        saveDialog(id == 0 ? "New transfer" : "Edit transfer",form,() ->
            store.saveTransfer(id,day.getText().toString(),picked(source,sources),picked(destination,targets),
                rupees.getText().toString(),memo.getText().toString()),id == 0 ? null : () -> {
                    if (!store.removeTransfer(id)) throw new IllegalStateException("Transfer already removed.");
                });
    }

    private EditText formField(LinearLayout layout, String title, String value) {
        TextView label = text(layout,title,14,false);
        EditText field = new EditText(this);
        field.setId(android.view.View.generateViewId());
        label.setLabelFor(field.getId());
        field.setSingleLine(true);
        field.setText(value);
        layout.addView(field);
        return field;
    }

    private void options(Spinner spinner, String[] labels) {
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
    }

    private long[] accountPicker(LinearLayout layout, String label, Spinner spinner, long selected) {
        java.util.ArrayList<Long> ids = new java.util.ArrayList<>();
        java.util.ArrayList<String> names = new java.util.ArrayList<>();
        ids.add(0L);
        names.add("Choose account");
        try (Cursor rows = store.accountChoices()) {
            while (rows.moveToNext()) {
                long id = rows.getLong(0);
                if (rows.getInt(2) != 0 && id != selected) continue;
                ids.add(id);
                names.add(rows.getString(1));
            }
        }
        text(layout,label,14,false);
        options(spinner,names.toArray(new String[0]));
        spinner.setContentDescription(label);
        spinner.setSelection(Math.max(0,ids.indexOf(selected)));
        layout.addView(spinner);
        long[] result = new long[ids.size()];
        for (int i=0;i<result.length;i++) result[i]=ids.get(i);
        return result;
    }

    private long picked(Spinner spinner, long[] ids) {
        int position = spinner.getSelectedItemPosition();
        return position >= 0 && position < ids.length ? ids[position] : 0;
    }

    private void saveDialog(String title, LinearLayout form, Runnable save, Runnable remove) {
        ScrollView scroll = new ScrollView(this);
        scroll.addView(form);
        TextView error = text(form,"",14,false);
        AlertDialog.Builder dialog = new AlertDialog.Builder(this).setTitle(title).setView(scroll)
            .setPositiveButton("Save",null).setNegativeButton("Cancel",null);
        if (remove != null) dialog.setNeutralButton("Delete",null);
        AlertDialog box = dialog.create();
        box.show();
        box.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> runChange(box,error,save));
        if (remove != null) box.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v ->
            new AlertDialog.Builder(this).setTitle("Delete this transfer?")
                .setNegativeButton("Keep",null).setPositiveButton("Delete",(d,w) -> runChange(box,error,remove)).show());
    }

    private void runChange(AlertDialog dialog, TextView error, Runnable change) {
        try {
            change.run();
            dialog.dismiss();
            showAccounts();
        } catch (IllegalArgumentException | IllegalStateException ex) {
            error.setText(ex.getMessage());
        } catch (android.database.SQLException ex) {
            error.setText("Could not save the change. Please retry.");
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
        expenseAccount = new Spinner(this);
        expenseAccountIds = accountPicker(form, "Paid from", expenseAccount,
            values.length > 6 ? Long.parseLong(values[6]) : 1);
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
                store.save(id,data[2],data[0],data[1],data[3],data[4],data[5],Long.parseLong(data[6]));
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
        String[] data = new String[inputs.length + 1];
        for (int i=0;i<inputs.length;i++) data[i]=inputs[i].getText().toString();
        data[inputs.length] = Long.toString(picked(expenseAccount, expenseAccountIds));
        return data;
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (editor!=null && editor.isShowing()) {state.putLong("id",activeId);state.putStringArray("draft",draft());}
    }
    @Override protected void onDestroy() {store.close();super.onDestroy();}
}
