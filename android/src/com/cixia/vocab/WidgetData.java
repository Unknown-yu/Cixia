package com.cixia.vocab;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Random;
import java.util.Set;

/**
 * Reads the same vocab-state.json the app writes, exposes weighted picks for the home widget.
 * Package-private, no Android UI, no lambdas (built with -source 8 + bootclasspath android.jar).
 */
final class WidgetData {

    static final class Word {
        String lemma = "";
        String phon = "";
        String pos = "";
        String cn = "";
        int weight = 1;
    }

    private static List<Word> cache;
    private static long cacheAt;
    private static final long CACHE_MS = 45000L;

    private WidgetData() {
    }

    private static String readStateRaw(Context c) {
        File f = new File(c.getFilesDir(), "vocab-state.json");
        if (!f.exists() || f.length() == 0) return "";
        FileInputStream in = null;
        try {
            in = new FileInputStream(f);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), "UTF-8");
        } catch (Exception e) {
            return "";
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    static List<Word> words(Context c) {
        long now = System.currentTimeMillis();
        if (cache != null && now - cacheAt < CACHE_MS) return cache;

        List<Word> out = new ArrayList<Word>();
        String raw = readStateRaw(c);
        if (raw.length() == 0) {
            cache = out;
            cacheAt = now;
            return out;
        }
        try {
            JSONObject st = new JSONObject(raw);
            JSONObject words = null;
            JSONObject decks = st.optJSONObject("decks");
            JSONObject settings = st.optJSONObject("settings");
            String active = settings == null ? "" : settings.optString("activeDeck", "");
            JSONObject deck = null;
            if (decks != null && decks.length() > 0) {
                if (active.length() > 0) deck = decks.optJSONObject(active);
                if (deck == null) {
                    Iterator<String> it = decks.keys();
                    if (it.hasNext()) deck = decks.optJSONObject(it.next());
                }
            }
            if (deck != null) words = deck.optJSONObject("words");
            if (words == null) words = st.optJSONObject("words");
            if (words != null) {
                Iterator<String> it = words.keys();
                while (it.hasNext()) {
                    String key = it.next();
                    JSONObject w = words.optJSONObject(key);
                    if (w == null) continue;
                    Word x = new Word();
                    x.lemma = w.optString("lemma", key);
                    x.weight = Math.max(1, w.optInt("weight", 1));
                    JSONObject ph = w.optJSONObject("phonetic");
                    if (ph != null) {
                        String uk = ph.optString("uk", "");
                        String us = ph.optString("us", "");
                        x.phon = uk.length() > 0 ? uk : us;
                    }
                    org.json.JSONArray senses = w.optJSONArray("senses");
                    if (senses != null && senses.length() > 0) {
                        JSONObject s0 = senses.optJSONObject(0);
                        if (s0 != null) {
                            x.pos = s0.optString("pos", "");
                            x.cn = s0.optString("cn", "");
                        }
                    }
                    if (x.cn.length() == 0) x.cn = "";
                    if (x.lemma.length() > 0) out.add(x);
                }
            }
        } catch (Exception e) {
            out = new ArrayList<Word>();
        }
        cache = out;
        cacheAt = now;
        return out;
    }

    /** Weighted random pick; avoid contains lemmas that were just shown. */
    static Word pick(Context c, Set<String> avoid) {
        List<Word> all = words(c);
        if (all.isEmpty()) return null;
        if (avoid == null) avoid = new HashSet<String>();
        for (int attempt = 0; attempt < 6; attempt++) {
            double total = 0;
            for (int i = 0; i < all.size(); i++) {
                Word w = all.get(i);
                if (avoid.contains(w.lemma)) continue;
                total += Math.pow(w.weight, 1.2);
            }
            if (total <= 0) break;
            double r = new Random().nextDouble() * total;
            double acc = 0;
            Word last = null;
            for (int i = 0; i < all.size(); i++) {
                Word w = all.get(i);
                if (avoid.contains(w.lemma)) continue;
                acc += Math.pow(w.weight, 1.2);
                last = w;
                if (r <= acc) return w;
            }
            if (last != null) return last;
        }
        Word fallback = all.get(new Random().nextInt(all.size()));
        if (avoid.contains(fallback.lemma)) {
            for (int i = 0; i < all.size(); i++) {
                if (!avoid.contains(all.get(i).lemma)) return all.get(i);
            }
        }
        return fallback;
    }

    static Word byLemma(Context c, String lemma) {
        List<Word> all = words(c);
        for (int i = 0; i < all.size(); i++) {
            if (all.get(i).lemma.equalsIgnoreCase(lemma)) return all.get(i);
        }
        return null;
    }

    static String fmtPhon(Word w) {
        if (w == null || w.phon == null || w.phon.length() == 0) return "";
        String p = w.phon.trim();
        if (p.startsWith("/") || p.startsWith("[")) return p;
        return "/" + p + "/";
    }
}
