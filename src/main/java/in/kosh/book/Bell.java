package in.kosh.book;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

/**
 * Payment-reminder alarms.
 *
 * Reads the reminder rules saved by the web UI, posts a notification when an
 * alert time has arrived, and schedules one inexact alarm for the next alert.
 * Also re-runs after reboot, time/zone changes and app updates.
 *
 * IMPORTANT: due-date maths must match assets/js/schedule.js
 * (weekly / monthly / yearly, month-end clamping, skip + paid dates).
 */
public class Bell extends BroadcastReceiver {

    private static final String TAG = "Kosh";
    private static final String CHANNEL = "due";
    private static final long ONE_DAY_MS = 86_400_000L;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("book", Context.MODE_PRIVATE);
    }

    private static PendingIntent alarmIntent(Context c) {
        Intent tick = new Intent(c, Bell.class).setAction("tick");
        return PendingIntent.getBroadcast(c, 1, tick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** The i-th due date. plusMonths/plusYears clamp to month end, same as the JS. */
    static LocalDate dueAt(LocalDate first, String every, int i) {
        switch (every) {
            case "week": return first.plusWeeks(i);
            case "year": return first.plusYears(i);
            default:     return first.plusMonths(i);
        }
    }

    /** A safe index to start searching from so we don't walk years of history. */
    static int startIndex(LocalDate first, String every, LocalDate target) {
        long n;
        if ("week".equals(every)) {
            n = ChronoUnit.WEEKS.between(first, target);
        } else {
            long months = ChronoUnit.MONTHS.between(YearMonth.from(first), YearMonth.from(target));
            n = "year".equals(every) ? months / 12 : months;
        }
        return (int) Math.max(0, n - 1);
    }

    private static boolean listed(JSONArray dates, LocalDate d) {
        if (dates == null) return false;
        String s = d.toString();
        for (int i = 0; i < dates.length(); i++) if (s.equals(dates.optString(i))) return true;
        return false;
    }

    /**
     * Check every rule. If deliver is true, post notifications that are due
     * (up to one day late). Always schedule the next alarm.
     */
    static void scan(Context c, boolean deliver) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        alarms.cancel(alarmIntent(c));
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;

        try {
            JSONObject state = new JSONObject(prefs(c).getString("state", "{}"));
            next = Math.min(next, backupReminder(c, state.optJSONObject("settings"), now, deliver));
            JSONArray rules = state.optJSONArray("rules");

            for (int k = 0; rules != null && k < rules.length(); k++) {
                JSONObject r = rules.getJSONObject(k);
                LocalDate first = LocalDate.parse(r.getString("date"));
                String every = r.optString("every", "month");
                String end = r.optString("end");
                int count = r.optInt("count");
                LocalTime time = LocalTime.parse(r.getString("time"));
                JSONArray skip = r.optJSONArray("skip"), paid = r.optJSONArray("paid");

                // Several alerts per reminder: leads = [7, 2, 0] days before (old rules: single "lead")
                JSONArray leads = r.optJSONArray("leads");
                if (leads == null || leads.length() == 0) leads = new JSONArray().put(r.optInt("lead", 2));

                for (int L = 0; L < leads.length(); L++) {
                    int lead = leads.optInt(L, 2);
                    int i = startIndex(first, every, LocalDate.now().plusDays(lead));
                    for (; count == 0 || i < count; i++) {
                        LocalDate due = dueAt(first, every, i);
                        if (!end.isEmpty() && due.isAfter(LocalDate.parse(end))) break;
                        if (listed(skip, due) || listed(paid, due)) continue;

                        long at = due.minusDays(lead).atTime(time).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
                        if (at > now) { next = Math.min(next, at); break; }

                        String key = r.getString("id") + "." + i + "." + lead;
                        if (deliver && now - at < ONE_DAY_MS && !prefs(c).getBoolean(key, false) && canNotify(c)) {
                            String when = lead == 0 ? "A payment is due today." : "A payment is due in " + lead + (lead == 1 ? " day." : " days.");
                            notifyUser(c, key, "Kosh • Payment reminder", when + " Open your planner for details.");
                            prefs(c).edit().putBoolean(key, true).apply();
                        }
                    }
                }
            }
            if (next < Long.MAX_VALUE) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarmIntent(c));
        } catch (Exception e) {
            Log.w(TAG, "Schedule validation failed", e);
        }
    }

    private static boolean canNotify(Context c) {
        return Build.VERSION.SDK_INT < 33
            || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * "Time to back up" reminder. settings.backupEvery is off/daily/weekly;
     * lastBackup and backupFrom are epoch milliseconds. Repeats once a day
     * while a backup is overdue. Returns the time of the next check.
     */
    private static long backupReminder(Context c, JSONObject settings, long now, boolean deliver) {
        if (settings == null) return Long.MAX_VALUE;
        String every = settings.optString("backupEvery", "off");
        if ("off".equals(every)) return Long.MAX_VALUE;
        long gap = "daily".equals(every) ? ONE_DAY_MS : 7 * ONE_DAY_MS;
        long due = Math.max(settings.optLong("lastBackup"), settings.optLong("backupFrom")) + gap;
        if (due > now) return due;
        long day = (now - due) / ONE_DAY_MS;
        String key = "backup." + due + "." + day;
        if (deliver && !prefs(c).getBoolean(key, false) && canNotify(c)) {
            notifyUser(c, key, "Kosh • Time to back up", "Open Kosh to save a backup to Google Drive.");
            prefs(c).edit().putBoolean(key, true).apply();
        }
        return due + (day + 1) * ONE_DAY_MS;
    }

    /** Privacy-preserving notification: no amounts or names on the lock screen. */
    private static void notifyUser(Context c, String key, String title, String text) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, Home.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(text)
            .setColor(0xff16594b)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build();
        nm.notify(key, 1, n);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        scan(c, true);
    }
}
