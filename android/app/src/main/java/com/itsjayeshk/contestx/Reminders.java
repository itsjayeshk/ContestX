package com.itsjayeshk.contestx;
import android.app.*;
import android.content.*;
import org.json.*;
import java.text.DateFormat;
import java.util.Date;

public class Reminders extends BroadcastReceiver {
 static PendingIntent alarm(Context c,int i){
  return PendingIntent.getBroadcast(c,i,new Intent(c,Reminders.class).setAction("contestx.alert").putExtra("index",i),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
 }
 static synchronized boolean replace(Context c,String value){
  SharedPreferences prefs=c.getSharedPreferences("alerts",0);
  AlarmManager manager=c.getSystemService(AlarmManager.class);
  try{
   JSONArray list=new JSONArray(value);
   if(list.length()>200)return false;
   int old=new JSONArray(prefs.getString("plan","[]")).length();
   for(int i=0;i<old;i++)manager.cancel(alarm(c,i));
   prefs.edit().putString("plan",value).apply();
   for(int i=0;i<list.length();i++){
    long time=list.getJSONObject(i).getLong("time");
    if(time>System.currentTimeMillis())manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time,alarm(c,i));
   }
   return true;
  }catch(Exception e){return false;}
 }
 public void onReceive(Context c,Intent intent){
  String value=c.getSharedPreferences("alerts",0).getString("plan","[]");
  if(!"contestx.alert".equals(intent.getAction())){replace(c,value);return;}
  try{
   int i=intent.getIntExtra("index",-1);
   JSONObject event=new JSONArray(value).getJSONObject(i);
   long now=System.currentTimeMillis(),start=event.getLong("start");
   if(start<=now||event.getLong("time")>now+1000)return;
   NotificationManager nm=c.getSystemService(NotificationManager.class);
   nm.createNotificationChannel(new NotificationChannel("rounds","Contest reminders",NotificationManager.IMPORTANCE_HIGH));
   PendingIntent open=PendingIntent.getActivity(c,0,new Intent(c,Main.class),PendingIntent.FLAG_IMMUTABLE);
   nm.notify(i,new Notification.Builder(c,"rounds").setSmallIcon(R.drawable.bell)
    .setContentTitle(event.getString("name")).setContentText("Starts "+DateFormat.getDateTimeInstance(DateFormat.SHORT,DateFormat.SHORT).format(new Date(start)))
    .setContentIntent(open).setAutoCancel(true).build());
  }catch(Exception ignored){}
 }
}
