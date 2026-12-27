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
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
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
  private SecretKey deviceSecretKey() throws Exception {
    final String alias="crypto_radar_device_secret_v1";
    KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
    if(store.containsAlias(alias))return (SecretKey)store.getKey(alias,null);
    KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
    generator.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
    return generator.generateKey();
  }
  private String encryptDeviceSecret(String value) throws Exception {
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,deviceSecretKey());
    byte[] iv=cipher.getIV(),encrypted=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),packed=new byte[iv.length+encrypted.length];
    System.arraycopy(iv,0,packed,0,iv.length);System.arraycopy(encrypted,0,packed,iv.length,encrypted.length);
    return android.util.Base64.encodeToString(packed,android.util.Base64.NO_WRAP);
  }
  private String decryptDeviceSecret(String value) throws Exception {
    byte[] packed=android.util.Base64.decode(value,android.util.Base64.NO_WRAP);if(packed.length<29)throw new java.security.GeneralSecurityException("invalid encrypted secret");
    byte[] iv=java.util.Arrays.copyOfRange(packed,0,12),encrypted=java.util.Arrays.copyOfRange(packed,12,packed.length);
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,deviceSecretKey(),new GCMParameterSpec(128,iv));
    return new String(cipher.doFinal(encrypted),StandardCharsets.UTF_8);
  }
  @PluginMethod public void getEnrollmentCode(PluginCall call) {
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
    String encrypted=prefs.getString("device_secret_enc","");
    try {
      if(!encrypted.isEmpty()){String code=decryptDeviceSecret(encrypted);if(!code.matches("[A-Za-z0-9_-]{43}"))throw new java.security.GeneralSecurityException("invalid device secret format");call.resolve(new JSObject().put("code",code));return;}
      // Discard the retired app-wide enrollment code; never reuse it as a per-device credential.
      prefs.edit().remove("enrollment_code").commit();
      call.resolve(new JSObject().put("code",""));
    } catch(Exception error) {
      prefs.edit().remove("device_secret_enc").remove("enrollment_code").commit();
      call.resolve(new JSObject().put("code",""));
    }
  }
  @PluginMethod public void saveEnrollmentCode(PluginCall call) {
    String code=call.getString("code","");
    if(code==null||!code.matches("[A-Za-z0-9_-]{43}")){call.reject("شناسه محرمانه دستگاه نامعتبر است.");return;}
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_private",Context.MODE_PRIVATE);
    try {
      String encrypted=encryptDeviceSecret(code);
      if(!prefs.edit().putString("device_secret_enc",encrypted).remove("enrollment_code").commit()){call.reject("ذخیره امن شناسه دستگاه ناموفق بود.");return;}
      call.resolve();
    } catch(Exception error){call.reject("رمزگذاری شناسه دستگاه ناموفق بود: "+error.getMessage());}
  }
  @PluginMethod public void getPersistentSettings(PluginCall call) {
    android.content.SharedPreferences prefs=getContext().getSharedPreferences("crypto_radar_settings",Context.MODE_PRIVATE);
    JSObject settings=new JSObject();int totalChars=0;
    for(java.util.Map.Entry<String,?> entry:prefs.getAll().entrySet()){
      if(settings.length()>=100)break;
      if(!entry.getKey().matches("cra-[A-Za-z0-9._-]{1,96}")||!(entry.getValue() instanceof String))continue;
      String value=(String)entry.getValue();if(value.length()>200000||totalChars+entry.getKey().length()+value.length()>2000000)continue;
      totalChars+=entry.getKey().length()+value.length();settings.put(entry.getKey(),value);
    }
    call.resolve(new JSObject().put("settings",settings));
  }
  @PluginMethod public void savePersistentSettings(PluginCall call) {
    JSObject settings=call.getObject("settings");
    if(settings==null){call.reject("تنظیمات ارسالی معتبر نیست.");return;}
    if(settings.length()>100){call.reject("تعداد تنظیمات بیش از حد مجاز است.");return;}
    android.content.SharedPreferences.Editor editor=getContext().getSharedPreferences("crypto_radar_settings",Context.MODE_PRIVATE).edit();
    try {
      java.util.Iterator<String> keys=settings.keys();int accepted=0,totalChars=0;
      while(keys.hasNext()){
        String key=keys.next();Object raw=settings.opt(key);
        if(!key.matches("cra-[A-Za-z0-9._-]{1,96}")||!(raw instanceof String))continue;
        String value=(String)raw;
        if(value.length()>200000)throw new IllegalArgumentException("مقدار یکی از تنظیمات بیش از حد بزرگ است.");
        totalChars+=key.length()+value.length();if(totalChars>2000000)throw new IllegalArgumentException("حجم کل تنظیمات بیش از حد مجاز است.");
        editor.putString(key,value);accepted++;
      }
      if(accepted>100)throw new IllegalArgumentException("تعداد تنظیمات بیش از حد مجاز است.");
      if(!editor.commit())throw new java.io.IOException("ذخیره تنظیمات ناموفق بود.");
      call.resolve();
    }catch(Exception e){call.reject("ذخیره تنظیمات امن اندروید ناموفق بود: "+e.getMessage(),e);}
  }
  private boolean isAllowedDirectHost(String host) {
    final java.util.Set<String> allowed = new java.util.HashSet<>(java.util.Arrays.asList(
      "api.binance.com","fapi.binance.com","api.coingecko.com","api.dexscreener.com","api.geckoterminal.com",
      "api.kucoin.com","api.bybit.com","api.bytick.com","api.bybit.eu","api.coinpaprika.com","api.coinmarketcap.com","pro-api.coinmarketcap.com",
      "api.blockchaincenter.net","api.alternative.me","api.rugcheck.xyz","api.gopluslabs.io","api.exchange.coinbase.com",
      "api.gateio.ws","www.okx.com","api.bitget.com","api.wallex.ir","api.tabdeal.org","apiv2.nobitex.ir",
      "api.bitpin.org","api.bitpin.ir","api.kkcex.com","api.mexc.com","raw.githubusercontent.com","cdn.jsdelivr.net","ibahoosham.ir","tokenunlocks.org","pattern.plus",
      "www.coindesk.com","cointelegraph.com","decrypt.co","www.theblock.co","blockworks.co","cryptoslate.com",
      "bitcoinmagazine.com","coinjournal.net"
    ));
    return allowed.contains(host.toLowerCase(Locale.ROOT));
  }
  private URL validateDirectUrl(String raw) throws Exception {
    URL url = new URL(raw);
    if (!"https".equalsIgnoreCase(url.getProtocol()) || url.getUserInfo() != null ||
        (url.getPort() != -1 && url.getPort() != 443) || url.getRef() != null ||
        !isAllowedDirectHost(url.getHost())) throw new SecurityException("Direct API host or URL is not allowed");
    return url;
  }
  @PluginMethod public void fetchPublicGet(PluginCall call) {
    final String rawUrl = call.getString("url", "");
    final JSObject suppliedHeaders = call.getObject("headers");
    final int timeoutMs = Math.max(700, Math.min(8000, call.getInt("timeoutMs", 4500)));
    if (rawUrl == null || rawUrl.length() > 4096) { call.reject("آدرس درخواست مستقیم نامعتبر یا بیش از حد طولانی است."); return; }
    new Thread(() -> {
      HttpURLConnection connection = null;
      try {
        URL current = validateDirectUrl(rawUrl);
        String originalHost = current.getHost().toLowerCase(Locale.ROOT);
        for (int redirect = 0; redirect <= 3; redirect++) {
          connection = (HttpURLConnection) current.openConnection();
          connection.setRequestMethod("GET");
          connection.setInstanceFollowRedirects(false);
          connection.setConnectTimeout(timeoutMs);
          connection.setReadTimeout(timeoutMs);
          connection.setUseCaches(false);
          // Match the known-good Android overlay transport: several public exchanges reject generic clients.
          connection.setRequestProperty("User-Agent", "CryptoRadarAI/3.24.46");
          connection.setRequestProperty("Accept", "application/json, application/rss+xml, application/xml, text/xml, */*");
          if (suppliedHeaders != null) {
            java.util.Iterator<String> keys = suppliedHeaders.keys();
            while (keys.hasNext()) {
              String key = keys.next();
              if (!"accept".equalsIgnoreCase(key) && !"x-cg-demo-api-key".equalsIgnoreCase(key)) continue;
              String value = suppliedHeaders.optString(key, "");
              if (value.length() > 512 || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) throw new SecurityException("Invalid direct request header");
              if ("x-cg-demo-api-key".equalsIgnoreCase(key) && !current.getHost().equalsIgnoreCase(originalHost)) continue;
              connection.setRequestProperty(key, value);
            }
          }
          int status = connection.getResponseCode();
          if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
            String location = connection.getHeaderField("Location");
            connection.disconnect(); connection = null;
            if (location == null || redirect == 3) throw new java.io.IOException("Direct API redirect limit exceeded");
            URL next = validateDirectUrl(new URL(current, location).toString());
            if (!next.getHost().equalsIgnoreCase(current.getHost())) {
              String query = current.getQuery();
              if (query != null && query.matches("(?i).*(api.?key|token|secret|access.?token).*")) throw new SecurityException("Refusing to forward credential-bearing query across hosts");
              originalHost = "";
            }
            current = next;
            continue;
          }
          InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
          ByteArrayOutputStream output = new ByteArrayOutputStream();
          if (stream != null) {
            try (InputStream input = stream) {
              byte[] buffer = new byte[8192]; int read, total = 0;
              while ((read = input.read(buffer)) != -1) {
                total += read; if (total > 2 * 1024 * 1024) throw new java.io.IOException("Direct API response exceeds 2 MB");
                output.write(buffer, 0, read);
              }
            }
          }
          String body = new String(output.toByteArray(), StandardCharsets.UTF_8);
          String contentType = connection.getContentType();
          call.resolve(new JSObject().put("status", status).put("body", body).put("contentType", contentType == null ? "" : contentType));
          return;
        }
        throw new java.io.IOException("Direct API redirect limit exceeded");
      } catch (Exception error) {
        call.reject("درخواست مستقیم از گوشی ناموفق بود: " + String.valueOf(error.getMessage()), error);
      } finally {
        if (connection != null) connection.disconnect();
      }
    }, "CryptoRadar-Direct-HTTP").start();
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
    if(!getContext().getSharedPreferences("radar_overlay",Context.MODE_PRIVATE).edit().putBoolean("enabled",true).commit()){call.reject("ذخیره وضعیت نمایشگر شناور ناموفق بود.");return;}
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
    getContext().getSharedPreferences("radar_overlay",Context.MODE_PRIVATE).edit().putBoolean("enabled",false).commit();
    TickerOverlayService.cancelScheduledRestart(getContext());
    Intent i=new Intent(getContext(),TickerOverlayService.class);
    i.setAction(TickerOverlayService.STOP);
    try{getContext().startService(i);}catch(RuntimeException ignored){getContext().stopService(new Intent(getContext(),TickerOverlayService.class));}
    call.resolve();
  }
  @PluginMethod public void overlayStatus(PluginCall call) {
    boolean enabled=getContext().getSharedPreferences("radar_overlay",Context.MODE_PRIVATE).getBoolean("enabled",false);
    call.resolve(new JSObject().put("enabled",enabled));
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
    if(filename==null || !filename.matches("[A-Za-z0-9._-]+\\.json") || content==null || content.isEmpty() || content.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>5*1024*1024) { call.reject("نام یا محتوای فایل پشتیبان معتبر نیست یا بیش از حد بزرگ است."); return; }
    try { Object parsed=new org.json.JSONTokener(content).nextValue(); if(!(parsed instanceof org.json.JSONObject)&&!(parsed instanceof org.json.JSONArray))throw new IllegalArgumentException("محتوای پشتیبان باید JSON باشد."); } catch(Exception invalidJson) { call.reject("ساختار فایل پشتیبان JSON معتبر نیست."); return; }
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


  @PluginMethod public void downloadApk(PluginCall call) {
    String url=call.getString("url"),filename=call.getString("filename");
    try {
      Uri uri=Uri.parse(url==null?"":url);
      String path=uri.getPath();
      java.util.regex.Matcher releasePath=java.util.regex.Pattern.compile("^/elshankarimi/crypto-radar-ai/releases/download/v?([0-9]+\\.[0-9]+\\.[0-9]+)/Crypto-Radar-AI-([0-9]+\\.[0-9]+\\.[0-9]+)\\.apk$").matcher(path==null?"":path);
      boolean validReleasePath=releasePath.matches()&&releasePath.group(1).equals(releasePath.group(2));
      if(!"https".equals(uri.getScheme())||!"github.com".equals(uri.getHost())||uri.getUserInfo()!=null||uri.getPort()!=-1||uri.getQuery()!=null||uri.getFragment()!=null||
        !validReleasePath||filename==null||!filename.equals("Crypto-Radar-AI-"+releasePath.group(1)+".apk")) { call.reject("آدرس یا نام فایل به‌روزرسانی معتبر نیست.");return; }
      android.app.DownloadManager manager=(android.app.DownloadManager)getContext().getSystemService(Context.DOWNLOAD_SERVICE);
      if(manager==null){call.reject("مدیر دانلود اندروید در دسترس نیست.");return;}
      android.app.DownloadManager.Request request=new android.app.DownloadManager.Request(uri)
        .setTitle("Crypto Radar AI "+filename.replace("Crypto-Radar-AI-","").replace(".apk",""))
        .setDescription("دریافت نسخه رسمی برنامه").setMimeType("application/vnd.android.package-archive")
        .setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        .setDestinationInExternalFilesDir(getContext(),android.os.Environment.DIRECTORY_DOWNLOADS,filename);
      call.resolve(new JSObject().put("downloadId",manager.enqueue(request)));
    } catch(Exception e){call.reject("شروع دریافت به‌روزرسانی ناموفق بود: "+e.getMessage(),e);}
  }
  @PluginMethod public void getApkDownloadStatus(PluginCall call) {
    long id=call.getData().optLong("downloadId",-1L);if(id<=0){call.reject("شناسه دانلود نامعتبر است.");return;}
    android.app.DownloadManager manager=(android.app.DownloadManager)getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    android.database.Cursor cursor=null;
    try {
      cursor=manager.query(new android.app.DownloadManager.Query().setFilterById(id));
      if(cursor==null||!cursor.moveToFirst()){call.reject("دانلود پیدا نشد.");return;}
      int status=cursor.getInt(cursor.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_STATUS));
      long downloaded=cursor.getLong(cursor.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
      long total=cursor.getLong(cursor.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
      int reason=cursor.getInt(cursor.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_REASON));
      call.resolve(new JSObject().put("status",status).put("downloaded",downloaded).put("total",total).put("reason",reason));
    } catch(Exception e){call.reject("بررسی وضعیت دانلود ناموفق بود: "+e.getMessage(),e);}finally{if(cursor!=null)cursor.close();}
  }
  @PluginMethod public void installDownloadedApk(PluginCall call) {
    long id=call.getData().optLong("downloadId",-1L);if(id<=0){call.reject("شناسه دانلود نامعتبر است.");return;}
    try {
      if(Build.VERSION.SDK_INT>=26&&!getContext().getPackageManager().canRequestPackageInstalls()){
        Intent settings=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getContext().getPackageName()));
        settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getContext().startActivity(settings);
        call.resolve(new JSObject().put("permissionRequired",true));return;
      }
      android.app.DownloadManager manager=(android.app.DownloadManager)getContext().getSystemService(Context.DOWNLOAD_SERVICE);
      Uri apk=manager.getUriForDownloadedFile(id);if(apk==null){call.reject("فایل APK هنوز آماده نصب نیست.");return;}
      Intent install=new Intent(Intent.ACTION_VIEW);install.setDataAndType(apk,"application/vnd.android.package-archive");
      install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_GRANT_READ_URI_PERMISSION);getContext().startActivity(install);
      call.resolve(new JSObject().put("launched",true));
    } catch(Exception e){call.reject("بازکردن نصب‌کننده اندروید ناموفق بود: "+e.getMessage(),e);}
  }

}
