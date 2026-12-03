package com.cixia.vocab;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

/** Adapter for the scrollable list widget. Picks a fresh weighted batch per refresh. */
public class VocabWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext(), intent);
    }

    static class Factory implements RemoteViewsFactory {
        private final Context ctx;
        private final int batch;
        private final List<WidgetData.Word> rows = new ArrayList<WidgetData.Word>();

        Factory(Context c, Intent intent) {
            this.ctx = c;
            this.batch = intent.getIntExtra("batch", 0);
        }

        @Override
        public void onCreate() {
            build();
        }

        @Override
        public void onDataSetChanged() {
            build();
        }

        private void build() {
            rows.clear();
            List<WidgetData.Word> all = WidgetData.words(ctx);
            if (all.isEmpty()) return;
            int want = Math.min(30, all.size());
            Set<String> seen = new HashSet<String>();
            Random rnd = new Random(batch * 2654435761L + System.currentTimeMillis() / 60000L);
            // weighted sample without replacement: try pick repeatedly
            for (int attempt = 0; attempt < want * 12 && rows.size() < want; attempt++) {
                WidgetData.Word w = WidgetData.pick(ctx, seen);
                if (w == null) break;
                if (seen.add(w.lemma)) rows.add(w);
            }
            if (rows.isEmpty()) {
                rows.addAll(all.subList(0, want));
            }
        }

        @Override
        public void onDestroy() {
            rows.clear();
        }

        @Override
        public int getCount() {
            return rows.size();
        }

        @Override
        public RemoteViews getViewAt(int pos) {
            if (pos < 0 || pos >= rows.size()) return null;
            WidgetData.Word w = rows.get(pos);
            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_row);
            rv.setTextViewText(R.id.row_word, w.lemma);
            rv.setTextViewText(R.id.row_pos, w.pos);
            rv.setTextViewText(R.id.row_cn, w.cn);
            Intent fill = new Intent();
            fill.putExtra("lemma", w.lemma);
            rv.setOnClickFillInIntent(R.id.row_word, fill);
            rv.setOnClickFillInIntent(R.id.row_cn, fill);
            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int pos) {
            return pos;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
