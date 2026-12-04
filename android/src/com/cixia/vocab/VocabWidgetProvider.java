package com.cixia.vocab;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.RemoteViews;

import java.util.HashSet;
import java.util.Set;

/**
 * Home screen widget: card mode (one weighted word) or list mode (scrollable rows).
 * Tap the card / a row opens the app on that word. "换一个" picks another weighted word.
 */
public class VocabWidgetProvider extends AppWidgetProvider {

    static final String ACTION_NEXT = "com.cixia.vocab.widget.NEXT";
    static final String ACTION_MODE = "com.cixia.vocab.widget.MODE";
    static final String EXTRA_APPWIDGET_ID_ACTION = "appWidgetIdAction";

    private static final String PREF = "cixia_widget";
    private static final long ROTATE_MS = 25L * 60L * 1000L;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    static String modeOf(Context c, int id) {
        return prefs(c).getString("mode_" + id, "card");
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int i = 0; i < ids.length; i++) {
            int id = ids[i];
            boolean stale = System.currentTimeMillis() - prefs(context).getLong("at_" + id, 0L) > ROTATE_MS;
            if (stale || prefs(context).getString("lemma_" + id, "").length() == 0) {
                nextCard(context, id);
            }
            render(context, mgr, id);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent == null ? null : intent.getAction();
        if (action == null) return;
        if (ACTION_NEXT.equals(action)) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID);
            if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return;
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if ("list".equals(modeOf(context, id))) {
                prefs(context).edit().putInt("batch_" + id, prefs(context).getInt("batch_" + id, 0) + 1).apply();
                mgr.notifyAppWidgetViewDataChanged(id, R.id.w_list);
            } else {
                nextCard(context, id);
                render(context, mgr, id);
            }
            return;
        }
        if (ACTION_MODE.equals(action)) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID);
            if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return;
            String now = "list".equals(modeOf(context, id)) ? "card" : "list";
            prefs(context).edit().putString("mode_" + id, now).apply();
            render(context, AppWidgetManager.getInstance(context), id);
        }
    }

    private static void nextCard(Context c, int id) {
        Set<String> avoid = new HashSet<String>();
        String last = prefs(c).getString("lemma_" + id, "");
        if (last.length() > 0) avoid.add(last);
        // 2 小时去重：recent 存 "lemma:时间戳;lemma:时间戳"
        long now = System.currentTimeMillis();
        String recent = prefs(c).getString("recent", "");
        StringBuilder keep = new StringBuilder();
        if (recent.length() > 0) {
            String[] parts = recent.split(";");
            for (int i = 0; i < parts.length; i++) {
                int at = parts[i].lastIndexOf(':');
                if (at <= 0) continue;
                String lm = parts[i].substring(0, at);
                long ts;
                try {
                    ts = Long.parseLong(parts[i].substring(at + 1));
                } catch (Exception e) {
                    continue;
                }
                if (now - ts < 2L * 60L * 60L * 1000L) {
                    avoid.add(lm);
                    keep.append(lm).append(':').append(ts).append(';');
                }
            }
        }
        WidgetData.Word w = WidgetData.pick(c, avoid);
        SharedPreferences.Editor e = prefs(c).edit();
        e.putString("lemma_" + id, w == null ? "" : w.lemma);
        e.putLong("at_" + id, now);
        if (w != null) {
            String entry = w.lemma + ":" + now + ";";
            String all = keep.toString();
            if (all.length() > 3000) all = all.substring(all.length() - 3000);
            e.putString("recent", all + entry);
        }
        e.apply();
    }

    static void render(Context context, AppWidgetManager mgr, int id) {
        if ("list".equals(modeOf(context, id))) {
            renderList(context, mgr, id);
        } else {
            renderCard(context, mgr, id);
        }
    }

    private static PendingIntent actionIntent(Context c, int id, String action) {
        Intent i = new Intent(c, VocabWidgetProvider.class);
        i.setAction(action);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, id * 10 + (ACTION_NEXT.equals(action) ? 1 : 2), i, flags);
    }

    private static PendingIntent openIntent(Context c, int id, String lemma) {
        Intent i = new Intent(c, MainActivity.class);
        i.putExtra("lemma", lemma);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(c, id * 10 + 5, i, flags);
    }

    private static void renderCard(Context context, AppWidgetManager mgr, int id) {
        RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_card);
        String lemma = prefs(context).getString("lemma_" + id, "");
        WidgetData.Word w = WidgetData.byLemma(context, lemma);
        if (w == null) {
            w = WidgetData.pick(context, null);
            if (w != null) {
                prefs(context).edit().putString("lemma_" + id, w.lemma).apply();
            }
        }
        if (w == null) {
            rv.setTextViewText(R.id.w_word, context.getString(R.string.widget_empty));
            rv.setTextViewText(R.id.w_phon, "");
            rv.setTextViewText(R.id.w_def, "");
            rv.setTextViewText(R.id.w_meta, "");
            rv.setOnClickPendingIntent(R.id.w_word, openIntent(context, id, ""));
        } else {
            rv.setTextViewText(R.id.w_word, w.lemma);
            rv.setTextViewText(R.id.w_phon, WidgetData.fmtPhon(w));
            rv.setTextViewText(R.id.w_def, (w.pos.length() > 0 ? w.pos + "  " : "") + w.cn);
            rv.setTextViewText(R.id.w_meta,
                    context.getString(R.string.widget_weight, Integer.valueOf(w.weight)));
            rv.setOnClickPendingIntent(R.id.w_word, openIntent(context, id, w.lemma));
            rv.setOnClickPendingIntent(R.id.w_def, openIntent(context, id, w.lemma));
        }
        rv.setOnClickPendingIntent(R.id.w_next, actionIntent(context, id, ACTION_NEXT));
        rv.setOnClickPendingIntent(R.id.w_mode, actionIntent(context, id, ACTION_MODE));
        mgr.updateAppWidget(id, rv);
    }

    private static void renderList(Context context, AppWidgetManager mgr, int id) {
        RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_list);
        Intent svc = new Intent(context, VocabWidgetService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        svc.putExtra("batch", prefs(context).getInt("batch_" + id, 0) + id);
        svc.setData(Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME)));

        rv.setRemoteAdapter(R.id.w_list, svc);
        boolean empty = WidgetData.words(context).isEmpty();
        rv.setViewVisibility(R.id.w_list, empty ? android.view.View.GONE : android.view.View.VISIBLE);
        rv.setViewVisibility(R.id.w_empty, empty ? android.view.View.VISIBLE : android.view.View.GONE);

        Intent open = new Intent(context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 31) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        rv.setPendingIntentTemplate(R.id.w_list, PendingIntent.getActivity(context, id * 10 + 6, open, flags));

        rv.setOnClickPendingIntent(R.id.w_more, actionIntent(context, id, ACTION_NEXT));
        rv.setOnClickPendingIntent(R.id.w_mode, actionIntent(context, id, ACTION_MODE));
        mgr.updateAppWidget(id, rv);
        mgr.notifyAppWidgetViewDataChanged(id, R.id.w_list);
    }

    /** Called from MainActivity when the app asks the widget to refresh (after edits). */
    static void refreshAll(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        ComponentName cn = new ComponentName(c, VocabWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        for (int i = 0; i < ids.length; i++) {
            render(c, mgr, ids[i]);
        }
    }
}
