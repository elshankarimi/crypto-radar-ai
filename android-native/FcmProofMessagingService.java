package com.cryptoradar.ai;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Handles FCM token proof even when the WebView has been stopped. */
public final class FcmProofMessagingService extends MessagingService {
  private static final String WORKER_ACK = "https://crypto-radar-alerts.love-elshan.workers.dev/api/fcm/ack";
  private static final String PREFS = "crypto_radar_private";

  @Override public void onMessageReceived(@NonNull RemoteMessage message) {
    super.onMessageReceived(message);
    Map<String,String> data = message.getData();
    if (!"fcm_token_proof".equals(data.get("cra_type"))) return;
    String challenge = data.get("cra_challenge");
    if (challenge == null || !challenge.matches("[a-f0-9]{64}")) return;
    acknowledgeChallenge(challenge);
  }

  private void acknowledgeChallenge(String challenge) {
    SharedPreferences prefs = getApplicationContext().getSharedPreferences(PREFS, MODE_PRIVATE);
    String deviceId = prefs.getString("device_id", "");
    String encrypted = prefs.getString("device_secret_enc", "");
    if (!deviceId.matches("[A-Za-z0-9_-]{20,80}") || encrypted.isEmpty()) return;
    HttpURLConnection connection = null;
    try {
      String secret = decryptDeviceSecret(encrypted);
      if (!secret.matches("[A-Za-z0-9_-]{43}")) return;
      for (int attempt = 0; attempt < 3; attempt++) {
        try {
          connection = (HttpURLConnection) new URL(WORKER_ACK).openConnection();
          connection.setRequestMethod("POST");
          connection.setConnectTimeout(4000);
          connection.setReadTimeout(5000);
          connection.setInstanceFollowRedirects(false);
          connection.setDoOutput(true);
          connection.setRequestProperty("Content-Type", "application/json");
          connection.setRequestProperty("X-Device-Id", deviceId);
          connection.setRequestProperty("X-Device-Secret", secret);
          byte[] body = ("{\\"challenge\\":\\""+challenge+"\\"}").getBytes(StandardCharsets.UTF_8);
          connection.setFixedLengthStreamingMode(body.length);
          try (OutputStream output = connection.getOutputStream()) { output.write(body); }
          int status = connection.getResponseCode();
          if (status >= 200 && status < 300) return;
          if (status != 429 && status < 500) return;
        } catch (Exception ignored) {
          // A short bounded retry handles transient mobile-network failures.
        } finally {
          if (connection != null) { connection.disconnect(); connection = null; }
        }
        try { Thread.sleep(250L * (attempt + 1)); } catch (InterruptedException interrupted) {
          Thread.currentThread().interrupt();
          return;
        }
      }
    } catch (Exception ignored) {
      // Never log device credentials or the one-time challenge.
    } finally {
      if (connection != null) connection.disconnect();
    }
  }

  private String decryptDeviceSecret(String packedValue) throws Exception {
    byte[] packed = Base64.decode(packedValue, Base64.NO_WRAP);
    if (packed.length < 29) throw new java.security.GeneralSecurityException("invalid encrypted secret");
    byte[] iv = java.util.Arrays.copyOfRange(packed, 0, 12);
    byte[] encrypted = java.util.Arrays.copyOfRange(packed, 12, packed.length);
    KeyStore store = KeyStore.getInstance("AndroidKeyStore");
    store.load(null);
    SecretKey key = (SecretKey) store.getKey("crypto_radar_device_secret_v1", null);
    if (key == null) throw new java.security.GeneralSecurityException("device key unavailable");
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
    return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
  }
}
