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
    private LedgerDesign design;
    private LinearLayout navigation;
    private ScrollView scroller;
    private String destination = "Overview";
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
        design = new LedgerDesign(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(LedgerDesign.PAPER);
        getWindow().getDecorView().setSystemUiVisibility(0x2000 | 0x10);
        getWindow().setStatusBarColor(LedgerDesign.PAPER);
        getWindow().setNavigationBarColor(LedgerDesign.CREAM);
        scroller = new ScrollView(this);
        scroller.setFillViewport(true);
        page = column();
        scroller.addView(page);
        root.addView(scroller,new LinearLayout.LayoutParams(-1,0,1));
        navigation = new LinearLayout(this);
        navigation.setPadding(dp(10),dp(6),dp(10),dp(6));
        navigation.setBackgroundColor(LedgerDesign.CREAM);
        root.addView(navigation);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v,i) -> {
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i;
        });
        if(state != null && "Accounts".equals(state.getString("destination"))) showAccounts();
        else if(state != null && "Tools".equals(state.getString("destination"))) showTools();
        else refresh();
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
        label.setTextColor(LedgerDesign.INK);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        parent.addView(label);
        return label;
    }

    private void action(LinearLayout parent, String name, Runnable callback) {
        Button button = new Button(this);
        button.setText(name);
        design.button(button,true);
        button.setOnClickListener(v -> callback.run());
        parent.addView(button);
    }

    private void startPage(String name, String title) {
        destination=name;
        page.removeAllViews();
        scroller.scrollTo(0,0);
        navigation.removeAllViews();
        for(String key : new String[]{"Overview","Accounts","Tools"}) {
            boolean selected=key.equals(name);
            TextView tab=design.label(key,14,selected?LedgerDesign.MOSS:LedgerDesign.MUTED,false);
            tab.setSelected(selected);
            tab.setFocusable(true);
            tab.setGravity(android.view.Gravity.CENTER);
            tab.setMinHeight(dp(48));
            tab.setBackground(design.surface(selected?0xffe1ede3:LedgerDesign.CREAM,16,0));
            tab.setOnClickListener(v->{
                if(key.equals("Accounts")) showAccounts();
                else if(key.equals("Tools")) showTools();
                else refresh();
            });
            navigation.addView(tab,new LinearLayout.LayoutParams(0,-2,1));
        }
        LinearLayout mast=new LinearLayout(this);
        mast.setGravity(android.view.Gravity.CENTER_VERTICAL);
        TextView brand=design.label("Kosh",26,LedgerDesign.INK,true);
        brand.setTypeface(Typeface.create("serif",Typeface.BOLD_ITALIC));
        mast.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
        String date=LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("EEE, d MMM",Locale.getDefault()));
        mast.addView(design.label(date,13,LedgerDesign.MUTED,false));
        page.addView(mast);
        design.gap(page,18);
        page.addView(design.label(title,34,LedgerDesign.INK,true));
        design.gap(page,14);
    }

    private void section(String title) {
        design.gap(page,22);
        page.addView(design.label(title,23,LedgerDesign.INK,true));
        design.gap(page,9);
    }

    private void refresh() {
        startPage("Overview","Overview");
        LinearLayout hero=column();
        android.graphics.drawable.GradientDrawable gradient=new android.graphics.drawable.GradientDrawable(
            android.graphics.drawable.GradientDrawable.Orientation.TL_BR,new int[]{0xff123c33,0xff225f4d});
        gradient.setCornerRadius(dp(23));
        hero.setBackground(gradient);
        page.addView(hero);
        hero.addView(design.label("Total spent · all time",14,0xffd2e5d6,false));
        TextView totalLabel=design.label("",38,LedgerDesign.CREAM,true);
        hero.addView(totalLabel);
        design.gap(hero,14);
        BigDecimal total=BigDecimal.ZERO;
        long[] week=new long[7];
        LocalDate today=LocalDate.now();
        design.gap(page,12);
        action(page,"＋  Add expense",()->edit(0,new String[]{"","",today.toString(),"","",""}));
        section("Expense history");
        LinearLayout list=design.panel(page);
        try(Cursor rows=store.entries()) {
            if(rows.getCount()==0) {
                LinearLayout empty=column();
                empty.addView(design.label("No expenses yet",19,LedgerDesign.INK,true));
                empty.addView(design.label("Add an expense to start your ledger.",14,LedgerDesign.MUTED,false));
                list.addView(empty);
            }
            while(rows.moveToNext()) {
                long id=rows.getLong(0), paise=rows.getLong(3);
                String day=rows.getString(1), title=rows.getString(2), person=rows.getString(5);
                BigDecimal value=BigDecimal.valueOf(paise,2);
                total=total.add(value);
                long age=java.time.temporal.ChronoUnit.DAYS.between(LocalDate.parse(day),today);
                if(age>=0 && age<7) week[6-(int)age]+=paise;
                String[] fields={title,value.toPlainString(),day,rows.getString(4),person,
                    rows.getString(6),rows.getString(7)};
                design.row(list,title,day+" · "+rows.getString(8)+(person.isEmpty()?"":" · "+person),
                    amount(paise),"↗",()->edit(id,fields));
            }
            totalLabel.setText(currency.format(total));
            hero.addView(design.label("Past seven days",12,LedgerDesign.GOLD,false));
            hero.addView(new LedgerDesign.WeekChart(this,week,today,currency),
                new LinearLayout.LayoutParams(-1,dp(43)));
        } catch(android.database.SQLException ex) { totalLabel.setText("Ledger unavailable"); }
        design.enter(hero,0);
        design.enter(list,2);
    }

    private void showTools() {
        startPage("Tools","Ledger tools");
        LinearLayout tools=design.panel(page);
        design.row(tools,"Preview ledger","Loans, cards, SIPs, reports and planner","","↗",
            ()->startActivity(new Intent(this,Home.class)));
        design.row(tools,"Copy preview expenses","Import cash expenses into this ledger","","↓",this::confirmImport);
        design.enter(tools,0);
    }

    @Override public void onBackPressed() {
        if(!destination.equals("Overview")) refresh();
        else super.onBackPressed();
    }

    private String amount(long paise) {
        return currency.format(BigDecimal.valueOf(paise, 2));
    }

    private void showAccounts() {
        startPage("Accounts","Accounts");
        action(page,"Add account",() -> editAccount(0,"","Bank","0",false));
        design.gap(page,12);
        LinearLayout accounts=design.panel(page);
        try (Cursor rows = store.accounts()) {
            while (rows.moveToNext()) {
                long id = rows.getLong(0);
                String name = rows.getString(1);
                String kind = rows.getString(2);
                String opening = BigDecimal.valueOf(rows.getLong(3),2).toPlainString();
                boolean archived = rows.getInt(4) != 0;
                design.row(accounts,name,kind+(archived?" · Archived":""),amount(rows.getLong(5)),
                    "Cash".equals(kind)?"₹":"▤",()->editAccount(id,name,kind,opening,archived));
            }
        }
        design.enter(accounts,0);
        section("Transfers");
        action(page,"New transfer",() -> editTransfer(0,LocalDate.now().toString(),1,0,"",""));
        design.gap(page,10);
        LinearLayout transfers=design.panel(page);
        try (Cursor rows = store.transfers()) {
            while (rows.moveToNext()) {
                long id = rows.getLong(0), from = rows.getLong(2), to = rows.getLong(3);
                String date = rows.getString(1), note = rows.getString(5);
                String value = BigDecimal.valueOf(rows.getLong(4),2).toPlainString();
                design.row(transfers,rows.getString(6)+" → "+rows.getString(7),date,amount(rows.getLong(4)),
                    "⇄",()->editTransfer(id,date,from,to,value,note));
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
        design.field(field);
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
        polish(box,form);
        box.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> runChange(box,error,save));
        if (remove != null) box.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v ->
            new AlertDialog.Builder(this).setTitle("Delete this transfer?")
                .setNegativeButton("Keep",null).setPositiveButton("Delete",(d,w) -> runChange(box,error,remove)).show());
    }

    private void polish(AlertDialog box, LinearLayout form) {
        box.getWindow().setBackgroundDrawable(design.shape(LedgerDesign.CREAM,22,0));
        box.getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        for(int which:new int[]{AlertDialog.BUTTON_POSITIVE,AlertDialog.BUTTON_NEGATIVE,AlertDialog.BUTTON_NEUTRAL}){
            Button control=box.getButton(which);
            if(control!=null) {
                control.setAllCaps(false);
                control.setTextColor(which==AlertDialog.BUTTON_NEUTRAL?0xff973c30:LedgerDesign.MOSS);
            }
        }
        design.enter(form,0);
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
        design.field(field);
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
        polish(editor,form);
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
        state.putString("destination",destination);
        if (editor!=null && editor.isShowing()) {state.putLong("id",activeId);state.putStringArray("draft",draft());}
    }
    @Override protected void onDestroy() {store.close();super.onDestroy();}
}
