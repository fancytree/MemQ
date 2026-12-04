import { Icon } from '@/components/ui/Icon';
import { Card } from '@/components/ui/Card';
/**
 * How to make lessons from somewhere else.
 *
 * MemQ can be connected to an app that speaks MCP, which can then create lessons
 * and cards in this account. Connected apps (under Settings) lists what is
 * connected and lets you disconnect — but nothing anywhere said how to connect in
 * the first place, which is the half a person actually needs.
 *
 * It asks which app first, then shows that app's own sequence. One list of every
 * path at once reads as a comparison chart; nobody connecting Claude needs to be
 * told what ChatGPT calls its menu, and the steps genuinely differ — one of them
 * has to be switched on before it will show you the setting at all.
 *
 * It is shown from New Lesson, behind the same EXPO_PUBLIC_MCP_ENABLED flag that
 * hides Connected apps, so it appears only in a build where connecting works.
 * Only the two launch apps are listed; an app not named here may still connect,
 * but MemQ makes no claim about it.
 */

import { BrandMark, type BrandName } from '@/components/ui/BrandMark';
import { BackButton } from '@/components/ui/RoundButtons';
import { Sheet } from '@/components/ui/Sheet';
import { useSubscription } from '@/context/SubscriptionContext';
import { mcpServerUrl as serverUrl, setMcpGuidanceDismissed } from '@/lib/mcp';
import { space, radius, type, colors, fonts } from '@/theme';
import { layout } from '@/theme/spacing';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

type Step = { title: string; body: string };

type Client = {
  name: string;
  mark: BrandName;
  /** The one line that stands for it in the list. */
  where: string;
  steps: Step[];
  /** What would otherwise waste somebody's afternoon. */
  note: string;
};

/** The last two steps are the same wherever you start from: the approval happens
 *  here, and then you ask. Only the first step is really that app's own. */
const AFTER: Step[] = [
  {
    title: 'Approve, then sign in',
    body: 'It opens MemQ. Say yes to the connection and sign in. Nothing is shared until you do.',
  },
  {
    title: 'Ask for a lesson, or for yours',
    body: 'Say what you want to learn, keep the cards you want and save. Or ask to see your lessons, and rename, move, merge or delete them right in the chat.',
  },
];

const address = serverUrl ? 'the address below' : "MemQ's address";

/** The two apps MemQ launches with (docs/mcp/launch-requirements.zh-CN.md), with
 *  the paths as they were on 2026-12-01, when both were tested end to end against
 *  a test server: Claude on desktop, ChatGPT on Plus.
 *
 *  These menus get renamed and the plan rules move, which each screen says in its
 *  own words rather than pretending otherwise. */
const CLIENTS: Client[] = [
  {
    name: 'Claude',
    mark: 'claude',
    where: 'Settings › Connectors',
    steps: [
      {
        title: 'Settings › Connectors',
        body: `Choose Add custom connector, name it MemQ and give it ${address}. Then choose Connect.`,
      },
    ],
    note: 'When a button in MemQ asks Claude to write something, Claude checks with you before sending it. If MemQ has changed since you added it, remove the connector and add it again.',
  },
  {
    name: 'ChatGPT',
    mark: 'openai',
    where: 'Plugins › Add',
    steps: [
      {
        title: 'Plugins › Add custom MCP server',
        body: `Choose Add, then Add custom MCP server. Name it MemQ, give it ${address}, keep OAuth and choose Create as a plugin. In a chat, type @MemQ to use it.`,
      },
    ],
    note: 'Cards in the chat need ChatGPT Plus or above. On Free and Go, it answers in text instead.',
  },
];

export function McpSetupSheet({ visible, onClose, offerDismiss = false }: {
  visible: boolean;
  onClose: () => void;
  /** Shown when it opened by itself: the way to stop it doing that. */
  offerDismiss?: boolean;
}) {
  const [dismissed, setDismissed] = useState(false);
  const [chosen, setChosen] = useState<Client | null>(null);

  const close = () => { setChosen(null); onClose(); };

  return (
    <Sheet visible={visible} onClose={close} align="center"
      onBack={() => (chosen ? setChosen(null) : close())}
      title={chosen ? chosen.name : 'From another app'}
      lead={chosen ? <BackButton onPress={() => setChosen(null)} label="Back to the list of apps" /> : undefined}>
      {chosen
        ? <Detail client={chosen} />
        : (
          <List
            onChoose={setChosen}
            offerDismiss={offerDismiss}
            dismissed={dismissed}
            onDismiss={(next) => { setDismissed(next); void setMcpGuidanceDismissed(next); }}
            onConnected={close}
          />
        )}
    </Sheet>
  );
}

function List({ onChoose, offerDismiss, dismissed, onDismiss, onConnected }: {
  onChoose: (client: Client) => void;
  offerDismiss: boolean;
  dismissed: boolean;
  onDismiss: (next: boolean) => void;
  onConnected: () => void;
}) {
  // The broker's limit (memqTools.ts, FREE_SAVES_PER_MONTH): said here so the
  // sixth save of a month is not the first anyone hears of it.
  const { isPro } = useSubscription();
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
      <Text style={styles.intro}>
        Connect MemQ to Claude or ChatGPT. Ask there for new lessons, or to see and
        tidy the ones you have. It reaches your lessons, cards and practice
        questions, never your progress.{isPro ? '' : ' On the free plan it can save 5 times a month. Pro has no limit.'}
      </Text>

      <Text style={styles.sectionLabel}>Which app are you using?</Text>
      <Card gap={0}>
        {CLIENTS.map((client, i) => (
          <Pressable key={client.name} accessibilityRole="button"
            accessibilityLabel={`How to connect ${client.name}`}
            onPress={() => onChoose(client)}
            style={({ pressed }) => [styles.client, i > 0 && styles.clientGap, pressed && styles.pressed]}>
            <View style={styles.mark}><BrandMark name={client.mark} /></View>
            <View style={styles.clientCopy}>
              <Text style={styles.clientName}>{client.name}</Text>
              <Text style={styles.clientWhere}>{client.where}</Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.faint} />
          </Pressable>
        ))}
      </Card>

      <Text style={styles.later}>
        No rush. This lives in Settings under Connected apps, where you can also see
        what is connected and disconnect it.
      </Text>

      <Pressable accessibilityRole="button" accessibilityLabel="Open connected apps"
        onPress={() => { onConnected(); router.push('/profile/connections' as never); }}
        style={styles.link}>
        <Text style={styles.linkText}>Open Connected apps</Text>
        <Icon name="arrowRight" size={18} color={colors.action} />
      </Pressable>

      {offerDismiss && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: dismissed }}
          accessibilityLabel="Don't show this again"
          onPress={() => onDismiss(!dismissed)}
          style={styles.dismissRow}>
          <View style={[styles.box, dismissed && styles.boxOn]}>
            {dismissed && <Icon name="check" size={15} color={colors.surf} />}
          </View>
          <Text style={styles.dismissText}>Don&apos;t show this again</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Detail({ client }: { client: Client }) {
  const steps = [...client.steps, ...AFTER];
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
      <Card gap={0}>
        {steps.map((step, i) => (
          <View key={step.title} style={[styles.step, i > 0 && styles.stepGap]}>
            <View style={styles.number}><Text style={styles.numberText}>{i + 1}</Text></View>
            <View style={styles.stepCopy}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepBody}>{step.body}</Text>
            </View>
          </View>
        ))}
      </Card>

      {!!serverUrl && (
        <Card gap={0}>
          <Text style={styles.addressLabel}>MemQ&apos;s address</Text>
          <Text selectable style={styles.address}>{serverUrl}</Text>
          <Text style={styles.addressHint}>Press and hold to copy.</Text>
        </Card>
      )}

      <View style={styles.noteRow}>
        <View style={styles.noteIcon}><Icon name="info" size={16} color={colors.faint} /></View>
        <Text style={styles.note}>{client.note}</Text>
      </View>

      <Text style={styles.later}>
        If the wording has moved — these menus get renamed — look for connectors, apps
        or MCP in that app&apos;s settings.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: layout.screenInline, paddingBottom: space[6], gap: space[3] },
  intro: { ...type.small, color: colors.faint },
  sectionLabel: { ...type.body, fontFamily: fonts.semibold, marginTop: space.hair, color: colors.text },


  client: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 52 },
  clientGap: { marginTop: space[3] },
  pressed: { opacity: 0.6 },
  mark: {
    width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.limeSurface,
    alignItems: 'center', justifyContent: 'center',
  },
  clientCopy: { flex: 1, gap: space.hair },
  clientName: { ...type.body, fontFamily: fonts.semibold, color: colors.text },
  clientWhere: { ...type.small, color: colors.faint },

  step: { flexDirection: 'row', gap: space[3] },
  stepGap: { marginTop: space[4] },
  number: {
    width: 28, height: 28, borderRadius: radius.md, backgroundColor: colors.limeSurface,
    alignItems: 'center', justifyContent: 'center',
  },
  numberText: { ...type.small, fontFamily: fonts.semibold, color: colors.sub },
  stepCopy: { flex: 1, gap: space.hair },
  stepTitle: { ...type.body, fontFamily: fonts.semibold, color: colors.text },
  stepBody: { ...type.small, color: colors.faint },

  addressLabel: { ...type.small, fontFamily: fonts.semibold, color: colors.text },
  address: {
    ...type.small,
    marginTop: space[2],
    color: colors.sub,
  },
  addressHint: { ...type.caption, fontFamily: fonts.regular, marginTop: space[1], color: colors.faint },

  noteRow: { flexDirection: 'row', gap: space[2], paddingHorizontal: space.hair },
  noteIcon: { marginTop: space.hair },
  note: { ...type.small, flex: 1, color: colors.faint },

  later: {
    ...type.small,
    marginTop: space.hair,
    color: colors.faint,
  },

  dismissRow: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space[2],
    alignSelf: 'center', paddingHorizontal: space[1],
  },
  box: {
    width: 24, height: 24, borderRadius: radius.sm, borderWidth: 2,
    borderColor: colors.line, alignItems: 'center', justifyContent: 'center',
  },
  boxOn: { borderColor: colors.action, backgroundColor: colors.action },
  dismissText: { ...type.small, color: colors.faint },

  link: {
    marginTop: space.hair, minHeight: 50, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: space[2],
  },
  linkText: { ...type.small, fontFamily: fonts.semibold, color: colors.action },
});
