package com.ssi18.palmjacked;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.junit.Test;

public class SaveTagsTest {
    private static byte[] b(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    @Test
    public void tagIsSha256() {
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", SaveTags.of("abc"));
    }

    @Test
    public void onlyReadContentMayBeReplaced() {
        assertFalse(SaveTags.unseen(b(""), Collections.emptySet()));
        assertFalse(SaveTags.unseen(null, Collections.emptySet()));
        assertTrue(SaveTags.unseen(b("abc"), Collections.emptySet()));
        assertFalse(SaveTags.unseen(b("abc"), Collections.singleton(SaveTags.of("abc"))));
        assertTrue(SaveTags.unseen(b("abd"), Collections.singleton(SaveTags.of("abc"))));
    }
}
