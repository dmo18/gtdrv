package com.ssi18.billing;

import android.app.Activity;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryProductDetailsResult;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/**
 * Google Play Billing bridge for one-time products.
 *
 * It only reports what Play says. It never acknowledges, consumes or grants
 * anything: the purchase server verifies, acknowledges and signs records.
 * The one network exception is post(), which talks to a single HTTPS host
 * fixed at build time (BuildConfig.PURCHASE_SERVER_URL).
 *
 * Never log purchase tokens, account hashes or request and response bodies.
 */
@CapacitorPlugin(name = "Billing")
public class BillingPlugin extends Plugin {

    private static final Pattern PRODUCT_ID = Pattern.compile("^[a-z0-9][a-z0-9_.]{0,39}$");
    private static final Pattern ACCOUNT_HASH = Pattern.compile("^[0-9a-f]{64}$");
    private static final int MAX_PRODUCTS = 20;
    private static final String[] ALLOWED_PATHS = { "/v1/verify" };
    private static final int MAX_BODY_BYTES = 4096;
    private static final int MAX_RESPONSE_BYTES = 64 * 1024;
    private static final int TIMEOUT_MS = 10000;

    private BillingClient client;
    private ExecutorService executor;
    /** Base URL (https, no trailing slash), or null when not configured or invalid. */
    private String serverBase;

    private final Object lock = new Object();
    private final List<PluginCall> pendingConnects = new ArrayList<>();
    private boolean connecting = false;
    /** Product details from the last products() or buy() query, by id. */
    private final Map<String, ProductDetails> detailsById = new HashMap<>();

    @Override
    public void load() {
        executor = Executors.newSingleThreadExecutor();
        serverBase = checkServerUrl(readServerUrl());
        PurchasesUpdatedListener listener = this::onPurchasesUpdated;
        client = BillingClient.newBuilder(getContext())
            .setListener(listener)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
    }

    @Override
    protected void handleOnDestroy() {
        if (client != null) client.endConnection();
        if (executor != null) executor.shutdownNow();
        synchronized (lock) {
            for (PluginCall call : pendingConnects) resolveConnect(call, false, "unavailable");
            pendingConnects.clear();
            connecting = false;
        }
        super.handleOnDestroy();
    }

    // ---- connect ----------------------------------------------------------

    @PluginMethod
    public void connect(PluginCall call) {
        if (client.isReady()) {
            resolveConnect(call, true, "ok");
            return;
        }
        synchronized (lock) {
            pendingConnects.add(call);
            if (connecting) return;
            connecting = true;
        }
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                finishConnects(result.getResponseCode() == BillingResponseCode.OK, shortCode(result.getResponseCode()));
            }

            @Override
            public void onBillingServiceDisconnected() {
                // Automatic reconnection is enabled; just release waiting calls.
                finishConnects(false, "network");
            }
        });
    }

    private void finishConnects(boolean ready, String code) {
        List<PluginCall> calls;
        synchronized (lock) {
            calls = new ArrayList<>(pendingConnects);
            pendingConnects.clear();
            connecting = false;
        }
        for (PluginCall call : calls) resolveConnect(call, ready, code);
    }

    private static void resolveConnect(PluginCall call, boolean ready, String code) {
        JSObject ret = new JSObject();
        ret.put("ready", ready);
        ret.put("code", code);
        call.resolve(ret);
    }

    // ---- products ---------------------------------------------------------

    @PluginMethod
    public void products(final PluginCall call) {
        JSArray raw = call.getArray("ids");
        List<String> ids = new ArrayList<>();
        if (raw != null) {
            for (int i = 0; i < raw.length() && ids.size() < MAX_PRODUCTS; i++) {
                Object v = raw.opt(i);
                if (v instanceof String && PRODUCT_ID.matcher((String) v).matches() && !ids.contains(v)) {
                    ids.add((String) v);
                }
            }
        }
        if (ids.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("code", "ok");
            ret.put("items", new JSArray());
            call.resolve(ret);
            return;
        }
        queryDetails(ids, (code, list) -> {
            JSArray items = new JSArray();
            for (ProductDetails d : list) {
                ProductDetails.OneTimePurchaseOfferDetails offer = pickOffer(d);
                if (offer == null) continue;
                JSObject item = new JSObject();
                item.put("id", d.getProductId());
                item.put("title", d.getName());
                item.put("description", d.getDescription());
                item.put("price", offer.getFormattedPrice());
                item.put("priceMicros", offer.getPriceAmountMicros());
                item.put("currency", offer.getPriceCurrencyCode());
                items.put(item);
            }
            JSObject ret = new JSObject();
            ret.put("code", code);
            ret.put("items", items);
            call.resolve(ret);
        });
    }

    private interface DetailsCallback {
        void done(String code, List<ProductDetails> list);
    }

    private void queryDetails(List<String> ids, final DetailsCallback cb) {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : ids) {
            products.add(QueryProductDetailsParams.Product.newBuilder()
                .setProductId(id)
                .setProductType(ProductType.INAPP)
                .build());
        }
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(products)
            .build();
        client.queryProductDetailsAsync(params, (BillingResult result, QueryProductDetailsResult res) -> {
            List<ProductDetails> list = Collections.emptyList();
            if (result.getResponseCode() == BillingResponseCode.OK && res != null && res.getProductDetailsList() != null) {
                list = res.getProductDetailsList();
                synchronized (lock) {
                    for (ProductDetails d : list) detailsById.put(d.getProductId(), d);
                }
            }
            cb.done(shortCode(result.getResponseCode()), list);
        });
    }

    /**
     * The offer shown in products() and bought in buy(): the first entry of
     * the multi-offer list when present, otherwise the single default offer.
     */
    private static ProductDetails.OneTimePurchaseOfferDetails pickOffer(ProductDetails d) {
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = d.getOneTimePurchaseOfferDetailsList();
        if (offers != null && !offers.isEmpty()) return offers.get(0);
        return d.getOneTimePurchaseOfferDetails();
    }

    // ---- buy --------------------------------------------------------------

    @PluginMethod
    public void buy(final PluginCall call) {
        final String id = call.getString("id");
        final String accountHash = call.getString("accountHash");
        if (id == null || !PRODUCT_ID.matcher(id).matches()
            || accountHash == null || !ACCOUNT_HASH.matcher(accountHash).matches()) {
            resolveLaunch(call, false, "invalid");
            return;
        }
        ProductDetails cached;
        synchronized (lock) {
            cached = detailsById.get(id);
        }
        if (cached != null) {
            launch(call, cached, accountHash);
            return;
        }
        queryDetails(Collections.singletonList(id), (code, list) -> {
            ProductDetails found = null;
            for (ProductDetails d : list) if (id.equals(d.getProductId())) found = d;
            if (found == null) {
                resolveLaunch(call, false, "ok".equals(code) ? "unknown_product" : code);
                return;
            }
            launch(call, found, accountHash);
        });
    }

    private void launch(final PluginCall call, final ProductDetails details, final String accountHash) {
        final Activity activity = getActivity();
        if (activity == null) {
            resolveLaunch(call, false, "error");
            return;
        }
        activity.runOnUiThread(() -> {
          // An exception here would be uncaught on the UI thread and close the app.
          try {
            BillingFlowParams.ProductDetailsParams.Builder pb =
                BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details);
            ProductDetails.OneTimePurchaseOfferDetails offer = pickOffer(details);
            if (offer != null && offer.getOfferToken() != null) pb.setOfferToken(offer.getOfferToken());
            BillingFlowParams flow = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(pb.build()))
                .setObfuscatedAccountId(accountHash)
                .build();
            BillingResult result = client.launchBillingFlow(activity, flow);
            int rc = result.getResponseCode();
            resolveLaunch(call, rc == BillingResponseCode.OK, shortCode(rc));
          } catch (RuntimeException e) {
            resolveLaunch(call, false, "error");
          }
        });
    }

    private static void resolveLaunch(PluginCall call, boolean launched, String code) {
        JSObject ret = new JSObject();
        ret.put("launched", launched);
        ret.put("code", code);
        call.resolve(ret);
    }

    private void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        JSObject ev = new JSObject();
        ev.put("code", shortCode(result.getResponseCode()));
        ev.put("items", purchaseItems(purchases));
        notifyListeners("purchaseUpdate", ev);
    }

    // ---- purchases --------------------------------------------------------

    @PluginMethod
    public void purchases(final PluginCall call) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(ProductType.INAPP)
            .build();
        client.queryPurchasesAsync(params, (BillingResult result, List<Purchase> list) -> {
            JSObject ret = new JSObject();
            ret.put("code", shortCode(result.getResponseCode()));
            ret.put("items", result.getResponseCode() == BillingResponseCode.OK ? purchaseItems(list) : new JSArray());
            call.resolve(ret);
        });
    }

    private static JSArray purchaseItems(List<Purchase> purchases) {
        JSArray items = new JSArray();
        if (purchases == null) return items;
        for (Purchase p : purchases) {
            String state;
            int s = p.getPurchaseState();
            if (s == Purchase.PurchaseState.PURCHASED) state = "purchased";
            else if (s == Purchase.PurchaseState.PENDING) state = "pending";
            else continue;
            for (String product : p.getProducts()) {
                JSObject item = new JSObject();
                item.put("product", product);
                item.put("token", p.getPurchaseToken());
                item.put("state", state);
                item.put("acknowledged", p.isAcknowledged());
                items.put(item);
            }
        }
        return items;
    }

    private static String shortCode(int rc) {
        switch (rc) {
            case BillingResponseCode.OK: return "ok";
            case BillingResponseCode.USER_CANCELED: return "canceled";
            case BillingResponseCode.ITEM_ALREADY_OWNED: return "already_owned";
            case BillingResponseCode.BILLING_UNAVAILABLE: return "unavailable";
            case BillingResponseCode.SERVICE_UNAVAILABLE:
            case BillingResponseCode.NETWORK_ERROR:
            case BillingResponseCode.SERVICE_DISCONNECTED: return "network";
            default: return "error";
        }
    }

    // ---- post -------------------------------------------------------------

    @PluginMethod
    public void post(final PluginCall call) {
        if (serverBase == null) {
            resolvePost(call, false, 0, null, "not_configured");
            return;
        }
        final String path = call.getString("path");
        final String body = call.getString("body");
        boolean allowed = false;
        for (String p : ALLOWED_PATHS) if (p.equals(path)) allowed = true;
        if (!allowed || body == null) {
            resolvePost(call, false, 0, null, "invalid");
            return;
        }
        final byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BODY_BYTES) {
            resolvePost(call, false, 0, null, "too_large");
            return;
        }
        final String target = serverBase + path;
        try {
            executor.execute(() -> doPost(call, target, bytes));
        } catch (RuntimeException e) {
            resolvePost(call, false, 0, null, "error");
        }
    }

    private static void doPost(PluginCall call, String target, byte[] bytes) {
        HttpsURLConnection conn = null;
        try {
            URL url = new URL(target);
            if (!"https".equals(url.getProtocol())) {
                resolvePost(call, false, 0, null, "not_configured");
                return;
            }
            conn = (HttpsURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(TIMEOUT_MS);
            conn.setReadTimeout(TIMEOUT_MS);
            conn.setUseCaches(false);
            conn.setDoOutput(true);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Accept", "application/json");
            conn.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(bytes);
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = "";
            if (in != null) {
                try (InputStream s = in) {
                    text = readCapped(s);
                }
            }
            if (text == null) {
                resolvePost(call, false, status, null, "too_large");
                return;
            }
            resolvePost(call, status >= 200 && status < 300, status, text, null);
        } catch (Exception e) {
            // No details: messages may echo URLs or payload fragments.
            resolvePost(call, false, 0, null, "network");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** Reads UTF-8 text, or returns null when it exceeds MAX_RESPONSE_BYTES. */
    private static String readCapped(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] chunk = new byte[4096];
        int n;
        while ((n = in.read(chunk)) != -1) {
            if (buf.size() + n > MAX_RESPONSE_BYTES) return null;
            buf.write(chunk, 0, n);
        }
        return new String(buf.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void resolvePost(PluginCall call, boolean ok, int status, String body, String code) {
        JSObject ret = new JSObject();
        ret.put("ok", ok);
        ret.put("status", status);
        ret.put("body", body == null ? "" : body);
        if (code != null) ret.put("code", code);
        call.resolve(ret);
    }

    // ---- server URL -------------------------------------------------------

    /**
     * Reads BuildConfig.PURCHASE_SERVER_URL from the app module. Looked up by
     * the app package name so this plugin does not import the app package.
     */
    private String readServerUrl() {
        try {
            Class<?> cfg = Class.forName(getContext().getPackageName() + ".BuildConfig");
            Field f = cfg.getField("PURCHASE_SERVER_URL");
            Object v = f.get(null);
            return v instanceof String ? (String) v : "";
        } catch (Exception e) {
            return "";
        }
    }

    /** Accepts only https://host[:port][/base] with no user info, query or fragment. */
    static String checkServerUrl(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        try {
            URL url = new URL(raw);
            if (!"https".equals(url.getProtocol())) return null;
            if (url.getHost() == null || url.getHost().isEmpty()) return null;
            if (url.getUserInfo() != null || url.getQuery() != null || url.getRef() != null) return null;
            String base = raw;
            while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
            return base;
        } catch (Exception e) {
            return null;
        }
    }
}
