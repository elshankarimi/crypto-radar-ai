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
    Intent i=new Intent(getContext(),TickerOverlayService.class);
    i.setAction(TickerOverlayService.START);
    i.putExtra("items",items==null?"[]":items.toString());
    if(Build.VERSION.SDK_INT>=26)getContext().startForegroundService(i);else getContext().startService(i);
    call.resolve();
  }
  @PluginMethod public void stopOverlay(PluginCall call) {
    Intent i=new Intent(getContext(),TickerOverlayService.class);
    i.setAction(TickerOverlayService.STOP);
    getContext().startService(i);
    call.resolve();
  }
}