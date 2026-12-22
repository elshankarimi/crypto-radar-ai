package com.cryptoradar.ai;

import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

@CapacitorPlugin(name = "RadarNative")
public class RadarNativePlugin extends Plugin {
  private String notificationChannelId(boolean sound,boolean vibration){return "radar_s"+(sound?"1":"0")+"_v"+(vibration?"1":"0");}
  private void ensureNotificationChannel(boolean sound,boolean vibration){
    if(Build.VERSION.SDK_INT<26)return;
    android.app.NotificationManager manager=(android.app.NotificationManager)getContext().getSystemService(Context.NOTIFICATION_SERVICE);
    if(manager==null)return;
    String id=notificationChannelId(sound,vibration);
    android.app.NotificationChannel channel=new android.app.NotificationChannel(id,"Crypto Radar Alerts",android.app.NotificationManager.IMPORTANCE_HIGH);
    channel.setDescription("هشدارهای قیمت و اخبار مهم واچ‌لیست");
    channel.enableVibration(vibration);
    channel.setVibrationPattern(new long[]{0,250,120,250});
    if(sound)channel.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION),new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    else channel.setSound(null,null);
    manager.createNotificationChannel(channel);
  }
  @Override public void load() {
    super.load();
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
    ensureNotificationChannel(prefs.getBoolean("notification_sound",true),prefs.getBoolean("notification_vibration",true));
  }
  @PluginMethod public void setNotificationPreferences(PluginCall call){
    boolean sound=call.getBoolean("sound",true),vibration=call.getBoolean("vibration",true);
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
    if(!prefs.edit().putBoolean("notification_sound",sound).putBoolean("notification_vibration",vibration).commit()){call.reject("ذخیره تنظیمات اعلان ناموفق بود.");return;}
    ensureNotificationChannel(sound,vibration);
    call.resolve(new JSObject().put("channelId",notificationChannelId(sound,vibration)));
  }
  @PluginMethod public void getEnrollmentCode(PluginCall call) {
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
    call.resolve(new JSObject().put("code",prefs.getString("enrollment_code","")));
  }
  @PluginMethod public void saveEnrollmentCode(PluginCall call) {
    String code=call.getString("code","");
    if(code.length()>256){call.reject("کد ثبت دستگاه نامعتبر است.");return;}
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
    if(!prefs.edit().putString("enrollment_code",code).commit()){call.reject("ذخیره کد ثبت دستگاه ناموفق بود.");return;}
    call.resolve();
  }
  @PluginMethod public void getPersistentSettings(PluginCall call) {
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_settings",Context.MODE_PRIVATE);
    JSObject settings=new JSObject();
    for(java.util.Map.Entry<String,?> entry:prefs.getAll().entrySet()) if(entry.getKey().startsWith("cra-")&&entry.getValue() instanceof String) settings.put(entry.getKey(),(String)entry.getValue());
    call.resolve(new JSObject().put("settings",settings));
  }
  @PluginMethod public void savePersistentSettings(PluginCall call) {
    JSObject settings=call.getObject("settings");
    if(settings==null){call.reject("تنظیمات ارسالی معتبر نیست.");return;}
    android.content.SharedPreferences.Editor editor=getContext().getSharedPreferences("crypto_radar_settings",Context.MODE_PRIVATE).edit();
    try { java.util.Iterator<String> keys=settings.keys(); while(keys.hasNext()){String key=keys.next();String value=settings.optString(key,null);if(key.startsWith("cra-")&&key.length()<=100&&value!=null&&value.length()<=1000000)editor.putString(key,value);} if(!editor.commit())throw new java.io.IOException("ذخیره تنظیمات ناموفق بود.");call.resolve(); }
    catch(Exception e){call.reject("ذخیره تنظیمات امن اندروید ناموفق بود: "+e.getMessage(),e);}
  }
  @PluginMethod public void networkState(PluginCall call) {
    ConnectivityManager cm=(ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
    Network n=cm==null?null:cm.getActiveNetwork();
    NetworkCapabilities c=n==null?null:cm.getNetworkCapabilities(n);
    JSObject out=new JSObject();
    out.put("connected",c!=null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET));
    out.put("vpn",c!=null && c.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
    out.put("wifi",c!=null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI));
    out.put("cellular",c!=null && c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR));
    call.resolve(out);
  }
  @PluginMethod public void overlayPermission(PluginCall call) {
    boolean granted=Build.VERSION.SDK_INT<23 || Settings.canDrawOverlays(getContext());
    call.resolve(new JSObject().put("granted",granted));
  }
  @PluginMethod public void requestOverlayPermission(PluginCall call) {
    if(Build.VERSION.SDK_INT>=23 && !Settings.canDrawOverlays(getContext())) {
      Intent i=new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:"+getContext().getPackageName()));
      getActivity().startActivity(i);
    }
    call.resolve();
  }
  @PluginMethod public void startOverlay(PluginCall call) {
    if(Build.VERSION.SDK_INT>=23 && !Settings.canDrawOverlays(getContext())) {
      call.reject("اجازه نمایش روی برنامه‌های دیگر داده نشده است."); return;
    }
    JSONArray items=call.getArray("items");
    com.getcapacitor.JSObject settings=call.getObject("settings");
    Intent i=new Intent(getContext(),TickerOverlayService.class);
    i.setAction(TickerOverlayService.START);
    i.putExtra("items",items==null?"[]":items.toString());
    i.putExtra("settings",settings==null?"{}":settings.toString());
    if(Build.VERSION.SDK_INT>=26)getContext().startForegroundService(i);else getContext().startService(i);
    call.resolve();
  }
  @PluginMethod public void stopOverlay(PluginCall call) {
    Intent i=new Intent(getContext(),TickerOverlayService.class);
    i.setAction(TickerOverlayService.STOP);
    getContext().startService(i);
    call.resolve();
  }
  @PluginMethod public void showNotification(PluginCall call) {
    String title=call.getString("title");
    String body=call.getString("body");
    if(title==null)title="Crypto Radar AI";
    if(body==null)body="اعلان جدید";
    if(title==null||body==null||title.length()>120||body.length()>500){call.reject("متن اعلان نامعتبر است.");return;}
    if(Build.VERSION.SDK_INT>=33 && getContext().checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED){call.reject("مجوز اعلان اندروید فعال نیست.");return;}
    try {
      android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
      boolean sound=prefs.getBoolean("notification_sound",true),vibration=prefs.getBoolean("notification_vibration",true);
      String channelId=notificationChannelId(sound,vibration);
      ensureNotificationChannel(sound,vibration);
      android.app.NotificationManager manager=(android.app.NotificationManager)getContext().getSystemService(Context.NOTIFICATION_SERVICE);
      android.app.Notification.Builder builder=Build.VERSION.SDK_INT>=26?new android.app.Notification.Builder(getContext(),channelId):new android.app.Notification.Builder(getContext());
      builder.setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(body).setStyle(new android.app.Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setCategory(android.app.Notification.CATEGORY_MESSAGE);
      Intent launch=getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
      if(launch!=null){android.app.PendingIntent pending=android.app.PendingIntent.getActivity(getContext(),0,launch,android.app.PendingIntent.FLAG_UPDATE_CURRENT|android.app.PendingIntent.FLAG_IMMUTABLE);builder.setContentIntent(pending);}
      int notificationId=Math.abs((title+"|"+body).hashCode());manager.notify(notificationId,builder.build());
      call.resolve();
    } catch(Exception e){call.reject("نمایش اعلان ناموفق بود: "+e.getMessage(),e);}
  }
  @PluginMethod public void shareImage(PluginCall call) {
    String base64=call.getString("base64","");
    String filename=call.getString("filename","crypto-radar-share.png");
    String platform=call.getString("platform","native");
    if(base64.isEmpty() || base64.length()>12000000){call.reject("تصویر اشتراک معتبر نیست یا بیش از حد بزرگ است.");return;}
    byte[] bytes;
    try { bytes=android.util.Base64.decode(base64,android.util.Base64.DEFAULT); }
    catch(Exception e){call.reject("داده تصویر معتبر نیست.");return;}
    if(bytes.length<8 || bytes.length>8*1024*1024 || bytes[0]!=(byte)0x89 || bytes[1]!=0x50 || bytes[2]!=0x4e || bytes[3]!=0x47){call.reject("فقط تصویر PNG معتبر پذیرفته می‌شود.");return;}
    android.content.ContentResolver resolver=getContext().getContentResolver();
    android.content.ContentValues values=new android.content.ContentValues();
    String safeName=filename.replaceAll("[^A-Za-z0-9._-]","_");
    if(!safeName.toLowerCase(java.util.Locale.ROOT).endsWith(".png"))safeName="crypto-radar-share.png";
    values.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME,safeName);
    values.put(android.provider.MediaStore.Images.Media.MIME_TYPE,"image/png");
    if(Build.VERSION.SDK_INT>=29){values.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH,android.os.Environment.DIRECTORY_PICTURES+"/Crypto Radar AI");values.put(android.provider.MediaStore.Images.Media.IS_PENDING,1);}
    android.net.Uri uri=null;
    try {
      uri=resolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
      if(uri==null)throw new java.io.IOException("ساخت تصویر اشتراک ناموفق بود.");
      try(java.io.OutputStream stream=resolver.openOutputStream(uri)){if(stream==null)throw new java.io.IOException("نوشتن تصویر ناموفق بود.");stream.write(bytes);stream.flush();}
      if(Build.VERSION.SDK_INT>=29){android.content.ContentValues ready=new android.content.ContentValues();ready.put(android.provider.MediaStore.Images.Media.IS_PENDING,0);resolver.update(uri,ready,null,null);}
      Intent send=new Intent(Intent.ACTION_SEND);send.setType("image/png");send.putExtra(Intent.EXTRA_STREAM,uri);send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      String target="x".equals(platform)?"com.twitter.android":"instagram".equals(platform)?"com.instagram.android":null;
      if(target!=null)send.setPackage(target);
      try { getActivity().startActivity(target==null?Intent.createChooser(send,"اشتراک تصویر Crypto Radar AI"):send); }
      catch(android.content.ActivityNotFoundException unavailable){send.setPackage(null);getActivity().startActivity(Intent.createChooser(send,"اشتراک تصویر Crypto Radar AI"));}
      call.resolve(new JSObject().put("uri",uri.toString()));
    } catch(Exception e){if(uri!=null)resolver.delete(uri,null,null);call.reject("اشتراک تصویر ناموفق بود: "+e.getMessage(),e);}
  }

  @PluginMethod public void saveBackup(PluginCall call) {
    if (Build.VERSION.SDK_INT < 29) { call.reject("ذخیره مستقیم در پوشه Downloads به Android 10 یا بالاتر نیاز دارد."); return; }
    String filename=call.getString("filename"), content=call.getString("content");
    if(filename==null || !filename.matches("[A-Za-z0-9._-]+\\.json") || content==null || content.isEmpty()) { call.reject("نام یا محتوای فایل پشتیبان معتبر نیست."); return; }
    android.content.ContentResolver resolver=getContext().getContentResolver();
    android.content.ContentValues values=new android.content.ContentValues();
    values.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME,filename);
    values.put(android.provider.MediaStore.MediaColumns.MIME_TYPE,"application/json");
    values.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH,android.os.Environment.DIRECTORY_DOWNLOADS+"/Crypto Radar AI");
    values.put(android.provider.MediaStore.MediaColumns.IS_PENDING,1);
    android.net.Uri uri=null;
    try {
      uri=resolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
      if(uri==null) throw new java.io.IOException("ساخت فایل در Downloads ناموفق بود.");
      try(java.io.OutputStream stream=resolver.openOutputStream(uri)) {
        if(stream==null) throw new java.io.IOException("نوشتن فایل پشتیبان ممکن نشد.");
        stream.write(content.getBytes(java.nio.charset.StandardCharsets.UTF_8)); stream.flush();
      }
      android.content.ContentValues ready=new android.content.ContentValues(); ready.put(android.provider.MediaStore.MediaColumns.IS_PENDING,0);
      resolver.update(uri,ready,null,null);
      call.resolve(new JSObject().put("uri",uri.toString()).put("displayPath","Download/Crypto Radar AI/"+filename));
    } catch(Exception e) { if(uri!=null) resolver.delete(uri,null,null); call.reject("ذخیره فایل پشتیبان ناموفق بود: "+e.getMessage(),e); }
  }

}