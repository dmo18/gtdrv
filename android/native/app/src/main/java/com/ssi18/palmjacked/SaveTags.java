package com.ssi18.palmjacked;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collection;

/** The compare part of compare-and-swap for cloud saves: plain Java, tested without a phone. */
final class SaveTags {
    private SaveTags() {}

    /** A fingerprint of one saved text (SHA-256, hex). */
    static String of(byte[] data) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder s = new StringBuilder(d.length * 2);
            for (byte b : d) s.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
            return s.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // every Android has SHA-256
        }
    }

    static String of(String text) {
        return of(text.getBytes(StandardCharsets.UTF_8));
    }

    /** True when `data` holds something the game has not read yet, so it must not be written over. */
    static boolean unseen(byte[] data, Collection<String> seen) {
        return data != null && data.length > 0 && !seen.contains(of(data));
    }
}
