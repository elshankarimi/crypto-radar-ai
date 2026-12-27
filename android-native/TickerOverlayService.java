package com.cryptoradar.ai;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Base64;
import android.os.SystemClock;
import android.view.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.zip.GZIPInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

public class TickerOverlayService extends Service {
  public static final String START="com.cryptoradar.ai.START_OVERLAY", STOP="com.cryptoradar.ai.STOP_OVERLAY";
  private static final String WORKER="https://crypto-radar-alerts.love-elshan.workers.dev";
  private static final long REFRESH_MS=60_000L;
  private static final int RESTART_REQUEST_CODE=4109;
  private WindowManager wm;
  private LinearLayout panel;
  private LinearLayout rowsContainer;
  private PulseLineView pulseLine;
  private volatile long lastLiveDataAt=0L;
  private WindowManager.LayoutParams params;
  private View closeButton;
  private final View.OnTouchListener dragTouchListener=new View.OnTouchListener(){
    private int startX,startY,originX,originY;private boolean moved;
    @Override public boolean onTouch(View view,MotionEvent event){
      if(params==null||wm==null||panel==null)return false;
      switch(event.getActionMasked()){
        case MotionEvent.ACTION_DOWN:startX=(int)event.getRawX();startY=(int)event.getRawY();originX=params.x;originY=params.y;moved=false;return true;
        case MotionEvent.ACTION_MOVE:int dx=(int)event.getRawX()-startX,dy=(int)event.getRawY()-startY;if(Math.abs(dx)>5||Math.abs(dy)>5)moved=true;if(moved){params.x=originX-dx;params.y=originY+dy;try{wm.updateViewLayout(panel,params);}catch(RuntimeException ignored){}}return true;
        case MotionEvent.ACTION_UP:if(view==closeButton&&!moved)stopByUser();return true;
        case MotionEvent.ACTION_CANCEL:return true;
        default:return true;
      }
    }
  };
  private final Handler handler=new Handler(Looper.getMainLooper());
  private ExecutorService io;
  private PowerManager.WakeLock cpuWakeLock;
  private final Runnable wakeLockRenewal=new Runnable(){@Override public void run(){renewCpuWakeLock();handler.postDelayed(this,8*60_000L);}};
  private final List<JSONObject> items=new ArrayList<>();
  private boolean refreshLoopStarted=false;
  private boolean foregroundStarted=false;
  private volatile boolean serviceDestroyed=false;
  private final Map<String,TextView> priceViews=new HashMap<>();
  private final Map<String,TextView> changeViews=new HashMap<>();
  private final Map<String,Long> kcexLiveUpdatesAt=new HashMap<>();
  private OkHttpClient rareSocketClient;
  private volatile WebSocket rareSocket;
  private volatile boolean rareSocketConnecting=false;
  private volatile long rareSocketLastUpdateAt=0;
  private int rareReconnectDelayMs=1000;
  private final Runnable rareReconnectTask=()->connectRareSocket();
  private int overlayOpacity=86;
  private float overlayScale=1.0f;
  private int overlayWidth=250;
  private TextView sourceButton;
  private PopupWindow sourcePopup;
  private volatile String selectedSource="AUTO";
  private volatile long lastSourceScanAt=0;
  private volatile boolean sourceScanCompleted=false;
  private final java.util.Set<String> availableSources=java.util.Collections.synchronizedSet(new java.util.LinkedHashSet<String>());
  private static final String[] SPOT_SOURCES={"KCEX","Binance","Coinbase","Bybit","CoinGecko","CoinGlass","KuCoin","Tabdeal","Nobitex","CoinPaprika","Wallex","Bitpin","CoinMarketCap"};
  private final class PulseLineView extends View {
    private final Paint linePaint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glowPaint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path waveform=new Path();
    PulseLineView(Context context){super(context);linePaint.setStyle(Paint.Style.STROKE);linePaint.setStrokeCap(Paint.Cap.ROUND);linePaint.setStrokeJoin(Paint.Join.ROUND);linePaint.setStrokeWidth(dp(1.8f));glowPaint.setStyle(Paint.Style.STROKE);glowPaint.setStrokeCap(Paint.Cap.ROUND);glowPaint.setStrokeJoin(Paint.Join.ROUND);glowPaint.setStrokeWidth(dp(5f));}
    @Override protected void onDraw(Canvas canvas){
      super.onDraw(canvas);
      float width=getWidth(),height=getHeight();if(width<=0||height<=0)return;
      boolean live=lastLiveDataAt>0&&System.currentTimeMillis()-lastLiveDataAt<=REFRESH_MS*2;
      int color=live?0xFF55DDF7:0xFFFF4B5D;
      linePaint.setColor(color);glowPaint.setColor(color);glowPaint.setAlpha(58);
      float baseline=height*.52f,amplitude=Math.max(dp(3),height*.34f),period=dp(29);
      float phase=(SystemClock.uptimeMillis()%1500L)/1500f*period;
      waveform.reset();
      for(float x=0;x<=width+2;x+=dp(1.5f)){
        float p=((x+phase)%period)/period,y=baseline;
        if(p>=.29f&&p<.37f)y=baseline-amplitude*((p-.29f)/.08f);
        else if(p>=.37f&&p<.44f)y=baseline+amplitude*.78f*((p-.37f)/.07f);
        else if(p>=.44f&&p<.54f)y=baseline-amplitude*.13f*(1f-(p-.44f)/.10f);
        if(x==0)waveform.moveTo(x,y);else waveform.lineTo(x,y);
      }
      canvas.drawPath(waveform,glowPaint);canvas.drawPath(waveform,linePaint);
      postInvalidateDelayed(55L);
    }
  }

  private int overlayColorIndex=0;
  private static final int[][] OVERLAY_GRADIENTS={{0xFF0B1220,0xFF1D3553},{0xFF071F20,0xFF104B43},{0xFF17132B,0xFF39265D},{0xFF111827,0xFF263449},{0xFF2A101C,0xFF54253A},{0xFF082432,0xFF13546A},{0xFF2A1D0B,0xFF59401A},{0xFF2B1422,0xFF66314C},{0xFF0D1D3A,0xFF234A83},{0xFF092C2A,0xFF176B63},{0xFF161E2C,0xFF3A485D},{0xFF23142D,0xFF56356C}};
  private int[] overlayGradient(){return OVERLAY_GRADIENTS[Math.floorMod(overlayColorIndex,OVERLAY_GRADIENTS.length)];}
  private int overlayBackgroundColor(){return overlayGradient()[0];}
  private void applyOverlayBackground(){if(panel!=null){int[] colors=overlayGradient();int alpha=Math.max(0,Math.min(255,overlayOpacity*255/100));GradientDrawable background=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{Color.argb(alpha,Color.red(colors[0]),Color.green(colors[0]),Color.blue(colors[0])),Color.argb(alpha,Color.red(colors[1]),Color.green(colors[1]),Color.blue(colors[1]))});background.setCornerRadius(dp(15));background.setStroke(dp(1),Color.argb(Math.min(190,alpha),120,180,210));panel.setBackground(background);panel.setElevation(dp(10));panel.setClipToOutline(true);}}
  private void cycleOverlayColor(){
    overlayColorIndex=(overlayColorIndex+1)%OVERLAY_GRADIENTS.length;
    getSharedPreferences("radar_overlay",MODE_PRIVATE).edit().putInt("colorIndex",overlayColorIndex).apply();
    applyOverlayBackground();
  }
  private final Runnable refreshTask=new Runnable(){@Override public void run(){refreshQuotes();handler.postDelayed(this,REFRESH_MS);}};

  @Override public void onCreate(){
    super.onCreate();
    wm=(WindowManager)getSystemService(WINDOW_SERVICE);
    io=Executors.newFixedThreadPool(4);
    renewCpuWakeLock();
    handler.postDelayed(wakeLockRenewal,8*60_000L);
    createChannel();
  }

  private void renewCpuWakeLock(){
    try{
      PowerManager manager=(PowerManager)getSystemService(POWER_SERVICE);
      if(manager==null)return;
      if(cpuWakeLock==null)cpuWakeLock=manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"CryptoRadarAI:OverlayRefresh");
      if(!cpuWakeLock.isHeld())cpuWakeLock.acquire(10*60_000L);
      else {cpuWakeLock.release();cpuWakeLock.acquire(10*60_000L);}
    }catch(RuntimeException error){android.util.Log.w("CryptoRadarOverlay","Could not renew CPU wake lock",error);}
  }

  private void createChannel(){
    if(Build.VERSION.SDK_INT>=26){
      NotificationChannel c=new NotificationChannel("radar_overlay_silent_v2","Crypto Radar ticker",NotificationManager.IMPORTANCE_MIN);
      ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);
    }
  }

  private static PendingIntent restartPendingIntent(Context context){
    Intent restart=new Intent(context,TickerOverlayService.class);
    restart.setAction(START);
    int flags=PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE;
    return Build.VERSION.SDK_INT>=26?PendingIntent.getForegroundService(context,RESTART_REQUEST_CODE,restart,flags):PendingIntent.getService(context,RESTART_REQUEST_CODE,restart,flags);
  }

  public static void cancelScheduledRestart(Context context){
    AlarmManager alarm=(AlarmManager)context.getSystemService(ALARM_SERVICE);
    PendingIntent pending=restartPendingIntent(context);
    if(alarm!=null)alarm.cancel(pending);
    pending.cancel();
  }

  private void scheduleRestart(){
    if(!getSharedPreferences("radar_overlay",MODE_PRIVATE).getBoolean("enabled",false))return;
    AlarmManager alarm=(AlarmManager)getSystemService(ALARM_SERVICE);
    if(alarm==null)return;
    PendingIntent pending=restartPendingIntent(this);
    long triggerAt=System.currentTimeMillis()+15_000L;
    if(Build.VERSION.SDK_INT>=23)alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,triggerAt,pending);
    else alarm.set(AlarmManager.RTC_WAKEUP,triggerAt,pending);
  }

  private void stopByUser(){
    getSharedPreferences("radar_overlay",MODE_PRIVATE).edit().putBoolean("enabled",false).commit();
    cancelScheduledRestart(this);
    handler.removeCallbacks(refreshTask);
    handler.removeCallbacks(wakeLockRenewal);
    removePanel();
    stopForeground(true);
    stopSelf();
  }

  @Override public int onStartCommand(Intent intent,int flags,int id){
    if(intent!=null && STOP.equals(intent.getAction())){
      stopByUser();
      return START_NOT_STICKY;
    }
    android.content.SharedPreferences prefs=getSharedPreferences("radar_overlay",MODE_PRIVATE);
    if(intent==null&&!prefs.getBoolean("enabled",false)){stopSelf();return START_NOT_STICKY;}
    serviceDestroyed=false;
    prefs.edit().putBoolean("enabled",true).apply();
    cancelScheduledRestart(this);
    if(Build.VERSION.SDK_INT>=26&&!foregroundStarted){
      Intent stop=new Intent(this,TickerOverlayService.class);stop.setAction(STOP);
      PendingIntent pi=PendingIntent.getService(this,4108,stop,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
      Notification n=new Notification.Builder(this,"radar_overlay_silent_v2")
        .setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("Crypto Radar AI")
        .setContentText("نمایشگر شناور فعال است")
        .setOnlyAlertOnce(true).setOngoing(true).setShowWhen(false)
        .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"بستن نمایشگر",pi).build()).build();
      startForeground(4107,n);
      foregroundStarted=true;
    }
    String data=intent==null?null:intent.getStringExtra("items");
    String settingsRaw=intent==null?null:intent.getStringExtra("settings");
    if(settingsRaw!=null){try{JSONObject settings=new JSONObject(settingsRaw);overlayOpacity=Math.max(45,Math.min(100,settings.optInt("opacity",86)));overlayScale=Math.max(.8f,Math.min(1.2f,(float)settings.optDouble("scale",1.0)));overlayWidth=Math.max(100,Math.min(360,settings.optInt("width",250)));overlayColorIndex=Math.floorMod(settings.optInt("colorIndex",0),OVERLAY_GRADIENTS.length);getSharedPreferences("radar_overlay",MODE_PRIVATE).edit().putInt("opacity",overlayOpacity).putFloat("scale",overlayScale).putInt("width",overlayWidth).putInt("colorIndex",overlayColorIndex).apply();}catch(Exception ignored){}}else{overlayOpacity=getSharedPreferences("radar_overlay",MODE_PRIVATE).getInt("opacity",86);overlayScale=getSharedPreferences("radar_overlay",MODE_PRIVATE).getFloat("scale",1.0f);overlayWidth=getSharedPreferences("radar_overlay",MODE_PRIVATE).getInt("width",250);}
    overlayColorIndex=getSharedPreferences("radar_overlay",MODE_PRIVATE).getInt("colorIndex",0);
    selectedSource=getSharedPreferences("radar_overlay",MODE_PRIVATE).getString("priceSource","AUTO");
    if(!"AUTO".equals(selectedSource)&&!java.util.Arrays.asList(SPOT_SOURCES).contains(selectedSource))selectedSource="AUTO";
    if(data!=null)setItems(data);else if(items.isEmpty())loadSavedItems();
    showPanel();
    ensureRareSocket();
    refreshLoopStarted=true;
    handler.removeCallbacks(refreshTask);
    handler.postDelayed(refreshTask,500);
    return START_STICKY;
  }

  private void setItems(String raw){
    try{
      if(raw==null||raw.length()>16000)return;
      closeRareSocket();
      synchronized(availableSources){availableSources.clear();}
      sourceScanCompleted=false;lastSourceScanAt=0;
      JSONArray array=new JSONArray(raw);
      synchronized(items){
        items.clear();
        synchronized(kcexLiveUpdatesAt){kcexLiveUpdatesAt.clear();}
        for(int i=0;i<Math.min(8,array.length());i++){
          JSONObject source=array.getJSONObject(i);
          String symbol=source.optString("symbol","");
          String kind=source.optString("kind","").toLowerCase(Locale.ROOT);
          String price=source.optString("price","—");
          String change=source.optString("change","0");
          if(!symbol.matches("[A-Za-z0-9._-]{1,24}")||!("cex".equals(kind)||"dex".equals(kind))||price.length()>32||change.length()>16)continue;
          JSONObject safe=new JSONObject();
          safe.put("id",source.optString("id","").replaceAll("[^A-Za-z0-9:._-]","").substring(0,Math.min(160,source.optString("id","").replaceAll("[^A-Za-z0-9:._-]","").length())));
          String name=source.optString("name",symbol);
          safe.put("symbol",symbol);safe.put("name",name.substring(0,Math.min(80,name.length())));safe.put("kind",kind);safe.put("price",price);safe.put("change",change);safe.put("exchange",source.optString("exchange",""));safe.put("changeNegative",source.optBoolean("changeNegative",change.startsWith("-")));
          safe.put("updatedAt",Math.max(0,source.optLong("updatedAt",0)));
          if("dex".equals(kind)){
            String chain=source.optString("chain",""),address=source.optString("address","");
            if(!chain.matches("[A-Za-z0-9._-]{1,40}")||!address.matches("[A-Za-z0-9:_-]{1,128}"))continue;
            safe.put("chain",chain);safe.put("address",address);
          }
          items.add(safe);
        }
      }
      persistItems();
    }catch(Exception ignored){}
  }

  private void loadSavedItems(){
    String raw=getSharedPreferences("radar_overlay",MODE_PRIVATE).getString("items","[]");
    setItems(raw);
  }

  private void showPanel(){
    try { showPanelInternal(); }
    catch (RuntimeException error) {
      android.util.Log.e("CryptoRadarOverlay","Overlay rendering failed",error);
      getSharedPreferences("radar_overlay",MODE_PRIVATE).edit().putBoolean("enabled",false).apply();
      cancelScheduledRestart(this);
      removePanel();
      handler.removeCallbacks(refreshTask);
      stopForeground(true);
      stopSelf();
    }
  }

  private void showPanelInternal(){
    if(wm==null)wm=(WindowManager)getSystemService(WINDOW_SERVICE);
    if(wm==null)throw new IllegalStateException("Window manager unavailable");
    if(panel==null){
      panel=new LinearLayout(this);
      panel.setOrientation(LinearLayout.VERTICAL);
      int sidePadding=dp(Math.max(4,Math.min(12,overlayWidth/20f))*overlayScale);
      panel.setPadding(sidePadding,dp(6*overlayScale),sidePadding,dp(6*overlayScale));
      applyOverlayBackground();
      LinearLayout header=new LinearLayout(this);
      header.setOrientation(LinearLayout.HORIZONTAL);
      header.setGravity(Gravity.CENTER_VERTICAL);
      TextView title=new TextView(this);
      title.setText("RADAR");
      title.setTextColor(0xFF66E2BC);
      title.setTextSize(10*overlayScale);
      title.setPadding(2,0,2,0);
      title.setTypeface(null,0);
      title.setSingleLine(true);
      title.setEllipsize(android.text.TextUtils.TruncateAt.END);
      title.setIncludeFontPadding(false);
      header.addView(title,new LinearLayout.LayoutParams(-2,-2));
      sourceButton=new TextView(this);
      sourceButton.setTextColor(0xFF8DEBFF);
      sourceButton.setTextSize(9*overlayScale);
      sourceButton.setTypeface(android.graphics.Typeface.create("sans-serif-medium",android.graphics.Typeface.BOLD));
      sourceButton.setGravity(Gravity.CENTER);
      sourceButton.setSingleLine(true);
      sourceButton.setPadding(dp(8),dp(6),dp(8),dp(6));
      sourceButton.setBackground(makeSourceChipBackground());
      sourceButton.setContentDescription("انتخاب منبع قیمت اسپات");
      sourceButton.setOnClickListener(v->showSourceMenu());
      header.addView(sourceButton,new LinearLayout.LayoutParams(0,-2,1));
      pulseLine=new PulseLineView(this);
      header.addView(pulseLine,new LinearLayout.LayoutParams(dp(pulseWidthDp()*overlayScale),dp(18*overlayScale)));
      TextView close=new TextView(this);
      close.setText("×");
      close.setTextColor(0xFFFF7887);
      close.setTextSize(20*overlayScale);
      close.setGravity(Gravity.CENTER);
      close.setContentDescription("بستن نمایشگر شناور");
      closeButton=close;
      close.setOnTouchListener(dragTouchListener);
      header.addView(close,new LinearLayout.LayoutParams(dp(30*overlayScale),dp(30*overlayScale)));
      panel.addView(header,new LinearLayout.LayoutParams(-1,-2));
      rowsContainer=new LinearLayout(this);
      rowsContainer.setOrientation(LinearLayout.VERTICAL);
      panel.addView(rowsContainer,new LinearLayout.LayoutParams(-1,-2));
      params=new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,Build.VERSION.SDK_INT>=26?WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY:WindowManager.LayoutParams.TYPE_PHONE,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT);
      params.gravity=Gravity.TOP|Gravity.END;
      params.x=18;
      params.y=140;
      params.width=dp(overlayWidth*overlayScale);
      panel.setOnTouchListener(dragTouchListener);header.setOnTouchListener(dragTouchListener);title.setOnTouchListener(dragTouchListener);pulseLine.setOnTouchListener(dragTouchListener);rowsContainer.setOnTouchListener(dragTouchListener);
      try{wm.addView(panel,params);}catch(RuntimeException error){panel=null;rowsContainer=null;throw error;}
    }
    applyOverlayBackground();
    int sidePadding=dp(Math.max(4,Math.min(12,overlayWidth/20f))*overlayScale);
    panel.setPadding(sidePadding,dp(6*overlayScale),sidePadding,dp(6*overlayScale));
    params.width=dp(overlayWidth*overlayScale);
    TextView title=(TextView)((LinearLayout)panel.getChildAt(0)).getChildAt(0);
    title.setText("RADAR");
    title.setTextSize(10*overlayScale);
    sourceButton=(TextView)((LinearLayout)panel.getChildAt(0)).getChildAt(1);
    updateSourceButton();
    sourceButton.setTextSize(9*overlayScale);
    TextView close=(TextView)((LinearLayout)panel.getChildAt(0)).getChildAt(3);
    close.setTextSize(20*overlayScale);
    ViewGroup.LayoutParams pulseParams=pulseLine.getLayoutParams();
    pulseParams.width=dp(pulseWidthDp()*overlayScale);
    pulseParams.height=dp(18*overlayScale);
    pulseLine.setLayoutParams(pulseParams);
    ViewGroup.LayoutParams closeParams=close.getLayoutParams();
    closeParams.width=dp(30*overlayScale);
    closeParams.height=dp(30*overlayScale);
    close.setLayoutParams(closeParams);
    rowsContainer.removeAllViews();
    priceViews.clear();changeViews.clear();
    synchronized(items){
      for(int i=0;i<items.size();i++){
        JSONObject item=items.get(i);
        String viewKey=stableItemKey(item);
        String change=item.optString("change","0");
        double d=0;
        try{d=Double.parseDouble(change);}catch(Exception ignored){}
        boolean negative=item.optBoolean("changeNegative",d<0);
        long updated=item.optLong("updatedAt",0);
        boolean stale=updated<=0||System.currentTimeMillis()-updated>120_000L;
        boolean twoLineLayout=true;
        LinearLayout row=new LinearLayout(this);
        row.setOrientation(twoLineLayout?LinearLayout.VERTICAL:LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setOnTouchListener(dragTouchListener);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(4*overlayScale),dp(4*overlayScale),dp(4*overlayScale),dp(4*overlayScale));
        GradientDrawable rowBackground=new GradientDrawable();rowBackground.setColor(0x18FFFFFF);rowBackground.setCornerRadius(dp(7));row.setBackground(rowBackground);
        LinearLayout top=new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setOnTouchListener(dragTouchListener);
        TextView sym=new TextView(this);
        sym.setText(item.optString("symbol"));
        sym.setTextColor(Color.WHITE);
        sym.setTextSize(responsiveTextSize(9f));
        if(Build.VERSION.SDK_INT>=26)sym.setAutoSizeTextTypeUniformWithConfiguration(Math.max(7,Math.round(7*overlayScale)),Math.max(8,Math.round(10*overlayScale)),1,android.util.TypedValue.COMPLEX_UNIT_SP);
        sym.setTypeface(null,0);
        sym.setSingleLine(true);
        TextView pct=new TextView(this);
        String displayChange=Math.abs(d)<0.01?"0.00":String.format(Locale.US,"%.2f",Math.abs(d));
        pct.setText((Math.abs(d)<0.01?"":negative?"-":"+")+displayChange+"%");
        pct.setTextColor(Math.abs(d)<0.01?0xFFB7C4D6:negative?0xFFFF7184:0xFF42D6A4);
        pct.setTextSize(responsiveTextSize(9f));
        if(Build.VERSION.SDK_INT>=26)pct.setAutoSizeTextTypeUniformWithConfiguration(Math.max(7,Math.round(7*overlayScale)),Math.max(8,Math.round(10*overlayScale)),1,android.util.TypedValue.COMPLEX_UNIT_SP);
        pct.setTypeface(null,1);
        pct.setSingleLine(true);
        pct.setGravity(Gravity.END);
        TextView price=new TextView(this);
        price.setText("$"+formatOverlayPrice(item.optString("price","—")));
        priceViews.put(viewKey,price);changeViews.put(viewKey,pct);
        price.setTextColor(overlayPriceColor(d));
        price.setTextSize(responsiveTextSize(22f));
        if(Build.VERSION.SDK_INT>=26)price.setAutoSizeTextTypeUniformWithConfiguration(Math.max(7,Math.round(7*overlayScale)),Math.max(8,Math.round(22*overlayScale)),1,android.util.TypedValue.COMPLEX_UNIT_SP);
        price.setTypeface(null,1);
        price.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        price.setSingleLine(true);
        price.setMaxLines(1);
        price.setHorizontallyScrolling(false);
        price.setEllipsize(null);
        price.setIncludeFontPadding(false);
        top.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        sym.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        sym.setMaxWidth(dp(Math.max(16,overlayWidth*0.18f)*overlayScale));
        sym.setMinWidth(0);
        pct.setMinWidth(dp(28*overlayScale));
        pct.setMaxWidth(dp(46*overlayScale));
        price.setMinWidth(0);
        sym.setEllipsize(android.text.TextUtils.TruncateAt.END);
        sym.setPadding(0,0,dp(4*overlayScale),0);
        pct.setPadding(dp(2*overlayScale),0,0,0);
        pct.setIncludeFontPadding(false);
        price.setPadding(dp(2*overlayScale),0,dp(2*overlayScale),0);
        price.setIncludeFontPadding(false);
        price.setLetterSpacing(-0.02f);
        sym.setOnTouchListener(dragTouchListener);price.setOnTouchListener(dragTouchListener);pct.setOnTouchListener(dragTouchListener);
        if(twoLineLayout){
          sym.setTypeface(null,0);sym.setTextSize(responsiveTextSize(10f));
          top.addView(sym,new LinearLayout.LayoutParams(0,-2,1.0f));
          top.addView(pct,new LinearLayout.LayoutParams(-2,-2));
          price.setGravity(Gravity.CENTER);price.setTextSize(responsiveTextSize(22f));
          price.setTypeface(android.graphics.Typeface.create("sans-serif",android.graphics.Typeface.BOLD));
          price.setLetterSpacing(0f);price.setPadding(0,dp(2*overlayScale),0,0);
          row.addView(top,new LinearLayout.LayoutParams(-1,-2));
          row.addView(price,new LinearLayout.LayoutParams(-1,-2));
        }else{
          top.addView(sym,new LinearLayout.LayoutParams(-2,-2));
          top.addView(price,new LinearLayout.LayoutParams(0,-2,1.0f));
          top.addView(pct,new LinearLayout.LayoutParams(-2,-2));
          row.addView(top,new LinearLayout.LayoutParams(-1,-2));
        }
        rowsContainer.addView(row,new LinearLayout.LayoutParams(-1,-2));
      }
    }
    if(pulseLine!=null)pulseLine.invalidate();
    try{if(panel.getWindowToken()!=null)wm.updateViewLayout(panel,params);}catch(RuntimeException error){throw error;}
  }

  private void refreshQuotes(){
    final List<JSONObject> snapshot=new ArrayList<>();
    synchronized(items){for(JSONObject item:items){try{snapshot.add(new JSONObject(item.toString()));}catch(Exception ignored){}}}
    if(io==null||io.isShutdown())return;
    final String manualSource=getSelectedSource();
    final List<JSONObject> batchItems=new ArrayList<>(),individualItems=new ArrayList<>();
    for(JSONObject item:snapshot){
      String itemKey=stableItemKey(item);
      boolean freshKcex=hasFreshKcexLiveQuote(itemKey)&&("AUTO".equals(manualSource)||"KCEX".equals(manualSource));
      if("cex".equalsIgnoreCase(item.optString("kind"))&&!freshKcex)batchItems.add(item);
      else if(!freshKcex)individualItems.add(item);
    }
    final int batchSize="AUTO".equals(manualSource)?2:6;
    for(int start=0;start<batchItems.size();start+=batchSize){
      final List<JSONObject> chunk=new ArrayList<>(batchItems.subList(start,Math.min(batchItems.size(),start+batchSize)));
      io.execute(()->{
        Map<String,JSONObject> quotes=fetchBatchQuotes(chunk,manualSource,isVpnActive());
        for(JSONObject item:chunk){
          String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
          JSONObject quote=quotes.get(symbol);
          if(quote==null)quote=fetchQuote(item); // same selected provider direct fallback; AUTO retains normal provider priority.
          applyQuoteResult(item,stableItemKey(item),quote,manualSource);
        }
      });
    }
    for(JSONObject item:individualItems){
      io.execute(()->applyQuoteResult(item,stableItemKey(item),fetchQuote(item),manualSource));
    }
  }

  private Map<String,JSONObject> fetchBatchQuotes(List<JSONObject> batchItems,String source,boolean vpnActive){
    Map<String,JSONObject> quotes=new HashMap<>();
    HttpURLConnection connection=null;
    try{
      JSONArray assets=new JSONArray();
      for(JSONObject item:batchItems){
        String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
        if(!symbol.matches("[A-Z0-9]{2,15}"))continue;
        JSONObject asset=new JSONObject();asset.put("symbol",symbol);asset.put("name",item.optString("name",""));assets.put(asset);
      }
      if(assets.length()==0)return quotes;
      JSONObject payload=new JSONObject();payload.put("assets",assets);if(!"AUTO".equals(source))payload.put("source",source);payload.put("networkMode",vpnActive?"vpn":"fallback");
      connection=(HttpURLConnection)new URL(WORKER+"/api/market/quotes").openConnection();
      connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setConnectTimeout(6000);connection.setReadTimeout(9000);connection.setUseCaches(false);
      connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Content-Type","application/json");
      try(java.io.OutputStream output=connection.getOutputStream()){output.write(payload.toString().getBytes("UTF-8"));}
      if(connection.getResponseCode()!=200)return quotes;
      StringBuilder body=new StringBuilder();try(BufferedReader reader=new BufferedReader(new InputStreamReader(connection.getInputStream(),"UTF-8"))){String line;while((line=reader.readLine())!=null)body.append(line);}
      JSONArray rows=new JSONObject(body.toString()).optJSONArray("quotes");
      for(int i=0;rows!=null&&i<rows.length();i++){
        JSONObject row=rows.optJSONObject(i),selected=row==null?null:row.optJSONObject("selected");
        if(selected==null||!selected.has("price"))continue;
        String symbol=row.optString("symbol","").toUpperCase(Locale.ROOT),actualSource=selected.optString("source","");
        if(!"AUTO".equals(source)&&!source.equals(actualSource))continue;
        double price=selected.optDouble("price",Double.NaN),change=selected.optDouble("change24h",0);
        JSONObject quote=rareQuote(price,change,actualSource);
        if(quote!=null)quotes.put(symbol,quote);
      }
    }catch(Exception ignored){}finally{if(connection!=null)connection.disconnect();}
    return quotes;
  }

  private void applyQuoteResult(JSONObject item,String itemKey,JSONObject quote,String manualSource){
    if(!manualSource.equals(getSelectedSource()))return;
    if(quote==null){
      if(!"AUTO".equals(manualSource)&&!("KCEX".equals(manualSource)&&hasFreshKcexLiveQuote(itemKey))){
        synchronized(items){for(JSONObject current:items)if(stableItemKey(current).equals(itemKey)){try{current.put("price","—");current.put("change","0");current.put("changeNegative",false);current.put("updatedAt",0);}catch(Exception ignored){}break;}}
        persistItems();handler.post(()->updateItemViews(itemKey));
      }
      return;
    }
    if(hasFreshKcexLiveQuote(itemKey)&&("AUTO".equals(manualSource)||"KCEX".equals(manualSource)))return;
    synchronized(items){
      JSONObject current=null;
      for(JSONObject candidate:items){if(stableItemKey(candidate).equals(itemKey)){current=candidate;break;}}
      if(current==null)return;
      try{
        current.put("price",quote.getString("price"));
        if(quote.has("change")){String latestChange=quote.getString("change");current.put("change",latestChange);try{current.put("changeNegative",Double.parseDouble(latestChange)<0);}catch(Exception ignored){}}
        current.put("updatedAt",System.currentTimeMillis());
      }catch(Exception ignored){}
    }
    lastLiveDataAt=System.currentTimeMillis();persistItems();
    handler.post(()->{updateItemViews(itemKey);if(pulseLine!=null)pulseLine.invalidate();});
  }

  private java.util.Set<String> getKcexSpotMarkets(){
    java.util.Set<String> markets=new java.util.LinkedHashSet<>();
    synchronized(items){
      for(JSONObject item:items){
        if(!"cex".equalsIgnoreCase(item.optString("kind")))continue;
        String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
        if(symbol.matches("[A-Z0-9]{2,15}"))markets.add(symbol.toLowerCase(Locale.ROOT)+"_usdt");
      }
    }
    return markets;
  }

  private boolean hasRareSelected(){return ("AUTO".equals(getSelectedSource())||"KCEX".equals(getSelectedSource()))&&!getKcexSpotMarkets().isEmpty();}

  private boolean hasFreshKcexLiveQuote(String key){
    synchronized(kcexLiveUpdatesAt){
      Long updated=kcexLiveUpdatesAt.get(key);
      return updated!=null&&System.currentTimeMillis()-updated<30_000L;
    }
  }

  private void ensureRareSocket(){
    if(serviceDestroyed)return;
    if(!hasRareSelected()){closeRareSocket();return;}
    if(rareSocket==null&&!rareSocketConnecting)connectRareSocket();
  }

  private void connectRareSocket(){
    if(serviceDestroyed||!getSharedPreferences("radar_overlay",MODE_PRIVATE).getBoolean("enabled",false)||!hasRareSelected()||rareSocketConnecting||rareSocket!=null)return;
    rareSocketConnecting=true;
    try{
      if(rareSocketClient==null)rareSocketClient=new OkHttpClient.Builder().pingInterval(20,TimeUnit.SECONDS).retryOnConnectionFailure(true).build();
      Request request=new Request.Builder().url("wss://ws.kkcex.com/websocket").build();
      rareSocketClient.newWebSocket(request,new WebSocketListener(){
        @Override public void onOpen(WebSocket webSocket,Response response){
          rareSocket=webSocket;rareSocketConnecting=false;rareReconnectDelayMs=1000;
          for(String market:getKcexSpotMarkets())webSocket.send("{\"channel\":\"ex_single_market\",\"market\":\""+market+"\",\"event\":\"addChannel\"}");
          synchronized(items){
            for(JSONObject item:items){
              if("RARE".equalsIgnoreCase(item.optString("symbol"))&&"KCEX".equalsIgnoreCase(item.optString("exchange"))){
                webSocket.send("{\"channel\":\"ex_last_trade\",\"market\":\"rare_usdt\",\"since\":0,\"event\":\"addChannel\"}");
              }
            }
          }
        }
        @Override public void onMessage(WebSocket webSocket,String text){handleRareText(text);}
        @Override public void onMessage(WebSocket webSocket,ByteString bytes){try{handleRareText(decodeRareFrame(bytes.toByteArray()));}catch(Exception error){android.util.Log.w("CryptoRadarOverlay","Could not decode KCEX market frame",error);}}
        @Override public void onClosing(WebSocket webSocket,int code,String reason){webSocket.close(code,null);}
        @Override public void onClosed(WebSocket webSocket,int code,String reason){if(rareSocket==webSocket)rareSocket=null;rareSocketConnecting=false;scheduleRareReconnect();}
        @Override public void onFailure(WebSocket webSocket,Throwable error,Response response){if(rareSocket==webSocket)rareSocket=null;rareSocketConnecting=false;android.util.Log.w("CryptoRadarOverlay","KCEX live feed disconnected",error);scheduleRareReconnect();}
      });
    }catch(Exception error){rareSocketConnecting=false;android.util.Log.w("CryptoRadarOverlay","KCEX live feed could not start",error);scheduleRareReconnect();}
  }

  private void scheduleRareReconnect(){
    if(serviceDestroyed||!hasRareSelected()||!getSharedPreferences("radar_overlay",MODE_PRIVATE).getBoolean("enabled",false))return;
    handler.removeCallbacks(rareReconnectTask);
    int delay=rareReconnectDelayMs;rareReconnectDelayMs=Math.min(30000,rareReconnectDelayMs*2);
    handler.postDelayed(rareReconnectTask,delay);
  }

  private void closeRareSocket(){
    handler.removeCallbacks(rareReconnectTask);
    WebSocket current=rareSocket;rareSocket=null;rareSocketConnecting=false;
    if(current!=null)try{current.close(1000,"overlay stopped");}catch(Exception ignored){}
  }

  private String decodeRareFrame(byte[] raw) throws Exception {
    String text=new String(raw,java.nio.charset.StandardCharsets.UTF_8).trim();
    if(text.startsWith("{")||text.startsWith("["))return text;
    try{return gunzip(Base64.decode(text,Base64.DEFAULT));}catch(Exception ignored){return gunzip(raw);}
  }

  private String gunzip(byte[] bytes) throws Exception {
    try(GZIPInputStream input=new GZIPInputStream(new ByteArrayInputStream(bytes));ByteArrayOutputStream output=new ByteArrayOutputStream()){
      byte[] buffer=new byte[4096];int read;while((read=input.read(buffer))!=-1)output.write(buffer,0,read);
      return output.toString("UTF-8");
    }
  }

  private void handleRareText(String text){
    if(text==null||text.isEmpty())return;
    try{
      if("ping".equalsIgnoreCase(text.trim())){WebSocket socket=rareSocket;if(socket!=null)socket.send("pong");return;}
      JSONObject root=new JSONObject(text);
      if(root.has("ping")){WebSocket socket=rareSocket;if(socket!=null)socket.send(new JSONObject().put("pong",root.opt("ping")).toString());return;}
      JSONObject data=root.optJSONObject("data");if(data==null)return;
      JSONArray records=data.optJSONArray("records");if(records==null||records.length()==0)return;
      String channel=data.optString("channel","");
      if("ex_single_market".equals(channel)){
        for(int i=0;i<records.length();i++){
          JSONArray row=records.optJSONArray(i);if(row==null||row.length()<3)continue;
          String market=row.optString(0,data.optString("market",""));
          double price=row.optDouble(2,Double.NaN),change=row.optDouble(3,Double.NaN);
          if(Double.isFinite(price)&&price>0)applyRarePrice(market,price,Double.isFinite(change)?change:null);
        }
      }else if("ex_last_trade".equals(channel)){
        JSONArray newest=null;long newestTime=Long.MIN_VALUE;
        for(int i=0;i<records.length();i++){JSONArray row=records.optJSONArray(i);if(row==null||row.length()<2)continue;long timestamp=row.optLong(0,0);if(timestamp>newestTime){newestTime=timestamp;newest=row;}}
        if(newest!=null){double price=newest.optDouble(1,Double.NaN);if(Double.isFinite(price)&&price>0)applyRarePrice(data.optString("market",""),price,null);}
      }
    }catch(Exception error){android.util.Log.w("CryptoRadarOverlay","Ignored malformed KCEX market message",error);}
  }

  private void applyRarePrice(String market,double price,Double change){
    if(!("AUTO".equals(getSelectedSource())||"KCEX".equals(getSelectedSource())))return;
    String normalized=market==null?"":market.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
    String symbol=normalized.replaceFirst("(USDT|USDC|USD)$","");
    if(symbol.isEmpty())return;
    long now=System.currentTimeMillis();
    java.util.List<String> keys=new java.util.ArrayList<>();
    synchronized(items){
      for(JSONObject item:items){
        if(!"cex".equalsIgnoreCase(item.optString("kind")))continue;
        String itemSymbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
        if(!symbol.equals(itemSymbol))continue;
        String key=stableItemKey(item);keys.add(key);
        try{
          item.put("price",java.math.BigDecimal.valueOf(price).stripTrailingZeros().toPlainString());
          if(change!=null){item.put("change",Double.toString(change));item.put("changeNegative",change<0);}
          item.put("updatedAt",now);
        }catch(Exception ignored){}
        synchronized(kcexLiveUpdatesAt){kcexLiveUpdatesAt.put(key,now);}
      }
    }
    if(keys.isEmpty())return;
    rareSocketLastUpdateAt=now;lastLiveDataAt=now;persistItems();
    handler.post(()->{for(String key:keys)updateItemViews(key);if(pulseLine!=null)pulseLine.invalidate();});
  }

  private String formatOverlayPrice(String raw){
    try{
      java.math.BigDecimal value=new java.math.BigDecimal(raw);double numeric=value.doubleValue();
      int precision=numeric>=0.01?3:numeric>=0.001?5:numeric>=0.0001?6:9;
      return value.setScale(precision,java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }catch(Exception ignored){return raw==null||raw.isEmpty()?"—":raw;}
  }

  private int overlayPriceColor(double change){return change>0?0xFF42D6A4:change<0?0xFFFF7184:0xFFFFD54A;}

  private void updateItemViews(String key){
    JSONObject current=null;
    synchronized(items){for(JSONObject item:items)if(stableItemKey(item).equals(key)){current=item;break;}}
    if(current==null)return;
    TextView price=priceViews.get(key),change=changeViews.get(key);
    if(price!=null){double value=0;try{value=Double.parseDouble(current.optString("change","0"));}catch(Exception ignored){}price.setTextColor(overlayPriceColor(value));price.setText("$"+formatOverlayPrice(current.optString("price","—")));}
    if(change!=null){
      String raw=current.optString("change","0");double value=0;try{value=Double.parseDouble(raw);}catch(Exception ignored){}
      boolean negative=current.optBoolean("changeNegative",value<0);
      String shown=Math.abs(value)<0.01?"0.00":String.format(Locale.US,"%.2f",Math.abs(value));
      change.setText((Math.abs(value)<0.01?"":negative?"-":"+")+shown+"%");
      change.setTextColor(Math.abs(value)<0.01?0xFFB7C4D6:negative?0xFFFF7184:0xFF42D6A4);
    }
  }


  private JSONObject fetchQuote(JSONObject item){
    String liveKey=stableItemKey(item);
    String manualSource=getSelectedSource();
    if("cex".equalsIgnoreCase(item.optString("kind"))&&hasFreshKcexLiveQuote(liveKey)&&("AUTO".equals(manualSource)||"KCEX".equals(manualSource)))return null;
    if(!"AUTO".equals(manualSource)&&("cex".equalsIgnoreCase(item.optString("kind"))||"dex".equalsIgnoreCase(item.optString("kind"))))return fetchQuoteFromSource(item,manualSource);
    HttpURLConnection connection=null;
    boolean vpnActive=isVpnActive();
    if(vpnActive){JSONObject direct=fetchDirectQuote(item);if(direct!=null)return direct;}
    try{
      String query;
      if("dex".equalsIgnoreCase(item.optString("kind"))){
        String chain=item.optString("chain"),address=item.optString("address");
        if(chain.isEmpty()||address.isEmpty())return null;
        String symbol=item.optString("symbol","").replaceAll("[^A-Za-z0-9]",""),name=item.optString("name","");
        query="chainId="+URLEncoder.encode(chain,"UTF-8")+"&address="+URLEncoder.encode(address,"UTF-8")+(symbol.isEmpty()?"":"&symbol="+URLEncoder.encode(symbol,"UTF-8"))+(name.isEmpty()?"":"&name="+URLEncoder.encode(name,"UTF-8"));
      }else{
        String symbol=item.optString("symbol").replaceAll("[^A-Za-z0-9]","");
        if(symbol.isEmpty())return null;
        String name=item.optString("name","");
        query="symbol="+URLEncoder.encode(symbol,"UTF-8")+(name.isEmpty()?"":"&name="+URLEncoder.encode(name,"UTF-8"))+("KCEX".equalsIgnoreCase(item.optString("exchange"))?"&source=KCEX":"");
      }
      String networkMode=vpnActive?"vpn":"fallback";
      connection=(HttpURLConnection)new URL(WORKER+"/api/market/quote?"+query+"&networkMode="+networkMode).openConnection();
      connection.setRequestMethod("GET");connection.setConnectTimeout(10000);connection.setReadTimeout(20000);
      connection.setRequestProperty("Accept","application/json");
      connection.setRequestProperty("Cache-Control","no-cache, no-store, max-age=0");
      connection.setUseCaches(false);
      if(connection.getResponseCode()!=200)return vpnActive?null:fetchDirectQuote(item);
      StringBuilder body=new StringBuilder();
      try(BufferedReader reader=new BufferedReader(new InputStreamReader(connection.getInputStream(),"UTF-8"))){
        String line;while((line=reader.readLine())!=null)body.append(line);
      }
      JSONObject selected=new JSONObject(body.toString()).optJSONObject("selected");
      if(selected==null||!selected.has("price"))return vpnActive?null:fetchDirectQuote(item);
      long now=System.currentTimeMillis(),receivedAt=selected.optLong("receivedAt",0),sourceTime=selected.optLong("sourceTime",0);
      if((receivedAt>0&&now-receivedAt>120_000L)||(sourceTime>0&&now-sourceTime>120_000L))return vpnActive?null:fetchDirectQuote(item);
      double price=selected.optDouble("price",Double.NaN);
      if(!Double.isFinite(price)||price<=0)return vpnActive?null:fetchDirectQuote(item);
      JSONObject out=new JSONObject();out.put("price",String.valueOf(price));
      if(selected.has("change24h")&& !selected.isNull("change24h"))out.put("change",String.valueOf(selected.optDouble("change24h")));
      return out;
    }catch(Exception ignored){return vpnActive?null:fetchDirectQuote(item);}
    finally{if(connection!=null)connection.disconnect();}
  }

  // Last-mile direct fallback for all overlay assets when Worker egress is unavailable or stale.
  private JSONObject fetchQuoteFromSource(JSONObject item,String source){
    if(!java.util.Arrays.asList(SPOT_SOURCES).contains(source))return null;
    JSONObject workerQuote=null;HttpURLConnection connection=null;
    try{
      String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
      if(!symbol.matches("[A-Z0-9]{2,15}"))return null;
      String query;
      if("dex".equalsIgnoreCase(item.optString("kind"))){
        String chain=item.optString("chain",""),address=item.optString("address","");
        if(chain.isEmpty()||address.isEmpty())return null;
        query="chainId="+URLEncoder.encode(chain,"UTF-8")+"&address="+URLEncoder.encode(address,"UTF-8")+"&symbol="+URLEncoder.encode(symbol,"UTF-8")+"&name="+URLEncoder.encode(item.optString("name",""),"UTF-8")+"&source="+URLEncoder.encode(source,"UTF-8")+"&networkMode="+(isVpnActive()?"vpn":"fallback");
      }else if("cex".equalsIgnoreCase(item.optString("kind"))){
        query="symbol="+URLEncoder.encode(symbol,"UTF-8")+"&name="+URLEncoder.encode(item.optString("name",""),"UTF-8")+"&source="+URLEncoder.encode(source,"UTF-8")+"&networkMode="+(isVpnActive()?"vpn":"fallback");
      }else return null;
      connection=(HttpURLConnection)new URL(WORKER+"/api/market/quote?"+query).openConnection();
      connection.setRequestMethod("GET");connection.setConnectTimeout(5000);connection.setReadTimeout(7000);
      connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Cache-Control","no-cache");connection.setUseCaches(false);
      if(connection.getResponseCode()==200){
        StringBuilder body=new StringBuilder();try(BufferedReader reader=new BufferedReader(new InputStreamReader(connection.getInputStream(),"UTF-8"))){String line;while((line=reader.readLine())!=null)body.append(line);}
        JSONObject selected=new JSONObject(body.toString()).optJSONObject("selected");
        if(selected!=null&&source.equals(selected.optString("source"))&&selected.has("price")){
          String market=selected.optString("market","");boolean aggregated=("CoinGecko".equals(source)||"CoinMarketCap".equals(source))&&"aggregated".equalsIgnoreCase(market);
          double price=selected.optDouble("price",Double.NaN);long now=System.currentTimeMillis(),received=selected.optLong("receivedAt",0),sourceTime=selected.optLong("sourceTime",0);
          if(("CEX".equalsIgnoreCase(market)||aggregated)&&Double.isFinite(price)&&price>0&&(received<=0||now-received<=30000L)&&(sourceTime<=0||(sourceTime<=now+30000L&&now-sourceTime<=120000L))){
            workerQuote=new JSONObject();workerQuote.put("price",java.math.BigDecimal.valueOf(price).stripTrailingZeros().toPlainString());
            if(selected.has("change24h")&&!selected.isNull("change24h"))workerQuote.put("change",String.valueOf(selected.optDouble("change24h")));
            workerQuote.put("source",source);
          }
        }
      }
    }catch(Exception ignored){}finally{if(connection!=null)connection.disconnect();}
    if(workerQuote!=null)return workerQuote;
    // Some exchanges block Cloudflare egress in certain regions. Probe the same provider directly from the handset; never silently switch providers.
    return fetchDirectQuoteForSource(item,source);
  }

  private JSONObject fetchDirectQuoteForSource(JSONObject item,String source){
    if(!"cex".equalsIgnoreCase(item.optString("kind")))return null;
    String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
    if(!symbol.matches("[A-Z0-9]{2,15}"))return null;
    try{
      if("KCEX".equals(source)){
        JSONObject x=readPublicObject("https://api.kkcex.com/data/api/v1/getTicker?market="+symbol.toLowerCase(Locale.ROOT)+"_usdt"),row=x==null?null:x.optJSONObject("data");if(row==null)row=x;
        return rareQuote(row==null?Double.NaN:row.optDouble("price",Double.NaN),row==null?0:row.optDouble("rate",0),source);
      }
      if("Binance".equals(source)){
        JSONObject x=readPublicObject("https://api.binance.com/api/v3/ticker/24hr?symbol="+symbol+"USDT");
        return rareQuote(x==null?Double.NaN:x.optDouble("lastPrice",Double.NaN),x==null?0:x.optDouble("priceChangePercent",0),source);
      }
      if("Coinbase".equals(source)){
        JSONObject x=readPublicObject("https://api.exchange.coinbase.com/products/"+symbol+"-USD/ticker");
        if(x==null)x=readPublicObject("https://api.exchange.coinbase.com/products/"+symbol+"-USDT/ticker");
        if(x==null)x=readPublicObject("https://api.exchange.coinbase.com/products/"+symbol+"-USDC/ticker");
        return rareQuote(x==null?Double.NaN:x.optDouble("price",Double.NaN),0,source);
      }
      if("Bybit".equals(source)){
        JSONObject x=readPublicObject("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+symbol+"USDT"),result=x==null?null:x.optJSONObject("result");JSONArray rows=result==null?null:result.optJSONArray("list");JSONObject row=rows==null||rows.length()==0?null:rows.optJSONObject(0);
        if(row==null){x=readPublicObject("https://api.bybit.eu/v5/market/tickers?category=spot&symbol="+symbol+"USDT");result=x==null?null:x.optJSONObject("result");rows=result==null?null:result.optJSONArray("list");row=rows==null||rows.length()==0?null:rows.optJSONObject(0);}
        return rareQuote(row==null?Double.NaN:row.optDouble("lastPrice",Double.NaN),row==null?0:row.optDouble("price24hPcnt",0)*100,source);
      }
      if("CoinGecko".equals(source)){
        String id=directCoinGeckoId(symbol,item.optString("name",""));if(id==null)return null;
        JSONObject x=readPublicObject("https://api.coingecko.com/api/v3/simple/price?ids="+URLEncoder.encode(id,"UTF-8")+"&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true"),row=x==null?null:x.optJSONObject(id);
        long updated=row==null?0:row.optLong("last_updated_at",0)*1000L;
        if(updated<=0||System.currentTimeMillis()-updated>120000L)return null;
        return rareQuote(row.optDouble("usd",Double.NaN),row.optDouble("usd_24h_change",0),source);
      }
      if("KuCoin".equals(source)){
        JSONObject x=readPublicObject("https://api.kucoin.com/api/v1/market/stats?symbol="+symbol+"-USDT"),row=x==null?null:x.optJSONObject("data");
        return rareQuote(row==null?Double.NaN:row.optDouble("last",Double.NaN),row==null?0:row.optDouble("changeRate",0)*100,source);
      }
      if("Tabdeal".equals(source)){
        JSONObject x=readPublicObject("https://api.tabdeal.org/r/api/v1/depth?tabdealSymbol="+symbol+"_USDT"),book=x==null?null:x.optJSONObject("data");if(book==null&&x!=null)book=x.optJSONObject("result");if(book==null)book=x;
        double bid=firstBookPrice(book==null?null:book.optJSONArray("bids")),ask=firstBookPrice(book==null?null:book.optJSONArray("asks"));
        return rareQuote(bid>0&&ask>=bid?(bid+ask)/2:Double.NaN,0,source);
      }
      if("Nobitex".equals(source)){
        JSONObject x=readPublicObject("https://apiv2.nobitex.ir/market/stats?srcCurrency="+symbol.toLowerCase(Locale.ROOT)+"&dstCurrency=usdt"),stats=x==null?null:x.optJSONObject("stats"),row=stats==null?null:stats.optJSONObject(symbol.toLowerCase(Locale.ROOT)+"-usdt");
        return rareQuote(row==null?Double.NaN:row.optDouble("latest",Double.NaN),row==null?0:row.optDouble("dayChange",0),source);
      }
      if("Wallex".equals(source)){
        JSONObject x=readPublicObject("https://api.wallex.ir/v1/markets"),result=x==null?null:x.optJSONObject("result"),symbols=result==null?null:result.optJSONObject("symbols"),market=symbols==null?null:symbols.optJSONObject(symbol+"USDT"),stats=market==null?null:market.optJSONObject("stats");
        return rareQuote(stats==null?Double.NaN:stats.optDouble("lastPrice",Double.NaN),stats==null?0:stats.optDouble("24h_ch",0),source);
      }
      if("Bitpin".equals(source)){
        JSONArray rows=readPublicArray("https://api.bitpin.org/api/v1/mkt/tickers/");
        if(rows!=null)for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&(symbol+"_USDT").equalsIgnoreCase(row.optString("symbol")))return rareQuote(row.optDouble("price",Double.NaN),row.optDouble("daily_change_price",0),source);}
      }
    }catch(Exception ignored){}
    // CoinGlass, CoinMarketCap and CoinPaprika are served only through the Worker: no private API keys are embedded in the APK.
    return null;
  }

  private JSONObject fetchDirectQuote(JSONObject item){
    boolean allowLocalFallback=!isVpnActive();
    if("dex".equalsIgnoreCase(item.optString("kind"))){
      int listing=directDexCexListingState(item);
      if(listing<0)return null;
      if(listing==1)return fetchDirectCexQuote(item,false,allowLocalFallback);
      return fetchDirectDexQuote(item);
    }
    return fetchDirectCexQuote(item,false,allowLocalFallback);
  }

  // 1 = exact contract is CEX-listed, 0 = exact contract has no CEX spot listing, -1 = cannot verify.
  private int directDexCexListingState(JSONObject item){
    String chain=item.optString("chain","").toLowerCase(Locale.ROOT),address=item.optString("address","").trim();
    String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]",""),name=item.optString("name","");
    if(address.isEmpty()||symbol.isEmpty()||name.isEmpty())return -1;
    String platform=null;
    if("ethereum".equals(chain)||"eth".equals(chain))platform="ethereum";
    else if("bsc".equals(chain)||"56".equals(chain))platform="binance-smart-chain";
    else if("polygon".equals(chain)||"polygon-pos".equals(chain))platform="polygon-pos";
    else if("arbitrum".equals(chain)||"arbitrum-one".equals(chain))platform="arbitrum-one";
    else if("base".equals(chain))platform="base";
    else if("optimism".equals(chain))platform="optimistic-ethereum";
    else if("avalanche".equals(chain)||"avax".equals(chain))platform="avalanche";
    else if("fantom".equals(chain))platform="fantom";
    else if("solana".equals(chain)||"sol".equals(chain))platform="solana";
    else if("tron".equals(chain))platform="tron";
    else if("sui".equals(chain))platform="sui";
    else if("ton".equals(chain))platform="the-open-network";
    else if("aptos".equals(chain))platform="aptos";
    else if("near".equals(chain))platform="near-protocol";
    else if("linea".equals(chain))platform="linea";
    else if("sei".equals(chain))platform="sei-v2";
    else if("mantle".equals(chain))platform="mantle";
    else if("cronos".equals(chain))platform="cronos";
    if(platform!=null){
      try{
        JSONObject search=readPublicObject("https://api.coingecko.com/api/v3/search?query="+URLEncoder.encode(name,"UTF-8"));
        JSONArray coins=search==null?null:search.optJSONArray("coins");String coinId=null;
        for(int i=0;coins!=null&&i<coins.length();i++){JSONObject coin=coins.optJSONObject(i);if(coin!=null&&symbol.equalsIgnoreCase(coin.optString("symbol"))&&normalizeCoinName(name).equals(normalizeCoinName(coin.optString("name")))){coinId=coin.optString("id");break;}}
        if(coinId!=null&&!coinId.isEmpty()){
          JSONObject detail=readPublicObject("https://api.coingecko.com/api/v3/coins/"+URLEncoder.encode(coinId,"UTF-8")+"?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false");
          JSONObject platforms=detail==null?null:detail.optJSONObject("platforms");String contract=platforms==null?"":platforms.optString(platform,"");
          if(address.equalsIgnoreCase(contract)){
            JSONObject tickerData=readPublicObject("https://api.coingecko.com/api/v3/coins/"+URLEncoder.encode(coinId,"UTF-8")+"/tickers?order=volume_desc&page=1&depth=true");
            JSONArray tickers=tickerData==null?null:tickerData.optJSONArray("tickers");
            for(int i=0;tickers!=null&&i<tickers.length();i++){
              JSONObject ticker=tickers.optJSONObject(i),market=ticker==null?null:ticker.optJSONObject("market");
              String exchange=market==null?"":market.optString("identifier","").toLowerCase(Locale.ROOT);
              String target=ticker==null?"":ticker.optString("target","").toUpperCase(Locale.ROOT);
              boolean cex=exchange.equals("binance")||exchange.equals("coinbase-exchange")||exchange.equals("bybit_spot")||exchange.equals("kucoin")||exchange.equals("okx")||exchange.equals("gate")||exchange.equals("bitget")||exchange.equals("kcex")||exchange.equals("kraken")||exchange.equals("bitfinex")||exchange.equals("bitstamp")||exchange.equals("mexc")||exchange.equals("huobi")||exchange.equals("htx");
              if(cex&&("USDT".equals(target)||"USDC".equals(target)||"USD".equals(target)))return 1;
            }
          }
        }
      }catch(Exception ignored){}
    }
    return directDexCexListingStateGeckoTerminal(chain,address,symbol,name);
  }

  private int directDexCexListingStateGeckoTerminal(String chain,String address,String symbol,String name){
    String network=null;
    if("ethereum".equals(chain)||"eth".equals(chain))network="eth";
    else if("bsc".equals(chain)||"56".equals(chain))network="bsc";
    else if("polygon".equals(chain)||"polygon-pos".equals(chain))network="polygon_pos";
    else if("arbitrum".equals(chain)||"arbitrum-one".equals(chain))network="arbitrum";
    else if("optimism".equals(chain))network="optimism";
    else if("base".equals(chain))network="base";
    else if("avalanche".equals(chain)||"avax".equals(chain))network="avax";
    else if("fantom".equals(chain))network="ftm";
    else if("solana".equals(chain)||"sol".equals(chain))network="solana";
    else if("tron".equals(chain))network="tron";
    else if("sui".equals(chain))network="sui";
    else if("ton".equals(chain))network="ton";
    else if("aptos".equals(chain))network="aptos";
    else if("linea".equals(chain))network="linea";
    else if("sei".equals(chain))network="sei";
    else if("mantle".equals(chain))network="mantle";
    else if("cronos".equals(chain))network="cronos";
    if(network==null)return -1;
    try{
      JSONObject token=readPublicObject("https://api.geckoterminal.com/api/v2/networks/"+network+"/tokens/"+URLEncoder.encode(address,"UTF-8"));
      JSONObject data=token==null?null:token.optJSONObject("data"),attributes=data==null?null:data.optJSONObject("attributes");
      if(attributes==null||!address.equalsIgnoreCase(attributes.optString("address"))||!symbol.equalsIgnoreCase(attributes.optString("symbol"))||!normalizeCoinName(name).equals(normalizeCoinName(attributes.optString("name"))))return -1;
      JSONObject paprika=readPublicObject("https://api.coinpaprika.com/v1/search?q="+URLEncoder.encode(name,"UTF-8")+"&c=currencies&limit=10");
      JSONArray currencies=paprika==null?null:paprika.optJSONArray("currencies");boolean exactPaprika=false;
      for(int i=0;currencies!=null&&i<currencies.length();i++){JSONObject coin=currencies.optJSONObject(i);if(coin!=null&&symbol.equalsIgnoreCase(coin.optString("symbol"))&&normalizeCoinName(name).equals(normalizeCoinName(coin.optString("name")))){exactPaprika=true;break;}}
      JSONObject asset=new JSONObject();asset.put("symbol",symbol);asset.put("name",name);
      JSONObject liveCex=fetchDirectCexQuote(asset,false,true);String liveSource=liveCex==null?"":liveCex.optString("source","");
      if(liveCex!=null&&!liveSource.equalsIgnoreCase("CoinGecko")&&(!liveSource.equalsIgnoreCase("CoinPaprika")||exactPaprika))return 1;
      int cexStatus=directCexListingStatus(symbol);
      return !exactPaprika&&cexStatus==1?-1:cexStatus;
    }catch(Exception ignored){return -1;}
  }

  private int directCexListingStatus(String symbol){
    int checked=0;String[] quotes={"USDT","USDC","USD"};
    try{
      JSONObject response=readPublicObject("https://api.kkcex.com/data/api/v1/getTicker?market="+URLEncoder.encode(symbol.toLowerCase(Locale.ROOT)+"_usdt","UTF-8"));
      JSONObject data=response==null?null:response.optJSONObject("data");
      if(data!=null){checked++;double price=data.optDouble("close",data.optDouble("last",data.optDouble("price",data.optDouble("lastPrice",0))));if(price>0&&!Double.isNaN(price))return 1;}
    }catch(Exception ignored){}
    try{
      String encoded=URLEncoder.encode("[\""+symbol+"USDT\",\""+symbol+"USDC\",\""+symbol+"USD\"]","UTF-8");
      JSONObject info=readPublicObject("https://api.binance.com/api/v3/exchangeInfo?symbols="+encoded);JSONArray rows=info==null?null:info.optJSONArray("symbols");
      if(rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&"TRADING".equals(row.optString("status"))&&symbol.equalsIgnoreCase(row.optString("baseAsset"))&&containsIgnoreCase(quotes,row.optString("quoteAsset")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONObject info=readPublicObject("https://api.kucoin.com/api/v2/symbols");JSONArray rows=info==null?null:info.optJSONArray("data");
      if(rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&row.optBoolean("enableTrading")&&symbol.equalsIgnoreCase(row.optString("baseCurrency"))&&containsIgnoreCase(quotes,row.optString("quoteCurrency")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONObject info=readPublicObject("https://api.bybit.com/v5/market/instruments-info?category=spot&symbol="+symbol+"USDT");
      JSONObject result=info==null?null:info.optJSONObject("result");JSONArray rows=result==null?null:result.optJSONArray("list");
      if(info!=null&&info.optInt("retCode",-1)==0&&rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&"Trading".equals(row.optString("status"))&&symbol.equalsIgnoreCase(row.optString("baseCoin"))&&containsIgnoreCase(quotes,row.optString("quoteCoin")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONArray rows=readPublicArray("https://api.exchange.coinbase.com/products");
      if(rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&"online".equalsIgnoreCase(row.optString("status"))&&!row.optBoolean("trading_disabled")&&symbol.equalsIgnoreCase(row.optString("base_currency"))&&containsIgnoreCase(quotes,row.optString("quote_currency")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONObject info=readPublicObject("https://www.okx.com/api/v5/public/instruments?instType=SPOT");JSONArray rows=info==null?null:info.optJSONArray("data");
      if(info!=null&&"0".equals(info.optString("code"))&&rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&"live".equals(row.optString("state"))&&symbol.equalsIgnoreCase(row.optString("baseCcy"))&&containsIgnoreCase(quotes,row.optString("quoteCcy")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONObject info=readPublicObject("https://api.mexc.com/api/v3/exchangeInfo?symbol="+symbol+"USDT");JSONArray rows=info==null?null:info.optJSONArray("symbols");
      if(rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&("ENABLED".equalsIgnoreCase(row.optString("status"))||"TRADING".equalsIgnoreCase(row.optString("status"))||"1".equals(row.optString("status")))&&symbol.equalsIgnoreCase(row.optString("baseAsset"))&&containsIgnoreCase(quotes,row.optString("quoteAsset")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONArray rows=readPublicArray("https://api.gateio.ws/api/v4/spot/currency_pairs?currency="+symbol);
      if(rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&symbol.equalsIgnoreCase(row.optString("base"))&&containsIgnoreCase(quotes,row.optString("quote"))&&"tradable".equalsIgnoreCase(row.optString("trade_status","tradable")))return 1;}}
    }catch(Exception ignored){}
    try{
      JSONObject info=readPublicObject("https://api.bitget.com/api/v2/spot/public/symbols?symbol="+symbol+"USDT");JSONArray rows=info==null?null:info.optJSONArray("data");
      if(info!=null&&"00000".equals(info.optString("code"))&&rows!=null){checked++;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&symbol.equalsIgnoreCase(row.optString("baseCoin"))&&containsIgnoreCase(quotes,row.optString("quoteCoin"))&&"online".equalsIgnoreCase(row.optString("status")))return 1;}}
    }catch(Exception ignored){}
    return checked>=3?0:-1;
  }

  private boolean containsIgnoreCase(String[] values,String value){for(String item:values)if(item.equalsIgnoreCase(value))return true;return false;}

private String normalizeCoinName(String value){return value==null?"":value.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]","");}

  private static final java.util.concurrent.ConcurrentHashMap<String,String> COINPAPRIKA_IDS=new java.util.concurrent.ConcurrentHashMap<>();
  private static final java.util.concurrent.ConcurrentHashMap<String,JSONObject> COINPAPRIKA_QUOTES=new java.util.concurrent.ConcurrentHashMap<>();
  private static final java.util.concurrent.ConcurrentHashMap<String,Long> COINPAPRIKA_QUOTE_TIMES=new java.util.concurrent.ConcurrentHashMap<>();

  private JSONObject fetchDirectCoinPaprikaQuote(String symbol,String name){
    String key=symbol+":"+normalizeCoinName(name);
    Long cachedAt=COINPAPRIKA_QUOTE_TIMES.get(key);JSONObject cached=COINPAPRIKA_QUOTES.get(key);
    if(cached!=null&&cachedAt!=null&&System.currentTimeMillis()-cachedAt<30000L){try{return new JSONObject(cached.toString());}catch(Exception ignored){}}
    try{
      String id=COINPAPRIKA_IDS.get(key);
      if(id==null||id.isEmpty()){
        JSONObject search=readPublicObject("https://api.coinpaprika.com/v1/search/?q="+URLEncoder.encode(name==null||name.trim().isEmpty()?symbol:name.trim(),"UTF-8")+"&c=currencies&limit=10");
        JSONArray rows=search==null?null:search.optJSONArray("currencies");JSONObject match=null;int symbolMatches=0;
        for(int i=0;rows!=null&&i<rows.length();i++){
          JSONObject row=rows.optJSONObject(i);if(row==null||!symbol.equalsIgnoreCase(row.optString("symbol")))continue;
          symbolMatches++;if(name!=null&&!name.trim().isEmpty()&&normalizeCoinName(name).equals(normalizeCoinName(row.optString("name")))){match=row;break;}
          if(match==null)match=row;
        }
        if(match==null||symbolMatches>1&&(name==null||name.trim().isEmpty()))return null;
        id=match.optString("id","");if(id.isEmpty())return null;COINPAPRIKA_IDS.put(key,id);
      }
      JSONArray markets=readPublicArray("https://api.coinpaprika.com/v1/coins/"+URLEncoder.encode(id,"UTF-8")+"/markets");
      JSONObject best=null;long bestUpdated=0;double bestShare=-1;boolean bestHigh=false;
      for(int i=0;markets!=null&&i<markets.length();i++){
        JSONObject row=markets.optJSONObject(i);if(row==null||!"spot".equalsIgnoreCase(row.optString("category"))||!id.equals(row.optString("base_currency_id"))||"low".equalsIgnoreCase(row.optString("trust_score")))continue;
        String pair=row.optString("pair","").toUpperCase(Locale.ROOT);String quoteSymbol=pair.contains("/")?pair.substring(pair.indexOf('/')+1):"";
        if(!"USDT".equals(quoteSymbol)&&!"USDC".equals(quoteSymbol)&&!"USD".equals(quoteSymbol))continue;
        JSONObject quotes=row.optJSONObject("quotes"),usd=quotes==null?null:quotes.optJSONObject("USD");double price=usd==null?Double.NaN:usd.optDouble("price",Double.NaN);
        long updated=0;String stamp=row.optString("last_updated","");
        for(String pattern:new String[]{"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'","yyyy-MM-dd'T'HH:mm:ss'Z'"}){
          try{java.text.SimpleDateFormat format=new java.text.SimpleDateFormat(pattern,Locale.US);format.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));updated=format.parse(stamp).getTime();if(updated>0)break;}catch(Exception ignored){}
        }
        if(!Double.isFinite(price)||price<=0||updated<=0||System.currentTimeMillis()-updated>300000L)continue;
        boolean high="high".equalsIgnoreCase(row.optString("trust_score"));double share=row.optDouble("adjusted_volume_24h_share",0);
        if(best==null||(high&&!bestHigh)||(high==bestHigh&&share>bestShare)){best=row;bestUpdated=updated;bestShare=share;bestHigh=high;}
      }
      if(best==null)return null;
      JSONObject quotes=best.optJSONObject("quotes"),usd=quotes==null?null:quotes.optJSONObject("USD");
      JSONObject quote=rareQuote(usd==null?Double.NaN:usd.optDouble("price",Double.NaN),0,"CoinPaprika");
      if(quote!=null){quote.put("sourceTime",String.valueOf(bestUpdated));COINPAPRIKA_QUOTES.put(key,new JSONObject(quote.toString()));COINPAPRIKA_QUOTE_TIMES.put(key,System.currentTimeMillis());}
      return quote;
    }catch(Exception ignored){return null;}
  }

  private JSONObject fetchKcexRareRestQuote(JSONObject item){
    try{
      JSONObject response=readPublicObject("https://api.kkcex.com/data/api/v1/getTicker?market=rare_usdt");
      JSONObject row=response==null?null:response.optJSONObject("data");if(row==null)row=response;double price=row==null?Double.NaN:row.optDouble("price",Double.NaN),change=row==null?0:row.optDouble("rate",0);
      if(!Double.isFinite(price)||price<=0){JSONObject all=readPublicObject("https://api.kkcex.com/data/api/v1/getTickers");row=all==null?null:all.optJSONObject("rare_usdt");price=row==null?Double.NaN:row.optDouble("price",Double.NaN);change=row==null?0:row.optDouble("rate",0);}
      return rareQuote(price,change,"KCEX");
    }catch(Exception ignored){return null;}
  }

  private JSONObject fetchDirectCexQuote(JSONObject item,boolean includeDexScreener,boolean allowLocalFallback){
    String symbol=item.optString("symbol","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]","");
    if(!symbol.matches("[A-Z0-9]{2,15}"))return null;
    String name=item.optString("name","");
    // Exact user-defined priority. Keyed sources stay on Worker; the handset skips them safely.
    try{
      JSONObject x=readPublicObject("https://api.kkcex.com/data/api/v1/getTicker?market="+symbol.toLowerCase(Locale.ROOT)+"_usdt");
      JSONObject row=x==null?null:x.optJSONObject("data");if(row==null)row=x;
      JSONObject quote=rareQuote(row==null?Double.NaN:row.optDouble("price",Double.NaN),row==null?0:row.optDouble("rate",0),"KCEX");if(quote!=null)return quote;
    }catch(Exception ignored){}
    try{
      JSONObject x=readPublicObject("https://api.binance.com/api/v3/ticker/24hr?symbol="+symbol+"USDT");
      JSONObject quote=rareQuote(x==null?Double.NaN:x.optDouble("lastPrice",Double.NaN),x==null?0:x.optDouble("priceChangePercent",0),"Binance");if(quote!=null)return quote;
    }catch(Exception ignored){}
    try{
      JSONObject x=readPublicObject("https://api.exchange.coinbase.com/products/"+symbol+"-USD/ticker");
      if(x==null)x=readPublicObject("https://api.exchange.coinbase.com/products/"+symbol+"-USDT/ticker");
      JSONObject quote=rareQuote(x==null?Double.NaN:x.optDouble("price",Double.NaN),0,"Coinbase");if(quote!=null)return quote;
    }catch(Exception ignored){}
    try{
      JSONObject x=readPublicObject("https://api.bybit.com/v5/market/tickers?category=spot&symbol="+symbol+"USDT");
      JSONArray rows=x==null||x.optJSONObject("result")==null?null:x.optJSONObject("result").optJSONArray("list");
      JSONObject row=rows==null||rows.length()==0?null:rows.optJSONObject(0);
      if(row==null){x=readPublicObject("https://api.bybit.eu/v5/market/tickers?category=spot&symbol="+symbol+"USDT");rows=x==null||x.optJSONObject("result")==null?null:x.optJSONObject("result").optJSONArray("list");row=rows==null||rows.length()==0?null:rows.optJSONObject(0);}
      JSONObject quote=rareQuote(row==null?Double.NaN:row.optDouble("lastPrice",Double.NaN),row==null?0:row.optDouble("price24hPcnt",0)*100,"Bybit");if(quote!=null)return quote;
    }catch(Exception ignored){}
    try{
      String id=directCoinGeckoId(symbol,name);
      if(id!=null){JSONObject x=readPublicObject("https://api.coingecko.com/api/v3/simple/price?ids="+URLEncoder.encode(id,"UTF-8")+"&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true"),row=x==null?null:x.optJSONObject(id);long updated=row==null?0:row.optLong("last_updated_at",0)*1000L;if(updated>0&&System.currentTimeMillis()-updated<120000L){JSONObject quote=rareQuote(row.optDouble("usd",Double.NaN),row.optDouble("usd_24h_change",0),"CoinGecko");if(quote!=null)return quote;}}
    }catch(Exception ignored){}
    try{
      JSONObject x=readPublicObject("https://api.kucoin.com/api/v1/market/stats?symbol="+symbol+"-USDT"),row=x==null?null:x.optJSONObject("data");
      JSONObject quote=rareQuote(row==null?Double.NaN:row.optDouble("last",Double.NaN),row==null?0:row.optDouble("changeRate",0)*100,"KuCoin");if(quote!=null)return quote;
    }catch(Exception ignored){}
    // CoinGlass requires the configured server-side API key; never embed that secret in the APK.
        JSONObject paprikaQuote=fetchDirectCoinPaprikaQuote(symbol,name);if(paprikaQuote!=null)return paprikaQuote;
    if(allowLocalFallback){
    try{
      JSONObject x=readPublicObject("https://api.tabdeal.org/r/api/v1/depth?tabdealSymbol="+symbol+"_USDT"),book=x==null?null:x.optJSONObject("data");if(book==null&&x!=null)book=x.optJSONObject("result");if(book==null)book=x;
      double bid=firstBookPrice(book==null?null:book.optJSONArray("bids")),ask=firstBookPrice(book==null?null:book.optJSONArray("asks"));
      JSONObject quote=rareQuote(bid>0&&ask>=bid?(bid+ask)/2:Double.NaN,0,"Tabdeal");if(quote!=null)return quote;
    }catch(Exception ignored){}
    try{
      JSONObject x=readPublicObject("https://apiv2.nobitex.ir/market/stats?srcCurrency="+symbol.toLowerCase(Locale.ROOT)+"&dstCurrency=usdt"),stats=x==null?null:x.optJSONObject("stats"),row=stats==null?null:stats.optJSONObject(symbol.toLowerCase(Locale.ROOT)+"-usdt");
      JSONObject quote=rareQuote(row==null?Double.NaN:row.optDouble("latest",Double.NaN),row==null?0:row.optDouble("dayChange",0),"Nobitex");if(quote!=null)return quote;
    }catch(Exception ignored){}
    try{
      JSONObject x=readPublicObject("https://api.wallex.ir/v1/markets"),result=x==null?null:x.optJSONObject("result"),symbols=result==null?null:result.optJSONObject("symbols"),market=symbols==null?null:symbols.optJSONObject(symbol+"USDT"),stats=market==null?null:market.optJSONObject("stats");
      JSONObject quote=rareQuote(stats==null?Double.NaN:stats.optDouble("lastPrice",Double.NaN),stats==null?0:stats.optDouble("24h_ch",0),"Wallex");if(quote!=null)return quote;
    }catch(Exception ignored){}

    try{
      JSONArray rows=readPublicArray("https://api.bitpin.org/api/v1/mkt/tickers/");JSONObject x=null;if(rows==null){x=readPublicObject("https://api.bitpin.org/api/v1/mkt/tickers/");JSONObject data=x==null?null:x.optJSONObject("data");rows=x==null?null:x.optJSONArray("results");if(rows==null&&data!=null)rows=data.optJSONArray("results");if(rows==null&&x!=null)rows=x.optJSONArray("data");}
      if(rows!=null)for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row==null||!symbol.equalsIgnoreCase(row.optString("symbol")))continue;JSONObject quote=rareQuote(row.optDouble("price",Double.NaN),row.optDouble("daily_change_price",0),"Bitpin");if(quote!=null)return quote;}
    }catch(Exception ignored){}
    }
    // CoinMarketCap requires the configured server-side API key; never embed that secret in the APK.
    if(includeDexScreener){
    try{
      JSONObject x=readPublicObject("https://api.dexscreener.com/latest/dex/search?q="+URLEncoder.encode(symbol,"UTF-8"));JSONArray pairs=x==null?null:x.optJSONArray("pairs");JSONObject best=null;double bestLiquidity=-1;String requestedName=name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]","");java.util.Set<String> tokenAddresses=new java.util.HashSet<>();
      if(pairs!=null)for(int i=0;i<pairs.length();i++){JSONObject pair=pairs.optJSONObject(i),base=pair==null?null:pair.optJSONObject("baseToken"),quoteToken=pair==null?null:pair.optJSONObject("quoteToken");if(base==null||quoteToken==null||!symbol.equalsIgnoreCase(base.optString("symbol")))continue;String q=quoteToken.optString("symbol","").toUpperCase(Locale.ROOT);if("USDT".equals(q)||"USDC".equals(q)||"USD".equals(q))tokenAddresses.add(base.optString("address","").toLowerCase(Locale.ROOT));}
      if(requestedName.isEmpty()&&tokenAddresses.size()>1)return null;
      if(pairs!=null)for(int i=0;i<pairs.length();i++){JSONObject pair=pairs.optJSONObject(i),base=pair==null?null:pair.optJSONObject("baseToken"),quoteToken=pair==null?null:pair.optJSONObject("quoteToken"),liquidity=pair==null?null:pair.optJSONObject("liquidity");if(base==null||quoteToken==null||!symbol.equalsIgnoreCase(base.optString("symbol")))continue;String tokenName=base.optString("name","").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]","");if(!requestedName.isEmpty()&&!(tokenName.contains(requestedName)||(tokenName.length()>=6&&requestedName.contains(tokenName))))continue;String q=quoteToken.optString("symbol","").toUpperCase(Locale.ROOT);if(!"USDT".equals(q)&&!"USDC".equals(q)&&!"USD".equals(q))continue;double price=pair.optDouble("priceUsd",Double.NaN),depth=liquidity==null?0:liquidity.optDouble("usd",0);if(Double.isFinite(price)&&price>0&&depth>bestLiquidity){best=pair;bestLiquidity=depth;}}
      if(best!=null){JSONObject change=best.optJSONObject("priceChange");JSONObject quote=rareQuote(best.optDouble("priceUsd",Double.NaN),change==null?0:change.optDouble("h24",0),"DexScreener");if(quote!=null)return quote;}
    }catch(Exception ignored){}
    }
    return null;
  }


  private String directCoinGeckoId(String symbol,String name){
    java.util.Map<String,String> known=new java.util.HashMap<>();
    known.put("BTC","bitcoin");known.put("ETH","ethereum");known.put("BNB","binancecoin");known.put("SOL","solana");known.put("XRP","ripple");known.put("ADA","cardano");known.put("DOGE","dogecoin");known.put("TRX","tron");known.put("TON","gram");known.put("GRAM","gram");known.put("SUI","sui");known.put("AVAX","avalanche-2");known.put("LINK","chainlink");known.put("DOT","polkadot");known.put("LTC","litecoin");known.put("BCH","bitcoin-cash");known.put("UNI","uniswap");known.put("NEAR","near");known.put("APT","aptos");known.put("ARB","arbitrum");known.put("OP","optimism");known.put("PEPE","pepe");known.put("SHIB","shiba-inu");known.put("WAL","walrus-2");known.put("RARE","superrare");
    if(known.containsKey(symbol))return known.get(symbol);
    try{
      String query=name==null||name.trim().isEmpty()?symbol:name.trim();
      JSONObject search=readPublicObject("https://api.coingecko.com/api/v3/search?query="+URLEncoder.encode(query,"UTF-8"));
      JSONArray coins=search==null?null:search.optJSONArray("coins");JSONObject chosen=null;int matches=0;
      if(coins!=null)for(int i=0;i<coins.length();i++){JSONObject coin=coins.optJSONObject(i);if(coin!=null&&symbol.equalsIgnoreCase(coin.optString("symbol"))){matches++;if(name!=null&&!name.trim().isEmpty()&&name.equalsIgnoreCase(coin.optString("name")))return coin.optString("id",null);if(chosen==null)chosen=coin;}}
      return matches==1&&chosen!=null?chosen.optString("id",null):null;
    }catch(Exception ignored){return null;}
  }

  private JSONObject fetchDirectDexQuote(JSONObject item){
    String address=item.optString("address","").trim(),chain=item.optString("chain","").toLowerCase(Locale.ROOT);
    if(address.isEmpty()||chain.isEmpty())return null;
    String dexChain=chain;
    if("eth".equals(chain))dexChain="ethereum";
    else if("56".equals(chain)||"binance-smart-chain".equals(chain))dexChain="bsc";
    else if("polygon-pos".equals(chain))dexChain="polygon";
    else if("arbitrum-one".equals(chain))dexChain="arbitrum";
    else if("avax".equals(chain))dexChain="avalanche";
    try{
      JSONObject data=readPublicObject("https://api.dexscreener.com/latest/dex/tokens/"+URLEncoder.encode(address,"UTF-8"));
      JSONArray pairs=data==null?null:data.optJSONArray("pairs");JSONObject best=null;double bestLiquidity=-1;
      if(pairs!=null)for(int i=0;i<pairs.length();i++){
        JSONObject pair=pairs.optJSONObject(i),base=pair==null?null:pair.optJSONObject("baseToken");
        if(pair==null||base==null||!dexChain.equalsIgnoreCase(pair.optString("chainId",""))||!address.equalsIgnoreCase(base.optString("address","")))continue;
        double price=pair.optDouble("priceUsd",Double.NaN),liquidity=pair.optJSONObject("liquidity")==null?0:pair.optJSONObject("liquidity").optDouble("usd",0);
        if(Double.isFinite(price)&&price>0&&liquidity>=bestLiquidity){best=pair;bestLiquidity=liquidity;}
      }
      if(best!=null){JSONObject change=best.optJSONObject("priceChange");return rareQuote(best.optDouble("priceUsd",Double.NaN),change==null?0:change.optDouble("h24",0),"DexScreener");}
    }catch(Exception ignored){}
    return null;
  }

  private JSONArray readPublicArray(String url){
    try{String raw=requestPublicText(url,1800,2500);return raw==null?null:new JSONArray(raw);}catch(Exception ignored){return null;}
  }

  // Last-mile RARE spot fallback: query public spot feeds from the handset when the Worker egress is region-blocked.
  // Never substitute a perpetual/futures ticker for a spot quote.

  private JSONObject rareQuote(double price,double change,String source){
    if(!Double.isFinite(price)||price<=0)return null;
    try{JSONObject out=new JSONObject();out.put("price",String.valueOf(price));if(Double.isFinite(change))out.put("change",String.valueOf(change));out.put("source",source);return out;}catch(Exception ignored){return null;}
  }

  private double firstBookPrice(JSONArray rows){
    if(rows==null||rows.length()==0)return Double.NaN;
    Object first=rows.opt(0);if(first instanceof JSONArray)return ((JSONArray)first).optDouble(0,Double.NaN);
    if(first instanceof JSONObject)return ((JSONObject)first).optDouble("price",Double.NaN);
    return Double.NaN;
  }

  private JSONObject readPublicObject(String url){
    try{String raw=requestPublicText(url,1800,2500);return raw==null?null:new JSONObject(raw);}catch(Exception ignored){return null;}
  }

  private String requestPublicText(String url){return requestPublicText(url,2500,3500);}

  private String requestPublicText(String url,int connectTimeout,int readTimeout){
    HttpURLConnection c=null;
    try{
      c=(HttpURLConnection)new URL(url).openConnection();c.setRequestMethod("GET");c.setConnectTimeout(connectTimeout);c.setReadTimeout(readTimeout);
      c.setRequestProperty("Accept","application/json");c.setRequestProperty("User-Agent","CryptoRadarAI/3.24.36");
      if(c.getResponseCode()!=200)return null;
      StringBuilder body=new StringBuilder();try(BufferedReader reader=new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"))){String line;while((line=reader.readLine())!=null)body.append(line);}
      return body.toString();
    }catch(Exception ignored){return null;}finally{if(c!=null)c.disconnect();}
  }

  private boolean isVpnActive(){
    try{
      ConnectivityManager manager=(ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
      Network active=manager==null?null:manager.getActiveNetwork();
      NetworkCapabilities capabilities=active==null?null:manager.getNetworkCapabilities(active);
      return capabilities!=null&&capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
    }catch(RuntimeException ignored){return false;}
  }

  private String stableItemKey(JSONObject item){
    String id=item.optString("id","");
    if(!id.isEmpty())return id;
    return item.optString("kind","")+":"+item.optString("symbol","")+":"+item.optString("chain","")+":"+item.optString("address","");
  }

  private float responsiveTextSize(float base){float widthFactor=Math.max(.78f,Math.min(1.16f,.78f+(overlayWidth-100f)/650f));return Math.max(8f,base*widthFactor*overlayScale);}
  private int pulseWidthDp(){return Math.max(34,Math.min(110,Math.round(overlayWidth*0.30f)));}

  private String getSelectedSource(){return selectedSource==null?"AUTO":selectedSource;}
  private GradientDrawable makeSourceChipBackground(){
    GradientDrawable bg=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xCC12364B,0xCC164E63});
    bg.setCornerRadius(dp(9));bg.setStroke(dp(1),0xAA54C8E8);return bg;
  }
  private void updateSourceButton(){
    if(sourceButton==null)return;
    String label="AUTO".equals(getSelectedSource())?"AUTO":"CoinMarketCap".equals(getSelectedSource())?"CMC":"CoinPaprika".equals(getSelectedSource())?"Paprika":getSelectedSource();
    sourceButton.setText(label+"  ▾");sourceButton.setBackground(makeSourceChipBackground());
  }
  private void showSourceMenu(){
    if(sourceButton==null)return;
    renderSourcePopup(true);
    refreshAvailableSources();
  }
  private void renderSourcePopup(boolean show){
    if(sourceButton==null)return;
    if(sourcePopup!=null){try{sourcePopup.dismiss();}catch(Exception ignored){}sourcePopup=null;}
    LinearLayout menu=new LinearLayout(this);menu.setOrientation(LinearLayout.VERTICAL);menu.setPadding(dp(8),dp(8),dp(8),dp(8));
    GradientDrawable bg=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xF20B1727,0xF21A3650});bg.setCornerRadius(dp(13));bg.setStroke(dp(1),0xCC55C7E8);menu.setBackground(bg);
    addSourceMenuRow(menu,"AUTO","اولویت خودکار منابع زنده","AUTO".equals(getSelectedSource()),true);
    TextView heading=new TextView(this);heading.setText("منابع زنده برای دارایی اول");heading.setTextColor(0xFF8DAFC6);heading.setTextSize(10);heading.setPadding(dp(8),dp(8),dp(8),dp(4));menu.addView(heading);
    java.util.List<String> snapshot;
    synchronized(availableSources){snapshot=new java.util.ArrayList<>(availableSources);}
    if(snapshot.isEmpty()){
      TextView status=new TextView(this);status.setText(sourceScanCompleted?"هیچ منبع اسپات زنده‌ای برای این دارایی پیدا نشد":"در حال بررسی اتصال زنده…");status.setTextColor(0xFFB7C4D6);status.setTextSize(11);status.setPadding(dp(10),dp(10),dp(10),dp(10));menu.addView(status);
    }else{
      for(String source:SPOT_SOURCES)if(snapshot.contains(source))addSourceMenuRow(menu,source,("CoinGecko".equals(source)||"CoinMarketCap".equals(source))?"میانگین تجمیعی بازار اسپات":"CoinPaprika".equals(source)?"بازارهای اسپات صرافی‌ها":"قیمت اسپات زنده",source.equals(getSelectedSource()),true);
    }
    ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.addView(menu);int maxHeight=Math.min(dp(460),Math.max(dp(220),getResources().getDisplayMetrics().heightPixels*2/3));sourcePopup=new PopupWindow(scroll,dp(220),maxHeight,true);sourcePopup.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));sourcePopup.setOutsideTouchable(true);sourcePopup.setElevation(dp(14));
    if(show)sourcePopup.showAsDropDown(sourceButton,0,dp(5),Gravity.END);
  }
  private void addSourceMenuRow(LinearLayout menu,String source,String detail,boolean selected,boolean enabled){
    LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.VERTICAL);row.setPadding(dp(10),dp(8),dp(10),dp(8));row.setGravity(Gravity.CENTER_VERTICAL);
    GradientDrawable rowBg=new GradientDrawable();rowBg.setColor(selected?0x5539BFE5:0x1FFFFFFF);rowBg.setCornerRadius(dp(8));row.setBackground(rowBg);
    TextView name=new TextView(this);name.setText((selected?"✓  ":"")+" "+source);name.setTextColor(selected?0xFF8DEBFF:0xFFF2F7FC);name.setTextSize(12);name.setTypeface(null,selected?1:0);
    TextView sub=new TextView(this);sub.setText(detail);sub.setTextColor(0xFF91A9BD);sub.setTextSize(9);
    row.addView(name);row.addView(sub);
    if(enabled)row.setOnClickListener(v->{
      selectedSource=source;getSharedPreferences("radar_overlay",MODE_PRIVATE).edit().putString("priceSource",source).apply();
      updateSourceButton();if(sourcePopup!=null){sourcePopup.dismiss();sourcePopup=null;}
      closeRareSocket();ensureRareSocket();refreshQuotes();
    });
    menu.addView(row,new LinearLayout.LayoutParams(-1,-2));
  }
  private void refreshAvailableSources(){
    long now=System.currentTimeMillis();if(now-lastSourceScanAt<20_000L)return;lastSourceScanAt=now;
    final JSONObject probe;
    synchronized(items){
      JSONObject found=null;for(JSONObject item:items)if("cex".equalsIgnoreCase(item.optString("kind"))||"dex".equalsIgnoreCase(item.optString("kind"))){found=item;break;}
      if(found==null){sourceScanCompleted=true;synchronized(availableSources){availableSources.clear();}return;}
      try{probe=new JSONObject(found.toString());}catch(Exception error){return;}
    }
    if(io==null||io.isShutdown())return;
    java.util.Set<String> live=java.util.Collections.synchronizedSet(new java.util.LinkedHashSet<String>());
    java.util.concurrent.CountDownLatch completed=new java.util.concurrent.CountDownLatch(SPOT_SOURCES.length);
    for(String source:SPOT_SOURCES)io.execute(()->{
      try{if(fetchQuoteFromSource(probe,source)!=null)live.add(source);}
      finally{completed.countDown();}
    });
    io.execute(()->{
      try{completed.await(25,TimeUnit.SECONDS);}catch(InterruptedException error){Thread.currentThread().interrupt();}
      synchronized(availableSources){availableSources.clear();availableSources.addAll(live);}
      sourceScanCompleted=true;
      handler.post(()->{if(sourcePopup!=null&&sourcePopup.isShowing())renderSourcePopup(true);});
    });
  }

  private int dp(float value){return Math.round(value*getResources().getDisplayMetrics().density);}

  private void persistItems(){
    JSONArray array=new JSONArray();
    synchronized(items){for(JSONObject item:items)array.put(item);}
    getSharedPreferences("radar_overlay",MODE_PRIVATE).edit().putString("items",array.toString()).apply();
  }

  private void removePanel(){if(panel!=null){try{if(wm!=null)wm.removeView(panel);}catch(Exception ignored){}panel=null;rowsContainer=null;pulseLine=null;}}
  @Override public void onTaskRemoved(Intent rootIntent){
    scheduleRestart();
    super.onTaskRemoved(rootIntent);
  }

  @Override public void onDestroy(){
    scheduleRestart();
    handler.removeCallbacks(refreshTask);
    handler.removeCallbacks(wakeLockRenewal);
    serviceDestroyed=true;closeRareSocket();
    if(rareSocketClient!=null){rareSocketClient.dispatcher().executorService().shutdown();rareSocketClient.connectionPool().evictAll();}
    if(io!=null)io.shutdownNow();
    try{if(cpuWakeLock!=null&&cpuWakeLock.isHeld())cpuWakeLock.release();}catch(RuntimeException ignored){}
    removePanel();super.onDestroy();
  }
  @Override public IBinder onBind(Intent i){return null;}
}

// v3.24.30 regression validation marker.

// v3.24.30 full CI validation marker.
