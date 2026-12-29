# Crypto Radar AI — Privacy notice draft

> **DRAFT — NOT FOR PUBLICATION.** This document is a technical draft based on repository documentation. It is not legal advice or a completed jurisdiction-specific privacy notice. The app owner must confirm every item marked **OWNER CONFIRMATION REQUIRED**, review current third-party terms, and obtain appropriate legal review before publishing it.

**Effective date:** [OWNER CONFIRMATION REQUIRED]

**Data controller / publisher:** Elshan Karimi  
**Controller postal address:** Not provided. The owner has not supplied a public postal address; do not publish a guessed address.

**Privacy and project contact:** love.elshan@gmail.com  
**Contact monitoring and response process:** The owner-provided email is listed as the contact. Inbox monitoring and response times have not yet been independently confirmed.

## 1. What the app does

Crypto Radar AI is an Android cryptocurrency market-monitoring and analysis application. It retrieves public market information, displays technical and research indicators, and offers optional cloud-backed alerts and on-demand AI analysis. It is not an exchange, wallet, broker, or trading service.

## 2. Information processed

Depending on which features are used, the app and its service providers may process:

- **Public market requests:** asset symbols, exchange pairs, token contract addresses, selected timeframes, and related request metadata.
- **Network metadata:** a public IP address may be visible to a market-data provider when the handset contacts it directly, or to Cloudflare when a Worker endpoint is used. Cloudflare may use IP-derived information for rate limiting. The app's Worker routing indicator is a binary `vpn` / `fallback` value; repository documentation says it does not include Wi-Fi names, cellular identifiers, VPN provider names, or precise location.
- **Local app data:** watchlists, alert rules, preferences, dashboard layout, and signal-journal entries are stored on the device.
- **Optional cloud alert data:** if the user separately enables cloud alert sync, the app can send the watchlist, enabled alert rules, selected news/summary settings, and notification preferences to the Worker.
- **Device and push data:** optional cloud notification enrollment processes a random device ID, a device secret (the Worker stores a hash for authentication), and an FCM registration token. The token is stored for push delivery.
- **AI request context:** when the user requests AI analysis, selected asset identifiers, market/timeframe data, candles, indicators, and available research context may be sent to the Worker and configured AI provider(s). Repository security documentation says local learning profiles and trading-performance statistics are not included.
- **Encrypted backups:** backups are created and imported locally. The app's documented encrypted export uses AES-256-GCM and a passphrase-derived key. Backup files are not uploaded by the app as part of the described flow.

The app does not require a human account or exchange login and does not place trades. It does not currently offer integrations that let other third-party apps or services connect to, control, or use Crypto Radar AI as a platform. This does not mean the app makes no network requests: market-data providers, Cloudflare endpoints, Firebase Cloud Messaging, and configured AI providers may still receive feature-specific requests when the relevant features are used.

## 3. Where information is processed

Depending on feature and network conditions, service providers may include:

- Public market-data, chart, token research, news, and unlock-data providers contacted directly by the handset.
- Cloudflare Workers, Durable Objects, KV, queues, and related infrastructure for optional cloud services, release metadata, operational endpoints, or explicitly documented fallback routes.
- Firebase Cloud Messaging for push notification delivery.
- The AI model providers configured by the service operator for on-demand analysis.

**OWNER CONFIRMATION REQUIRED:** verify the exact provider list, applicable provider terms, processing regions, and any analytics/crash-reporting/diagnostics SDKs against the shipped APK and deployed Worker. No third-party app integration is currently intended. Do not confuse this with the market-data and infrastructure providers that the app itself contacts. Do not claim that no data is processed merely because the app has no user account.

## 4. Purposes

Information may be processed to provide market quotes and analysis, synchronize optional alert settings, authenticate an installation for cloud features, deliver notifications, protect endpoints against abuse, maintain service reliability, and troubleshoot failures.

## 5. Legal basis and choices

**OWNER CONFIRMATION REQUIRED:** identify the applicable legal bases for each processing purpose in the jurisdictions where the app is distributed. Where consent is used, explain how to grant and withdraw it. Cloud alert sync is documented as separately opt-in and can be disabled in the alert panel. Android notification permission is separate from cloud-sync consent.

Users can avoid optional cloud alert sync and AI requests by not enabling or invoking those features. Local market-data requests still expose requested public asset identifiers and network metadata to the selected public providers.

## 6. Retention and deletion

Local app data remains on the device until the user clears app data or uninstalls the app, subject to Android backup/device behavior. Encrypted backup files remain wherever the user saves or shares them.

The repository documents an authenticated unregister flow intended to delete an installation's FCM token, cloud configuration, and registry record when cloud alert sync is disabled. It does not delete local watchlists or local alert rules.

**OWNER CONFIRMATION REQUIRED:** specify actual retention periods and deletion procedures for Cloudflare logs, Durable Object data, FCM tokens, AI provider request data, security logs, and support communications. Confirm deletion propagation and any provider/legal retention exceptions. Do not promise immediate or complete deletion until verified operationally.

## 7. Security

The repository documents Android Keystore protection for the per-installation device secret, encrypted backup exports, authenticated cloud configuration routes, rate limiting, secret storage in Cloudflare Worker secrets, and restrictions on the native direct-HTTP host allowlist. These are engineering controls, not a guarantee that every risk is eliminated or an independent security certification.

Users should protect their devices and encrypted backup passphrases and should not share device secrets, FCM tokens, API keys, or unencrypted backups.

## 8. Children

**OWNER CONFIRMATION REQUIRED:** state the intended minimum age and any child-specific handling after reviewing applicable distribution and privacy requirements.

## 9. International processing and third-party services

Some providers may process data outside the user's country. **OWNER CONFIRMATION REQUIRED:** identify relevant countries/regions and the applicable safeguards, if any, based on the current provider contracts and account configuration.

Third-party providers operate under their own privacy notices and terms. The app owner must link to the current notices for the providers actually enabled in production.

## 10. Changes and contact

The owner should publish a dated change history and provide a monitored privacy contact. Add the final public privacy-notice URL to the app's store listing and any distribution page before broad release.

---

## Owner completion checklist

- [x] Record the responsible publisher name (Elshan Karimi); no postal address was supplied, and none has been invented.
- [x] Add the owner-provided public contact email (love.elshan@gmail.com); inbox monitoring and response process remain to be confirmed.
- [ ] Confirm target distribution countries, minimum age, and applicable legal bases. No jurisdiction is assumed.
- [ ] Inventory the shipped APK and deployed Worker for all SDKs, telemetry, analytics, crash reporting, and network destinations.
- [ ] Confirm the exact AI provider routing and provider retention/opt-out settings.
- [ ] Confirm Cloudflare/Firebase regions, terms, log retention, and deletion behavior.
- [ ] Confirm the current cloud-sync consent UI and authenticated unregister behavior on-device.
- [ ] Define retention periods and a user rights request/deletion process.
- [ ] Review third-party terms and publish required links.
- [ ] Obtain legal review and publish this notice at a stable HTTPS URL.
