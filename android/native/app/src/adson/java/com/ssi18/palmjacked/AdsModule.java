package com.ssi18.palmjacked;

import com.getcapacitor.Plugin;

/** A build with ads (-PpalmjackedAds=test or live, docs/ADS.md). */
final class AdsModule {
    private AdsModule() { }

    static Class<? extends Plugin> plugin() {
        return RewardedAdsPlugin.class;
    }
}
