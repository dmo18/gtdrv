package com.ssi18.palmjacked;

import com.getcapacitor.Plugin;

/** The default build: no ad library, no ad permissions, no plugin (docs/ADS.md). */
final class AdsModule {
    private AdsModule() { }

    static Class<? extends Plugin> plugin() {
        return null;
    }
}
