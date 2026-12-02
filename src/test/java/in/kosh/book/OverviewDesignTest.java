package in.kosh.book;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.time.LocalDate;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowAlertDialog;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34, qualifiers="w393dp-h852dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class OverviewDesignTest {
    private TextView find(View view,String text) {
        if(view instanceof TextView && text.contentEquals(((TextView)view).getText())) return (TextView)view;
        if(view instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++){
                TextView found=find(group.getChildAt(i),text);
                if(found!=null) return found;
            }
        }
        return null;
    }

    private void capture(View root,String name) throws Exception {
        int width=393,height=852;
        root.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));
        root.layout(0,0,width,height);
        Bitmap bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        root.draw(new Canvas(bitmap));
        File target=new File("build/ui-previews",name+".png");
        target.getParentFile().mkdirs();
        try(FileOutputStream output=new FileOutputStream(target)){
            assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,output));
        }
    }

    @Test public void sampleLedgerAndNavigation() throws Exception {
        LocalDate day=LocalDate.now();
        try(LedgerStore store=new LedgerStore(RuntimeEnvironment.getApplication())){
            store.save(0,day.toString(),"Market groceries","845","Local market","Home","");
            store.save(0,day.minusDays(2).toString(),"Dinner delivery","420","Restaurant","Family","");
            store.save(0,day.minusDays(4).toString(),"Metro fare","60","","Myself","");
        }
        android.provider.Settings.Global.putFloat(RuntimeEnvironment.getApplication().getContentResolver(),
            android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,0);
        ActivityController<NativeHome> controller=Robolectric.buildActivity(NativeHome.class).setup();
        NativeHome home=controller.get();
        View root=home.findViewById(android.R.id.content);
        assertNotNull(find(root,"Market groceries"));
        capture(root,"overview");
        find(root,"＋  Add expense").performClick();
        AlertDialog editor=ShadowAlertDialog.getLatestAlertDialog();
        assertTrue(editor.isShowing());
        editor.dismiss();
        find(root,"Accounts").performClick();
        assertNotNull(find(root,"Add account"));
        capture(root,"accounts");
        find(root,"Tools").performClick();
        assertNotNull(find(root,"Preview ledger"));
        home.onBackPressed();
        assertNotNull(find(root,"Expense history"));
        controller.pause().stop().destroy();
    }
}
