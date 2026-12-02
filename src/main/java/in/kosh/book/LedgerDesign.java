package in.kosh.book;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.view.animation.PathInterpolator;
import android.widget.*;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Shared surfaces and motion for the native ledger. */
final class LedgerDesign {
    static final int PAPER=0xfff7f6f0, INK=0xff172e29, MOSS=0xff175847,
        MUTED=0xff53675e, LINE=0xffd6ded5, CREAM=0xfffffef9, GOLD=0xffeed399;
    private final Context context;
    LedgerDesign(Context context) { this.context=context; }
    int dp(float n) { return Math.round(n*context.getResources().getDisplayMetrics().density); }
    GradientDrawable shape(int color,int radius,int edge) {
        GradientDrawable drawable=new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        if(edge!=0) drawable.setStroke(dp(1),edge);
        return drawable;
    }
    RippleDrawable surface(int color,int radius,int edge) {
        return new RippleDrawable(ColorStateList.valueOf(0x33729e86),shape(color,radius,edge),null);
    }
    void gap(LinearLayout parent,int height) {
        parent.addView(new View(context),new LinearLayout.LayoutParams(1,dp(height)));
    }
    TextView label(String value,int size,int color,boolean serif) {
        TextView v=new TextView(context);
        v.setText(value);
        v.setTextSize(size);
        v.setTextColor(color);
        v.setTypeface(Typeface.create(serif?"serif":"sans-serif-medium",Typeface.NORMAL));
        return v;
    }
    void enter(View view,int order) {
        if(!ValueAnimator.areAnimatorsEnabled()) return;
        view.setTranslationY(dp(9));
        view.setAlpha(0f);
        view.animate().alpha(1f).translationY(0f).setStartDelay(Math.min(4,order)*30L)
            .setDuration(235).setInterpolator(new PathInterpolator(.2f,.72f,.2f,1f)).start();
    }
    void field(EditText field) {
        android.graphics.drawable.StateListDrawable states=new android.graphics.drawable.StateListDrawable();
        states.addState(new int[]{android.R.attr.state_focused},shape(0xfff0f6ef,12,MOSS));
        states.addState(new int[]{},shape(CREAM,12,LINE));
        field.setBackground(states);
        field.setTextColor(INK);
        field.setMinHeight(dp(48));
        field.setPadding(dp(13),dp(8),dp(13),dp(8));
    }
    void button(Button b,boolean primary) {
        b.setStateListAnimator(null);
        b.setAllCaps(false);
        b.setMinHeight(dp(48));
        b.setTextSize(15);
        b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        b.setBackground(surface(primary?MOSS:CREAM,14,primary?0:LINE));
        b.setTextColor(primary?CREAM:INK);
    }
    LinearLayout panel(LinearLayout parent) {
        LinearLayout panel=new LinearLayout(context);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackground(shape(CREAM,18,LINE));
        parent.addView(panel);
        return panel;
    }
    void row(LinearLayout parent,String name,String detail,String amount,String monogram,Runnable open) {
        if(parent.getChildCount()>0){
            View line=new View(context);
            line.setBackgroundColor(LINE);
            LinearLayout.LayoutParams size=new LinearLayout.LayoutParams(-1,dp(1));
            size.setMargins(dp(16),0,dp(16),0);
            parent.addView(line,size);
        }
        LinearLayout row=new LinearLayout(context);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(12),dp(12),dp(12),dp(12));
        row.setBackground(surface(0x00ffffff,16,0));
        row.setFocusable(true);
        row.setOnClickListener(v->open.run());
        TextView badge=label(monogram,16,MOSS,false);
        badge.setGravity(Gravity.CENTER);
        badge.setBackground(shape(0xffe2ede3,12,0));
        badge.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(badge,new LinearLayout.LayoutParams(dp(36),dp(36)));
        LinearLayout words=new LinearLayout(context);
        words.setOrientation(LinearLayout.VERTICAL);
        words.setPadding(dp(10),0,dp(6),0);
        words.addView(label(name,16,INK,false));
        words.addView(label(detail,12,MUTED,false));
        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
        TextView value=label(amount,16,INK,false);
        value.setMaxWidth(dp(125));
        row.addView(value);
        parent.addView(row);
    }
    static final class WeekChart extends View {
        private final long[] values;
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        private float fraction=1;
        private ValueAnimator animator;
        WeekChart(Context c,long[] data,LocalDate today,NumberFormat currency) {
            super(c);
            values=data.clone();
            StringBuilder description=new StringBuilder("Spending for the past seven days.");
            for(int i=0;i<7;i++) description.append(" ").append(today.minusDays(6-i))
                .append(" ").append(currency.format(BigDecimal.valueOf(values[i],2))).append(".");
            setContentDescription(description);
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
        }
        @Override protected void onAttachedToWindow() {
            super.onAttachedToWindow();
            if(!ValueAnimator.areAnimatorsEnabled()) return;
            animator=ValueAnimator.ofFloat(0,1);
            animator.setDuration(450);
            animator.addUpdateListener(a->{fraction=(float)a.getAnimatedValue();invalidate();});
            animator.start();
        }
        @Override protected void onDetachedFromWindow() {
            if(animator!=null) animator.cancel();
            super.onDetachedFromWindow();
        }
        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float density=getResources().getDisplayMetrics().density;
            float cell=getWidth()/7f, bottom=getHeight()-2*density;
            long max=1;
            for(long value:values)max=Math.max(max,value);
            for(int i=0;i<7;i++){
                float start=i*cell+2*density,end=(i+1)*cell-2*density;
                paint.setColor(0xff38665a);
                canvas.drawRoundRect(start,bottom-2*density,end,bottom,2*density,2*density,paint);
                if(values[i]==0)continue;
                float height=(bottom-3*density)*((float)values[i]/max)*fraction;
                paint.setColor(i==6?GOLD:0xff96c6ab);
                canvas.drawRoundRect(start,bottom-Math.max(height,2*density),end,bottom,4*density,4*density,paint);
            }
        }
    }
}
