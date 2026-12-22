package com.ssi18.palmjacked;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.games.GamesClientStatusCodes;
import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.SnapshotsClient.DataOrConflict;
import com.google.android.gms.games.SnapshotsClient.SnapshotConflict;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

import org.json.JSONException;

/**
 * Cloud saves with Google Play Games saved games (docs/CLOUD_SAVES.md). It
 * only carries text: which save is newer and what the player is asked is
 * decided by the game (src/core/cloudsave.js).
 *
 * Nothing of Play Games starts before the player turns cloud saves on: the
 * library's own start-up provider is removed in the manifest, and a build
 * without a Play Games project id never starts it at all.
 */
@CapacitorPlugin(name = "PlayGamesSaves")
public class PlayGamesSavesPlugin extends Plugin {
    private static final String SAVE_NAME = "palmjacked-progress";
    private static final String PREFS = "cloudsaves", ON = "on";
    private static final int MAX_ROUNDS = 10; // resolving one conflict can show another

    private boolean started;

    @Override
    public void load() {
        if (configured() && prefs().getBoolean(ON, false)) start(); // before the activity resumes: the silent sign-in needs it
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private boolean configured() {
        return getContext().getString(R.string.game_services_project_id).matches("\\d{6,}");
    }

    private void start() {
        if (started) return;
        started = true;
        PlayGamesSdk.initialize(getContext().getApplicationContext());
    }

    private SnapshotsClient saves() {
        return PlayGames.getSnapshotsClient(getActivity());
    }

    @PluginMethod
    public void state(PluginCall call) {
        call.resolve(new JSObject().put("configured", configured()).put("enabled", prefs().getBoolean(ON, false)));
    }

    /** ask: the player tapped, so Google's sign-in may show. */
    @PluginMethod
    public void connect(PluginCall call) {
        if (!configured()) {
            call.reject("No Play Games id in this build", "FAILED");
            return;
        }
        boolean ask = Boolean.TRUE.equals(call.getBoolean("ask", false));
        start();
        GamesSignInClient client = PlayGames.getGamesSignInClient(getActivity());
        client.isAuthenticated()
            .continueWithTask(t -> {
                boolean in = t.isSuccessful() && t.getResult().isAuthenticated();
                return in || !ask ? t : client.signIn();
            })
            .continueWithTask(t -> {
                if (!t.isSuccessful() || !t.getResult().isAuthenticated()) throw new Refused("SIGNEDOUT");
                return PlayGames.getPlayersClient(getActivity()).getCurrentPlayerId();
            })
            .addOnSuccessListener(id -> {
                prefs().edit().putBoolean(ON, true).apply();
                call.resolve(new JSObject().put("player", id));
            })
            .addOnFailureListener(e -> fail(call, e));
    }

    /** Both sides of a conflict are returned and left as they are: only commit settles one. */
    @PluginMethod
    public void load(PluginCall call) {
        if (notStarted(call)) return;
        saves().open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MANUAL)
            .addOnSuccessListener(r -> {
                try {
                    JSArray out = new JSArray();
                    if (r.isConflict()) {
                        out.put(version(r.getConflict().getSnapshot()));
                        out.put(version(r.getConflict().getConflictingSnapshot()));
                    } else {
                        Snapshot s = r.getData();
                        JSObject v = version(s);
                        if (!v.getString("text", "").isEmpty()) out.put(v);
                        saves().discardAndClose(s);
                    }
                    call.resolve(new JSObject().put("versions", out));
                } catch (IOException e) {
                    fail(call, e);
                }
            })
            .addOnFailureListener(e -> fail(call, e));
    }

    private static byte[] bytes(Snapshot s) throws IOException {
        byte[] b = s.getSnapshotContents().readFully();
        return b == null ? new byte[0] : b;
    }

    private static JSObject version(Snapshot s) throws IOException {
        byte[] b = bytes(s);
        String device = s.getMetadata().getDeviceName();
        return new JSObject()
            .put("text", new String(b, StandardCharsets.UTF_8))
            .put("tag", SaveTags.of(b))
            .put("device", device == null ? "" : device);
    }

    /** Writes `text` only if everything in the cloud now is among `tags` (what the game has read). */
    @PluginMethod
    public void commit(PluginCall call) {
        if (notStarted(call)) return;
        String text = call.getString("text", "");
        if (text == null || text.isEmpty()) {
            call.reject("Nothing to save", "FAILED");
            return;
        }
        Set<String> seen = new HashSet<>();
        try {
            JSArray tags = call.getArray("tags", new JSArray());
            for (int i = 0; i < tags.length(); i++) seen.add(tags.getString(i));
        } catch (JSONException e) {
            fail(call, e);
            return;
        }
        Double score = call.getDouble("score", 0.0);
        SnapshotMetadataChange change = new SnapshotMetadataChange.Builder()
            .setDescription(call.getString("title", "Palmjacked progress"))
            .setProgressValue(score == null ? 0 : score.longValue())
            .build();
        byte[] data = text.getBytes(StandardCharsets.UTF_8);
        saves().open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MANUAL)
            .continueWithTask(t -> settle(t.getResult(ApiException.class), data, change, seen, 0))
            .continueWithTask(t -> {
                Snapshot s = t.getResult(Exception.class);
                if (!s.getSnapshotContents().writeBytes(data)) throw new Refused("FAILED");
                return saves().commitAndClose(s, change);
            })
            .addOnSuccessListener(m -> call.resolve())
            .addOnFailureListener(e -> fail(call, e));
    }

    /** An open snapshot with no conflict left, or a refusal when it holds something unread. */
    private Task<Snapshot> settle(DataOrConflict<Snapshot> r, byte[] data, SnapshotMetadataChange change, Set<String> seen, int round) throws Exception {
        if (!r.isConflict()) {
            Snapshot s = r.getData();
            // After a round here the content is ours.
            if (round == 0 && SaveTags.unseen(bytes(s), seen)) {
                saves().discardAndClose(s);
                throw new Refused("CHANGED");
            }
            return Tasks.forResult(s);
        }
        SnapshotConflict c = r.getConflict();
        if (SaveTags.unseen(bytes(c.getSnapshot()), seen) || SaveTags.unseen(bytes(c.getConflictingSnapshot()), seen)) throw new Refused("CHANGED");
        if (round >= MAX_ROUNDS || !c.getResolutionSnapshotContents().writeBytes(data)) throw new Refused("FAILED");
        seen.add(SaveTags.of(data)); // the next round may show our own answer as one side
        return saves().resolveConflict(c.getConflictId(), c.getSnapshot().getMetadata().getSnapshotId(), change, c.getResolutionSnapshotContents())
            .continueWithTask(t -> settle(t.getResult(ApiException.class), data, change, seen, round + 1));
    }

    @PluginMethod
    public void erase(PluginCall call) {
        if (notStarted(call)) return;
        saves().open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED)
            .continueWithTask(t -> saves().delete(t.getResult(ApiException.class).getData().getMetadata()))
            .addOnSuccessListener(id -> call.resolve())
            .addOnFailureListener(e -> fail(call, e));
    }

    /** The next start of the app leaves Play Games alone again. */
    @PluginMethod
    public void forget(PluginCall call) {
        prefs().edit().remove(ON).apply();
        call.resolve();
    }

    private boolean notStarted(PluginCall call) {
        if (started) return false;
        call.reject("Not connected", "SIGNEDOUT");
        return true;
    }

    private static final class Refused extends Exception {
        final String code;

        Refused(String code) {
            super(code);
            this.code = code;
        }
    }

    private static void fail(PluginCall call, Exception e) {
        String code = "FAILED";
        if (e instanceof Refused) code = ((Refused) e).code;
        else if (e instanceof ApiException) {
            switch (((ApiException) e).getStatusCode()) {
                case GamesClientStatusCodes.SIGN_IN_REQUIRED:
                    code = "SIGNEDOUT";
                    break;
                case GamesClientStatusCodes.NETWORK_ERROR:
                case GamesClientStatusCodes.TIMEOUT:
                case GamesClientStatusCodes.NETWORK_ERROR_NO_DATA:
                case GamesClientStatusCodes.NETWORK_ERROR_OPERATION_FAILED:
                    code = "OFFLINE";
                    break;
                default:
                    break;
            }
        }
        call.reject(e.getMessage() == null ? code : e.getMessage(), code);
    }
}
