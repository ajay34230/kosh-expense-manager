package in.kosh.book;
import android.app.*; import android.content.*; import android.os.*; import org.json.*; import java.time.*; import java.time.temporal.ChronoUnit;
public class Bell extends BroadcastReceiver {
 static android.content.SharedPreferences prefs(Context c){return c.getSharedPreferences("book",0);}
 static PendingIntent alarm(Context c){return PendingIntent.getBroadcast(c,1,new Intent(c,Bell.class).setAction("tick"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
 static void scan(Context c,boolean deliver){
  AlarmManager am=c.getSystemService(AlarmManager.class);am.cancel(alarm(c));long now=System.currentTimeMillis(),next=Long.MAX_VALUE;
  try{JSONArray rules=new JSONObject(prefs(c).getString("state","{}")).optJSONArray("rules");if(rules==null)return;
   for(int k=0;k<rules.length();k++){try{JSONObject r=rules.getJSONObject(k);LocalDate first=LocalDate.parse(r.getString("date"));int lead=r.optInt("lead",2),count=r.optInt("count");LocalDate today=LocalDate.now();int near=(int)ChronoUnit.MONTHS.between(YearMonth.from(first),YearMonth.from(today.plusDays(lead)));int i=Math.max(0,near-1);
    for(;count==0||i<count;i++){LocalDate due=first.plusMonths(i);if(!r.optString("end").isEmpty()&&due.isAfter(LocalDate.parse(r.getString("end"))))break;
     String id=r.getString("id");String key=id+"."+due;if(r.getJSONArray("skip").toString().contains("\""+due+"\""))continue;
     long at=due.minusDays(lead).atTime(LocalTime.parse(r.getString("time"))).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
     if(at>now){next=Math.min(next,at);break;}
     if(deliver&&now-at<86400000&&!prefs(c).getBoolean(key,false)&&!prefs(c).getBoolean(id+"."+i,false)&& (Build.VERSION.SDK_INT<33||c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==0)){
      NotificationManager nm=c.getSystemService(NotificationManager.class);nm.createNotificationChannel(new NotificationChannel("due","Payment reminders",3));
      PendingIntent open=PendingIntent.getActivity(c,0,new Intent(c,Home.class),PendingIntent.FLAG_IMMUTABLE);
      nm.notify(key,1,new Notification.Builder(c,"due").setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle("Kosh • Payment reminder").setContentText("Open your planner for the payment details.").setContentIntent(open).setAutoCancel(true).build());prefs(c).edit().putBoolean(key,true).apply();}
    }
   }catch(JSONException | DateTimeException ex){android.util.Log.w("Kosh","Skipping an invalid reminder");}}
   if(next<Long.MAX_VALUE)am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm(c));
  }catch(Exception e){android.util.Log.w("Kosh","Schedule validation failed");}
 }
 public void onReceive(Context c,Intent i){scan(c,true);}
}
