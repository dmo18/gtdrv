package com.ssi18.palmjacked;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Photos, replay clips and the run report's ZIP out of the game
 * (src/ui/fileout.js, src/ui/feedback.js). The WebView
 * has no share sheet and ignores download links, so the game copies the
 * file it made into the app's cache (write, in pieces) and then:
 *  - save: into the phone's gallery (Movies/Palmjacked or Pictures/Palmjacked)
 *    through MediaStore, no permission needed on Android 10 and newer; a ZIP
 *    goes to Download/Palmjacked the same way (it shows in the Files app);
 *  - share: Android's share sheet with the file (read access only for the
 *    app the player picks).
 * Nothing is uploaded by the game.
 */
@CapacitorPlugin(name = "ClipFiles")
public class ClipFilesPlugin extends Plugin {

    private static final String AUTHORITY_SUFFIX = ".clips";
    private static final String FOLDER = "Palmjacked";
    private static final long MAX_BYTES = 200L * 1024 * 1024;

    private File dir() {
        File d = new File(getContext().getCacheDir(), "clips");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** Only plain names the game makes (palmjacked-clip-3.mp4): never a path. */
    private static String cleanName(String name) {
        if (name == null || !name.matches("[A-Za-z0-9._-]{1,80}") || name.startsWith(".")) return null;
        return name;
    }

    private static boolean okMime(String mime) {
        return mime != null && (mime.startsWith("video/") || mime.startsWith("image/") || isZip(mime));
    }

    private static boolean isZip(String mime) {
        return mime != null && mime.split(";")[0].trim().equals("application/zip");
    }

    @PluginMethod
    public void write(PluginCall call) {
        String name = cleanName(call.getString("name"));
        String data = call.getString("data", "");
        boolean append = Boolean.TRUE.equals(call.getBoolean("append", false));
        if (name == null) {
            call.reject("bad name");
            return;
        }
        File f = new File(dir(), name);
        if (!append) {
            // A new file: clear clips from earlier sessions (the cache never grows past a few files).
            long stale = System.currentTimeMillis() - 30L * 60 * 1000;
            File[] old = dir().listFiles();
            if (old != null) for (File o : old) if (!o.getName().equals(name) && o.lastModified() < stale) o.delete();
        }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if ((append ? f.length() : 0) + bytes.length > MAX_BYTES) {
                call.reject("too big");
                return;
            }
            try (OutputStream out = new FileOutputStream(f, append)) {
                out.write(bytes);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("write failed");
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        String name = cleanName(call.getString("name"));
        String mime = call.getString("mime", "");
        if (name == null || !okMime(mime)) {
            call.reject("bad file");
            return;
        }
        File f = new File(dir(), name);
        if (!f.exists()) {
            call.reject("missing");
            return;
        }
        if (Build.VERSION.SDK_INT < 29) {
            // Android 9 and older need a storage permission for the gallery: the game shares the file instead.
            call.reject("old android");
            return;
        }
        boolean video = mime.startsWith("video/");
        boolean zip = isZip(mime);
        ContentResolver cr = getContext().getContentResolver();
        Uri coll = zip
            ? MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : video
            ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        String folder = zip ? Environment.DIRECTORY_DOWNLOADS : video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES;
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime.split(";")[0]);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, folder + "/" + FOLDER);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri item = null;
        try {
            item = cr.insert(coll, v);
            if (item == null) throw new IllegalStateException("no row");
            try (InputStream in = new FileInputStream(f); OutputStream out = cr.openOutputStream(item)) {
                if (out == null) throw new IllegalStateException("no stream");
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(item, done, null, null);
            JSObject r = new JSObject();
            r.put("where", zip ? "downloads" : "gallery");
            call.resolve(r);
        } catch (Exception e) {
            if (item != null) {
                try { cr.delete(item, null, null); } catch (Exception ignored) { }
            }
            call.reject("save failed");
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        String name = cleanName(call.getString("name"));
        String mime = call.getString("mime", "");
        if (name == null || !okMime(mime)) {
            call.reject("bad file");
            return;
        }
        File f = new File(dir(), name);
        if (!f.exists()) {
            call.reject("missing");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + AUTHORITY_SUFFIX, f);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime.split(";")[0]);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            String text = call.getString("text", "");
            if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, call.getString("title", "Palmjacked"));
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("share failed");
        }
    }
}
