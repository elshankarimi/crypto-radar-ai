package com.cryptoradar.ai;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.IBinder;
import android.view.*;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

public class TickerOverlayService extends Service {
  public static final String START="com.cryptoradar.ai.START_OVERLAY", STOP="com.cryptoradar.ai.STOP_OVERLAY";
  private WindowManager wm; private View panel;
  @Override public void onCreate(){super.onCreate();wm=(WindowManager)getSystemService(WINDOW_SERVICE);createChannel();}
  private void createChannel(){if(Build.VERSION.SDK_INT>=26){NotificationChannel c=new NotificationChannel("radar_overlay","Crypto Radar ticker",NotificationManager.IMPORTANCE_LOW);((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);}}
  @Override public int onStartCommand(Intent intent,int flags,int id){
    if(intent!=null && STOP.equals(intent.getAction())){removePanel();stopForeground(true);stopSelf();return START_NOT_STICKY;}
    if(Build.VERSION.SDK_INT>=26){Notification n=new Notification.Builder(this,"radar_overlay").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Crypto Radar AI").setContentText("نمایشگر شناور قیمت فعال است").build();startForeground(4107,n);}
    String data=intent==null?"[]":intent.getStringExtra("items");showPanel(data==null?"[]":data);return START_STICKY;
  }
  private void showPanel(String raw){
    removePanel(); TextView t=new TextView(this); t.setTextColor(Color.WHITE);t.setTextSize(12);t.setPadding(18,14,18,14);t.setBackgroundColor(0xEE101827);
    StringBuilder b=new StringBuilder("CRYPTO RADAR\n");try{JSONArray a=new JSONArray(raw);int count=Math.min(20,a.length());for(int x=0;x<count;x++){JSONObject o=a.getJSONObject(x);b.append(o.optString("symbol")).append("  $").append(o.optString("price","—")).append("  ").append(o.optString("change","—")).append("%\n");}}catch(Exception ignored){}
    t.setText(b.toString());t.setOnTouchListener(new View.OnTouchListener(){int sx,sy;float tx,ty;public boolean onTouch(View v,android.view.MotionEvent e){if(e.getAction()==0){sx=(int)e.getRawX();sy=(int)e.getRawY();tx=params.x;ty=params.y;return true;}if(e.getAction()==2){params.x=(int)(tx+e.getRawX()-sx);params.y=(int)(ty+e.getRawY()-sy);wm.updateViewLayout(panel,params);return true;}return true;}});
    params=new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,Build.VERSION.SDK_INT>=26?WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY:WindowManager.LayoutParams.TYPE_PHONE,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT);
    params.gravity=Gravity.TOP|Gravity.END;params.x=18;params.y=140;panel=t;wm.addView(panel,params);
  }
  private WindowManager.LayoutParams params;
  private void removePanel(){if(panel!=null){try{wm.removeView(panel);}catch(Exception ignored){}panel=null;}}
  @Override public void onDestroy(){removePanel();super.onDestroy();}
  @Override public IBinder onBind(Intent i){return null;}
}