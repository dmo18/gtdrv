package com.ssi18.palmjacked;

import com.getcapacitor.Plugin;

/** The test-ads build (-PpalmjackedAds=test): Google's sample ads only (docs/ADS.md). */
final class AdsModule {
    private AdsModule() { }

    static Class<? extends Plugin> plugin() {
        return RewardedAdsPlugin.class;
    }
}
