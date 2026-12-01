/**
 * AI credits: how many are left, the way to more, and where they went.
 *
 * The tag on Today and on the You page (components/CreditsChip) and the card on
 * the settings page (components/CreditsCard) open this.
 *
 * Under the card is the record and nothing else: month by month, newest first,
 * each month's name with what it took in all beside it. What each thing costs
 * was a table of its own above the record, read once and then scrolled past on
 * every visit; it is behind a small "i" by this month's total now, which is the
 * number it explains (components/ui/InfoTip).
 */

import { ChatTopBar } from '@/components/chat/ChatTopBar';
import { CreditsCard } from '@/components/CreditsCard';
import { EdBase } from '@/components/EdBase';
import { Card } from '@/components/ui/Card';
import { InfoTip } from '@/components/ui/InfoTip';
import { useSubscription } from '@/context/SubscriptionContext';
import { CREDIT_PRICES, creditHistoryStart, creditMonths, type CreditUse } from '@/lib/aiCredits';
import { getCreditUses } from '@/lib/aiUsage';
import { safeBack } from '@/lib/safeBack';
import { supabase } from '@/lib/supabase';
import { useCredits } from '@/lib/useCredits';
import { colors, fonts, hairline, layout, space, type } from '@/theme';
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

export default function CreditsScreen() {
  const { showPaywall } = useSubscription();
  const { credits } = useCredits();
  /** Null while it is being read, so "nothing used" is not said before it is known. */
  const [uses, setUses] = useState<{ rows: CreditUse[]; cut: boolean } | null>(null);

  useFocusEffect(useCallback(() => {
    let live = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const found = data.user ? await getCreditUses(data.user.id, creditHistoryStart(), ROWS) : [];
      if (live) setUses({ rows: found, cut: found.length >= ROWS });
    })();
    return () => { live = false; };
  }, []));

  const months = useMemo(() => (uses ? creditMonths(uses.rows, new Date(), uses.cut) : []), [uses]);

  return (
    <EdBase scroll={false} bottomInset={0}>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatTopBar title="AI credits" onClose={() => safeBack('/(tabs)')} started={false} onClear={() => {}} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        {/* How many are left, and for an account that could have more, the way
            to more: one card (components/CreditsCard). */}
        {credits && <CreditsCard credits={credits} onUpgrade={() => void showPaywall()} />}

        {/* Where they went, a month at a time. */}
        {months.map((month, at) => (
          <View key={month.key} style={styles.block}>
            <View style={styles.monthHead}>
              <Text accessibilityRole="header" style={styles.heading}>{month.title}</Text>
              {month.total > 0 && (
                <Text style={styles.total}>{month.total} {month.total === 1 ? 'credit' : 'credits'}</Text>
              )}
              {at === 0 && (
                <InfoTip label="How credits are counted" height={PRICES_HEIGHT}>
                  {CREDIT_PRICES.map((price) => (
                    <View key={price.name} style={styles.price}>
                      <Text style={styles.priceName}>{price.name}</Text>
                      <Text style={styles.priceCost}>{price.cost}</Text>
                    </View>
                  ))}
                  <Text style={styles.priceNote}>Practising, and making cards with your own AI, never use any.</Text>
                </InfoTip>
              )}
            </View>
            {month.entries.length === 0 ? (
              <Text style={styles.note}>Nothing yet. Each use will be listed here.</Text>
            ) : (
              <Card pad="none" gap={0}>
                {month.entries.map((entry, row) => (
                  <View key={entry.id} style={[styles.row, row > 0 && styles.rule]}>
                    <View style={styles.use}>
                      <Text style={styles.rowName}>{entry.name}</Text>
                      <Text style={styles.time}>{entry.when}</Text>
                    </View>
                    <Text style={styles.rowCost}>−{entry.cost}</Text>
                  </View>
                ))}
              </Card>
            )}
          </View>
        ))}
      </ScrollView>
    </EdBase>
  );
}

/** The most uses read for the record. A month cut short by it is left off. */
const ROWS = 1000;
/** About how tall the note on the prices is, to decide which way it opens. */
const PRICES_HEIGHT = 200;

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenInline, paddingBottom: space[8], gap: space[4] },

  note: { ...type.caption, fontFamily: fonts.regular, color: colors.sub },

  block: { gap: space[2] },
  // A heading, not a label: each month is a part of the page, named at the size
  // the settings page names its own, with what it took beside its name.
  monthHead: { flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[2] },
  heading: { ...type.heading, color: colors.text, flex: 1 },
  total: { ...type.small, fontFamily: fonts.semibold, color: colors.sub },
  price: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
  priceName: { ...type.small, color: colors.text, flex: 1 },
  priceCost: { ...type.small, fontFamily: fonts.semibold, color: colors.text },
  priceNote: { ...type.caption, fontFamily: fonts.regular, color: colors.sub, marginTop: space[1] },
  row: {
    minHeight: 52, paddingHorizontal: space[4], paddingVertical: space[3],
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3],
  },
  rule: { borderTopWidth: hairline, borderTopColor: colors.line },
  rowName: { ...type.body, color: colors.text },
  rowCost: { ...type.body, fontFamily: fonts.semibold, color: colors.text },
  use: { flex: 1, gap: space.hair },
  time: { ...type.caption, fontFamily: fonts.regular, color: colors.sub },
});
