package com.cryptoradar.ai;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.IBinder;
import android.view.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;

public class TickerOverlayService extends Service {
  public static final String START="com.cryptoradar.ai.START_OVERLAY", STOP="com.cryptoradar.ai.STOP_OVERLAY";
  private WindowManager wm; private LinearLayout panel; private WindowManager.LayoutParams params;
  @Override public void onCreate(){super.onCreate();wm=(WindowManager)getSystemService(WINDOW_SERVICE);createChannel();}
  private void createChannel(){if(Build.VERSION.SDK_INT>=26){NotificationChannel c=new NotificationChannel("radar_overlay","Crypto Radar ticker",NotificationManager.IMPORTANCE_LOW);((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);}}
  @Override public int onStartCommand(Intent intent,int flags,int id){
    if(intent!=null && STOP.equals(intent.getAction())){removePanel();stopForeground(true);stopSelf();return START_NOT_STICKY;}
    if(Build.VERSION.SDK_INT>=26){
      Intent stop=new Intent(this,TickerOverlayService.class);stop.setAction(STOP);
      PendingIntent pi=PendingIntent.getService(this,4108,stop,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
      Notification n=new Notification.Builder(this,"radar_overlay").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Crypto Radar AI").setContentText("نمایشگر شناور قیمت فعال است").addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"بستن نمایشگر",pi).build()).build();
      startForeground(4107,n);
    }
    String data=intent==null?"[]":intent.getStringExtra("items");showPanel(data==null?"[]":data);return START_STICKY;
  }
  private void showPanel(String raw){
    if(panel==null){
      panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(14,12,14,12);panel.setBackgroundColor(0xF21A2638);
      TextView title=new TextView(this);title.setText("◈ CRYPTO RADAR   ·   LIVE");title.setTextColor(0xFF66E2BC);title.setTextSize(11);title.setPadding(2,0,2,9);title.setTypeface(null,1);panel.addView(title);
      TextView close=new TextView(this);close.setText("×");close.setTextColor(0xFFFF7887);close.setTextSize(20);close.setGravity(Gravity.CENTER);close.setOnClickListener(v->{removePanel();stopForeground(true);stopSelf();});panel.addView(close,new LinearLayout.LayoutParams(-1,34));
      params=new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,Build.VERSION.SDK_INT>=26?WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY:WindowManager.LayoutParams.TYPE_PHONE,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT);
      params.gravity=Gravity.TOP|Gravity.END;params.x=18;params.y=140;
      panel.setOnTouchListener(new View.OnTouchListener(){int sx,sy;float tx,ty;public boolean onTouch(View v,MotionEvent e){if(e.getAction()==0){sx=(int)e.getRawX();sy=(int)e.getRawY();tx=params.x;ty=params.y;return true;}if(e.getAction()==2){params.x=(int)(tx+e.getRawX()-sx);params.y=(int)(ty+e.getRawY()-sy);wm.updateViewLayout(panel,params);return true;}return true;}});
      wm.addView(panel,params);
    }
    while(panel.getChildCount()>2)panel.removeViewAt(2);
    try{JSONArray a=new JSONArray(raw);int count=Math.min(10,a.length());for(int x=0;x<count;x++){
      JSONObject o=a.getJSONObject(x);String change=o.optString("change","0");double d=0;try{d=Double.parseDouble(change);}catch(Exception ignored){}
      LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(2,4,2,4);
      TextView sym=new TextView(this);sym.setText(o.optString("symbol"));sym.setTextColor(Color.WHITE);sym.setTextSize(12);sym.setTypeface(null,1);
      TextView price=new TextView(this);price.setText("$"+o.optString("price","—"));price.setTextColor(0xFFDCE6F4);price.setTextSize(11);price.setGravity(Gravity.END);
      TextView pct=new TextView(this);pct.setText((d>=0?"+":"")+change+"%");pct.setTextColor(d>=0?0xFF42D6A4:0xFFFF7184);pct.setTextSize(11);pct.setGravity(Gravity.END);pct.setPadding(10,0,0,0);
      row.addView(sym,new LinearLayout.LayoutParams(0,-2,1));row.addView(price);row.addView(pct);panel.addView(row);
    }}catch(Exception ignored){}
  }
  private void removePanel(){if(panel!=null){try{wm.removeView(panel);}catch(Exception ignored){}panel=null;}}
  @Override public void onDestroy(){removePanel();super.onDestroy();}
  @Override public IBinder onBind(Intent i){return null;}
}
