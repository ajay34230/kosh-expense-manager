package in.kosh.book;
import android.app.*;import android.os.*;import android.content.*;import android.view.*;import android.webkit.*;import android.print.*;import java.io.*;import java.nio.charset.StandardCharsets;
public class Home extends Activity{
 WebView web;String pending="";
 public void onCreate(Bundle b){super.onCreate(b);web=new WebView(this);setContentView(web);web.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});web.setBackgroundColor(0xff123f39);getWindow().setStatusBarColor(0xff123f39);web.getSettings().setJavaScriptEnabled(true);web.getSettings().setAllowContentAccess(false);web.getSettings().setAllowFileAccessFromFileURLs(false);web.setWebViewClient(new WebViewClient(){public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}});web.addJavascriptInterface(new Bridge(),"Device");web.loadUrl("file:///android_asset/index.html");Bell.scan(this,true);}
 public void onBackPressed(){web.evaluateJavascript("back()",v->{if("false".equals(v))super.onBackPressed();});}
 public class Bridge{
 @JavascriptInterface public String read(){return Bell.prefs(Home.this).getString("state","");}
 @JavascriptInterface public boolean save(String s){boolean ok=Bell.prefs(Home.this).edit().putString("state",s).commit();if(ok)Bell.scan(Home.this,false);return ok;}
 @JavascriptInterface public boolean alertsEnabled(){return getSystemService(NotificationManager.class).areNotificationsEnabled();}
 @JavascriptInterface public void permission(){runOnUiThread(()->{if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},5);});}
 @JavascriptInterface public void printPage(){runOnUiThread(()->getSystemService(PrintManager.class).print("Kosh report",web.createPrintDocumentAdapter("Kosh report"),null));}
 @JavascriptInterface public void exportFile(String name,String data){runOnUiThread(()->{pending=data;startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(name.endsWith(".csv")?"text/csv":"application/json").putExtra(Intent.EXTRA_TITLE,name),10);});}
 @JavascriptInterface public void restore(){runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"),11));}
 }
 protected void onActivityResult(int req,int result,Intent data){super.onActivityResult(req,result,data);if(result!=RESULT_OK||data==null){if(req==10)pending="";return;}try{if(req==10){if(pending.isEmpty())throw new IOException("Export interrupted");try(OutputStream o=getContentResolver().openOutputStream(data.getData(),"wt")){o.write(pending.getBytes(StandardCharsets.UTF_8));}pending="";}if(req==11){try(InputStream in=getContentResolver().openInputStream(data.getData());ByteArrayOutputStream buf=new ByteArrayOutputStream()){byte[] a=new byte[8192];int n;while((n=in.read(a))!=-1){buf.write(a,0,n);if(buf.size()>8000000)throw new IOException();}web.evaluateJavascript("restoreData("+org.json.JSONObject.quote(buf.toString("UTF-8"))+")",null);}}}catch(Exception e){android.widget.Toast.makeText(this,"File operation failed",0).show();}}
}
