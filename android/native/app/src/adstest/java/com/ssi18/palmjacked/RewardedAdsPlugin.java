package com.ssi18.palmjacked;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import androidx.annotation.NonNull;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.ads.mobile.sdk.MobileAds;
import com.google.android.libraries.ads.mobile.sdk.common.AdLoadCallback;
import com.google.android.libraries.ads.mobile.sdk.common.AdRequest;
import com.google.android.libraries.ads.mobile.sdk.common.FullScreenContentError;
import com.google.android.libraries.ads.mobile.sdk.common.LoadAdError;
import com.google.android.libraries.ads.mobile.sdk.common.RequestConfiguration;
import com.google.android.libraries.ads.mobile.sdk.initialization.InitializationConfig;
import com.google.android.libraries.ads.mobile.sdk.rewarded.RewardedAd;
import com.google.android.libraries.ads.mobile.sdk.rewarded.RewardedAdEventCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

/**
 * Optional rewarded videos (src/core/nativeads.js). Nothing is requested
 * from Google until the player taps a video button:
 *  - prepare: consent (only where the law asks for it), then load one video;
 *  - show: play it, answering "rewarded" only after the SDK's own
 *    earned-reward callback, "canceled" when closed early, else "failed";
 *  - cancel: the player went back to driving, so no form may open any more.
 * Only Google's public sample ids are here. Live ids need the owner's
 * explicit approval and a reviewed change (docs/ADS.md).
 */
@CapacitorPlugin(name = "RewardedAds")
public class RewardedAdsPlugin extends Plugin {

    // https://developers.google.com/admob/android/test-ads
    private static final String APP_ID = "ca-app-pub-3940256099942544~3347511713";
    private static final String UNIT_ID = "ca-app-pub-3940256099942544/5224354917";
    private static final String TAG = "RewardedAds";
    private static final long CONSENT_MS = 15_000;
    private static final long LOAD_MS = 30_000; // the first load of a session is the slow one; the player can leave any time
    private static final long FRESH_MS = 55L * 60 * 1000; // a loaded ad expires after an hour
    private static final long LOST_MS = 3_000;

    // Everything below is touched on the main thread only (SDK callbacks come from others).
    private final Handler main = new Handler(Looper.getMainLooper());
    private RewardedAd ad;
    private long loadedAt;
    private PluginCall prepareCall;
    private PluginCall showCall;
    private boolean preparing;   // consent or load under way
    private boolean loading;
    private boolean wanted;      // the player is still waiting in the menu
    private boolean consentAsked;
    private boolean initialized;
    private boolean earned;
    private int step;            // a timer or callback of an earlier step is ignored

    private static JSObject result(String code) {
        JSObject r = new JSObject();
        r.put("result", code);
        return r;
    }

    private ConsentInformation consent() {
        return UserMessagingPlatform.getConsentInformation(getContext());
    }

    private boolean privacyOptionsRequired() {
        return consent().getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    /** Local facts only: no request leaves the phone. */
    @PluginMethod
    public void status(PluginCall call) {
        main.post(() -> {
            JSObject r = new JSObject();
            r.put("mode", "test");
            r.put("privacyOptions", privacyOptionsRequired());
            call.resolve(r);
        });
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        main.post(() -> {
            if (showCall != null) {
                call.resolve(result("failed"));
                return;
            }
            if (prepareCall != null) prepareCall.resolve(result("canceled"));
            prepareCall = call;
            wanted = true;
            if (ad != null && SystemClock.elapsedRealtime() - loadedAt < FRESH_MS) {
                finishPrepare("ready");
                return;
            }
            ad = null;
            if (preparing) return; // the step under way answers this call
            preparing = true;
            if (consentAsked) afterConsent();
            else askConsent();
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        main.post(() -> {
            wanted = false;
            if (prepareCall != null) {
                prepareCall.resolve(result("canceled"));
                prepareCall = null;
            }
            call.resolve();
        });
    }

    private void finishPrepare(String code) {
        preparing = false;
        step++;
        if (prepareCall != null) {
            JSObject r = result(code);
            r.put("privacyOptions", privacyOptionsRequired());
            prepareCall.resolve(r);
            prepareCall = null;
        }
    }

    private void askConsent() {
        final int mine = ++step;
        main.postDelayed(() -> { if (mine == step) finishPrepare("failed"); }, CONSENT_MS);
        ConsentRequestParameters params = new ConsentRequestParameters.Builder().setAdMobAppId(APP_ID).build();
        consent().requestConsentInfoUpdate(getActivity(), params, () -> main.post(() -> {
            if (mine != step) return;
            if (consent().getConsentStatus() != ConsentInformation.ConsentStatus.REQUIRED) {
                consentAsked = true;
                afterConsent();
                return;
            }
            UserMessagingPlatform.loadConsentForm(getContext(), form -> main.post(() -> {
                if (mine != step) return;
                step++; // the player may read the form as long as they like
                if (!wanted || getActivity() == null || getActivity().isFinishing()) {
                    finishPrepare("canceled"); // back to driving: never open a form over the game
                    return;
                }
                form.show(getActivity(), error -> main.post(() -> {
                    consentAsked = error == null;
                    afterConsent();
                }));
            }), error -> main.post(() -> {
                if (mine == step) afterConsent();
            }));
        }), error -> main.post(() -> {
            // No answer (offline, or no message set up): a choice from an earlier session still counts.
            Log.w(TAG, "consent update: " + error.getErrorCode() + " " + error.getMessage());
            if (mine == step) afterConsent();
        }));
    }

    private void afterConsent() {
        if (!consent().canRequestAds()) {
            finishPrepare("consent");
            return;
        }
        final int mine = ++step;
        main.postDelayed(() -> { if (mine == step) finishPrepare("failed"); }, LOAD_MS);
        if (loading) return; // a slow earlier load is still coming
        loading = true;
        final android.content.Context app = getContext().getApplicationContext();
        final boolean init = !initialized;
        initialized = true;
        new Thread(() -> {
            try {
                if (init) {
                    RequestConfiguration rc = new RequestConfiguration.Builder()
                        .setMaxAdContentRating(RequestConfiguration.MaxAdContentRating.MAX_AD_CONTENT_RATING_T)
                        // Players may be 13: no personalized ads, no location, until the owner decides otherwise.
                        .setPublisherPrivacyPersonalizationState(
                            RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED)
                        .setCoarseLocationCollectionEnabled(false)
                        .build();
                    MobileAds.initialize(app, new InitializationConfig.Builder(APP_ID)
                        .setRequestConfiguration(rc).disableSdkCrashReporting().build());
                }
                RewardedAd.load(new AdRequest.Builder(UNIT_ID).build(), new AdLoadCallback<RewardedAd>() {
                    @Override
                    public void onAdLoaded(@NonNull RewardedAd loaded) {
                        main.post(() -> loaded(loaded));
                    }

                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError error) {
                        Log.w(TAG, "load: " + error.getCode() + " " + error.getMessage());
                        main.post(() -> loaded(null));
                    }
                });
            } catch (RuntimeException e) {
                Log.w(TAG, "load", e);
                main.post(() -> loaded(null));
            }
        }, "palmjacked-ads").start();
    }

    private void loaded(RewardedAd got) {
        loading = false;
        if (got != null) {
            ad = got;
            loadedAt = SystemClock.elapsedRealtime();
        }
        if (preparing) finishPrepare(got != null ? "ready" : "failed");
    }

    @PluginMethod
    public void show(PluginCall call) {
        main.post(() -> {
            final RewardedAd now = ad;
            if (now == null || showCall != null || getActivity() == null) {
                call.resolve(result("failed"));
                return;
            }
            ad = null; // one video, one showing
            showCall = call;
            earned = false;
            now.setAdEventCallback(new RewardedAdEventCallback() {
                @Override
                public void onAdDismissedFullScreenContent() {
                    main.post(() -> settle(call, earned ? "rewarded" : "canceled"));
                }

                @Override
                public void onAdFailedToShowFullScreenContent(@NonNull FullScreenContentError error) {
                    Log.w(TAG, "show: " + error.getCode() + " " + error.getMessage());
                    main.post(() -> settle(call, "failed"));
                }
            });
            now.setImmersiveMode(true);
            try {
                now.show(getActivity(), item -> main.post(() -> { if (showCall == call) earned = true; }));
            } catch (RuntimeException e) {
                Log.w(TAG, "show", e);
                settle(call, "failed");
            }
        });
    }

    /** One answer per showing: a repeated or late callback finds showCall changed. */
    private void settle(PluginCall call, String code) {
        if (showCall != call) return;
        showCall = null;
        call.resolve(result(code));
    }

    /** The game is in front again: if the video never said it closed, close the matter ourselves. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        final PluginCall call = showCall;
        if (call != null) main.postDelayed(() -> settle(call, earned ? "rewarded" : "canceled"), LOST_MS);
    }

    /** The player's way back into the consent choices, where the law asks for one. */
    @PluginMethod
    public void privacyOptions(PluginCall call) {
        main.post(() -> {
            if (getActivity() == null) {
                call.resolve(result("failed"));
                return;
            }
            UserMessagingPlatform.showPrivacyOptionsForm(getActivity(), error -> {
                ad = null; // loaded under the earlier choice
                call.resolve(result(error == null ? "ok" : "failed"));
            });
        });
    }
}
