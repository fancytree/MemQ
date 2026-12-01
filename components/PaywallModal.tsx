import { Icon } from '@/components/ui/Icon';
import { Card } from '@/components/ui/Card';
import { type } from '@/theme/typography';
/**
 * PaywallModal — what each plan costs, and the purchase itself.
 *
 * Drawn in the language the rest of the app is drawn in: the gradient and the two
 * drifting hills behind it, and surfaces that are a coloured shell with a lighter face
 * sitting on it, the band along the bottom edge standing in for a shadow
 * (theme/ledge.ts). It was the older editorial style — hairline rules, outlined boxes,
 * a flat filled button — which made the screen that asks for money the one screen that
 * did not look like the app.
 */

import { HomeAsset } from '@/components/HomeAsset';
import { DialogHost, dialog } from '@/lib/dialog';
import { CloseButton } from '@/components/ui/RoundButtons';
import { SheetHead } from '@/components/ui/Sheet';
import { sheet as sheetShape } from '@/theme/sheet';
import { MascotRig, type MascotMood } from '@/components/mascot/rig/MascotRig';
import { useSubscription } from '@/context/SubscriptionContext';
import { supabase } from '@/lib/supabase';
import { ledge } from '@/theme/ledge';
import { space, radius, layout } from '@/theme/spacing';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Purchases, { CustomerInfo, PurchasesOffering, PurchasesPackage } from 'react-native-purchases';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { LedgePressable } from '@/components/ui/LedgePressable';
import { colors } from '@/theme/colors';

const APPLE_EULA_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

/** The thinking face looks up and to the left on its own — it is drawn for a
 *  character working something out, with its eyes off in the middle distance. Rolled
 *  up at someone reading the sheet that is not thought, it is the whites-of-the-eyes
 *  look, and it is unpleasant to be on the receiving end of.
 *
 *  So the gaze is brought back down and centred. Its own wander is ±0.35, and this
 *  leaves the aim far enough below level that the wander never carries it back above
 *  the line: the eyes settle just under level, which is where the plans are. */
const LEVEL_GAZE = { x: 0.5, y: 0.9 } as const;

/** One plan: a shell with a lighter face on it, so it reads as a thing you can press
 *  rather than an outlined box. Chosen, the shell darkens and the face takes the pale
 *  purple — the same move a chosen chip makes on the first run. */
function PlanCard({ title, price, unit, badge, selected, onPress }: {
  title: string;
  price: string;
  unit: string;
  badge?: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Card onPress={onPress} selected={selected} accessibilityLabel={`${title}, ${price} ${unit}`}
      faceStyle={styles.planFace}>
        <View style={styles.planLeft}>
          <View style={styles.planHead}>
            <Text style={styles.planTitle}>{title}</Text>
            {!!badge && (
              <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>
            )}
          </View>
          <View style={styles.priceRow}>
            <Text style={styles.price}>{price}</Text>
            <Text style={styles.priceUnit}>{unit}</Text>
          </View>
        </View>
        <View style={[styles.tick, selected ? styles.tickOn : styles.tickOff]}>
          {selected && <Icon name="check" size={13} color={colors.surf} />}
        </View>
    </Card>
  );
}

/** RevenueCat Dashboard 的 Offering ID；若改名则回退到 current 或任意含套餐的 Offering（避免审核/线上空白） */
const PREFERRED_OFFERING_ID = 'default';

/** 将 SDK 原始错误转为对用户可读的英文提示（项目 UI 为英文） */
function userFacingLoadError(raw: string): string {
  if (/invalid\s+api\s*key/i.test(raw)) {
    return (
      'Subscription service could not verify the app configuration. ' +
      'Please install the latest build from the developer. ' +
      'If this persists, contact support.'
    );
  }
  return raw;
}

function pickBestOffering(offerings: {
  all: Record<string, PurchasesOffering>;
  current: PurchasesOffering | null;
}): PurchasesOffering | null {
  const preferred = offerings.all[PREFERRED_OFFERING_ID];
  if (preferred?.availablePackages?.length) return preferred;
  if (offerings.current?.availablePackages?.length) return offerings.current;
  for (const id of Object.keys(offerings.all)) {
    const o = offerings.all[id];
    if (o?.availablePackages?.length) return o;
  }
  if (preferred) return preferred;
  if (offerings.current) return offerings.current;
  const keys = Object.keys(offerings.all);
  return keys.length ? offerings.all[keys[0]] ?? null : null;
}

interface PaywallModalProps {
  visible: boolean;
  onClose: () => void;
  /** A purchase went through. The opener closes the sheet and marks the moment. */
  onPurchased?: () => void;
}

export default function PaywallModal({ visible, onClose, onPurchased }: PaywallModalProps) {
  const { isPro, refreshSubscriptionStatus } = useSubscription();
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly' | null>(null);

  // 加载 offerings
  useEffect(() => {
    if (visible) {
      loadOfferings();
    }
  }, [visible]);

  // 如果用户已经是 Pro，关闭 Paywall
  useEffect(() => {
    if (visible && isPro) {
      onClose();
    }
  }, [visible, isPro, onClose]);

  // 自动选择 Yearly 套餐（默认选中）
  useEffect(() => {
    if (offering && offering.availablePackages.length > 0 && !selectedPlan) {
      const yearlyPackage = offering.availablePackages.find((pkg: PurchasesPackage) => {
        const identifier = pkg.identifier.toLowerCase();
        return identifier.includes('yearly') || identifier.includes('year') || identifier.includes('annual');
      });
      setSelectedPlan(yearlyPackage ? 'yearly' : 'monthly');
    }
  }, [offering, selectedPlan]);

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadOfferings = async () => {
    setLoading(true);
    setLoadError(null);
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const offerings = await Purchases.getOfferings();
        const info = await Purchases.getCustomerInfo();
        setCustomerInfo(info);
        const targetOffering = pickBestOffering(offerings);
        if (targetOffering) {
          setOffering(targetOffering);
          setLoading(false);
          return;
        }
        if (__DEV__) console.error('No offering with packages found.');
        setLoadError('No subscription packages available at this time.');
        setLoading(false);
        return;
      } catch (error: unknown) {
        lastError = error;
        if (__DEV__) console.error('Error loading offerings:', error);
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }
    const rawMsg =
      lastError instanceof Error
        ? lastError.message
        : 'Failed to load subscription options. Please try again.';
    setLoadError(userFacingLoadError(rawMsg));
    setLoading(false);
  };

  const handlePurchase = async () => {
    if (!offering || !selectedPlan) return;

    const selectedPackage = offering.availablePackages.find((pkg: PurchasesPackage) => {
      const identifier = pkg.identifier.toLowerCase();
      if (selectedPlan === 'yearly') {
        return identifier.includes('yearly') || identifier.includes('year') || identifier.includes('annual');
      } else {
        return identifier.includes('monthly') || identifier.includes('month');
      }
    });

    if (!selectedPackage) {
      dialog('Error', 'Selected plan not available.');
      return;
    }

    try {
      setPurchasing(selectedPackage.identifier);

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        dialog(
          'Authentication Required',
          'Please log in to complete your purchase.'
        );
        setPurchasing(null);
        return;
      }

      const { customerInfo: updatedInfo } = await Purchases.purchasePackage(selectedPackage);

      setCustomerInfo(updatedInfo);
      await refreshSubscriptionStatus();

      // Close, and let whoever opened the sheet celebrate once it has gone
      // (SubscriptionPaywallHost → ProWelcome). A "Success!" raised inside the
      // sheet was torn down with it — becoming Pro closes the sheet anyway, the
      // effect above — and iOS left the sheet up, empty and white, over the app.
      setPurchasing(null);
      if (onPurchased) onPurchased(); else onClose();
    } catch (error: any) {
      // 用户取消购买 - 静默处理
      const isUserCancelled =
        error.userCancelled ||
        error.code === '1' ||
        error.message?.includes('cancelled') ||
        error.message?.includes('Purchase was cancelled');

      if (isUserCancelled) {
        setPurchasing(null);
        return;
      }

      if (__DEV__) {
        console.error('Purchase error:', error);
      }
      dialog(
        'Purchase Failed',
        error.message || 'An error occurred during purchase. Please try again.',
        [{ text: 'OK' }]
      );
      setPurchasing(null);
    }
  };

  const getMonthlyPackage = (): PurchasesPackage | null => {
    if (!offering) return null;
    return (
      offering.availablePackages.find((pkg: PurchasesPackage) => {
        const identifier = pkg.identifier.toLowerCase();
        return identifier.includes('monthly') || identifier.includes('month');
      }) || null
    );
  };

  const getYearlyPackage = (): PurchasesPackage | null => {
    if (!offering) return null;
    return (
      offering.availablePackages.find((pkg: PurchasesPackage) => {
        const identifier = pkg.identifier.toLowerCase();
        return identifier.includes('yearly') || identifier.includes('year') || identifier.includes('annual');
      }) || null
    );
  };

  const monthlyPackage = getMonthlyPackage();
  const yearlyPackage = getYearlyPackage();

  // 计算节省百分比（用于显示 "Save 30%"）
  const calculateSavings = () => {
    if (!monthlyPackage || !yearlyPackage) return null;
    const monthlyPrice = monthlyPackage.product.price;
    const yearlyPrice = yearlyPackage.product.price;
    if (monthlyPrice > 0) {
      const monthlyYearlyTotal = monthlyPrice * 12;
      const savings = ((monthlyYearlyTotal - yearlyPrice) / monthlyYearlyTotal) * 100;
      return Math.round(savings);
    }
    return null;
  };

  const savingsPercent = calculateSavings();
  const face: MascotMood = selectedPlan === 'yearly' ? 'happy'
    : selectedPlan === 'monthly' ? 'idle'
    : 'thinking';

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
      transparent={false}
    >
      <View style={styles.sheetBackdrop}>
        <StatusBar style="dark" />
        <LinearGradient pointerEvents="none"
          colors={[colors.limePale, colors.limeBright, colors.limeSurface, colors.bg]}
          locations={[0, 0.21154, 0.44712, 1]}
          style={styles.background} />
        {/* Two hills, not one: a single one ends on a straight horizontal edge partway
            down, which reads as the background stopping rather than as a landscape. */}
        <View pointerEvents="none" style={styles.waveBack}><HomeAsset name="waveBack" /></View>
        <View pointerEvents="none" style={styles.waveFront}><HomeAsset name="waveFront" /></View>

        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          {/* The same grab bar and the same head row as every sheet in the app. It
              had its own: a 40-point bar with an 8-point corner, and a title
              absolutely positioned over the row to centre it, set in a different
              face and a different size from the title on every other sheet. */}
          <View accessible={false} style={sheetShape.handle} />
          <SheetHead tight align="center" title="Choose your plan" close={false}
            onClose={onClose} closeLabel="Close"
            lead={<CloseButton onPress={onClose} />} />

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.action} />
              <Text style={styles.loadingText}>Loading subscription options…</Text>
            </View>
          ) : offering ? (
            <View style={styles.contentContainer}>
              {/* The character, filling the room above the plans, and answering what
                  is chosen under it: pleased at the year, which is the one that saves
                  money, plainly waiting at the month, and wearing the question mark
                  while neither has been picked. A black wordmark stood here,
                  left over from the older style — the one mark on the sheet that did
                  not belong to this palette, floating in an empty band.

                  No paws. It is standing over the plans rather than holding them, and
                  paws reaching out of a frame nothing fills read as a crop. */}
              <View style={styles.logoContainer}>
                <MascotRig width={168} hands={false} calm
                  mood={face} look={face === 'thinking' ? LEVEL_GAZE : undefined} />
              </View>

              {/* Plan Options + Footer */}
              <View style={styles.bottomSection}>
              <View style={styles.plansContainer}>
                {yearlyPackage && (
                  <PlanCard
                    title="MemQ Pro Yearly"
                    price={yearlyPackage.product.priceString}
                    unit="/year"
                    badge={savingsPercent ? `Save ${savingsPercent}%` : null}
                    selected={selectedPlan === 'yearly'}
                    onPress={() => setSelectedPlan('yearly')} />
                )}

                {monthlyPackage && (
                  <PlanCard
                    title="MemQ Pro Monthly"
                    price={monthlyPackage.product.priceString}
                    unit="/month"
                    selected={selectedPlan === 'monthly'}
                    onPress={() => setSelectedPlan('monthly')} />
                )}
              </View>

              {/* Footer：定价摘要 → 合规说明 → 主 CTA → 恢复购买 */}
              <View style={styles.footer}>
                <View style={styles.footerCopy}>
                  <Text style={styles.footerLead}>
                    {selectedPlan === 'monthly'
                      ? `7 days on us, then ${monthlyPackage?.product.priceString || '$5.99'}/month`
                      : `7 days on us, then ${yearlyPackage?.product.priceString || '$34.99'}/year`}
                  </Text>
                  <Text style={styles.autoRenewText}>
                    Auto-renews. Cancel in App Store settings at least 24 hours before renewal.
                  </Text>
                </View>

                <LedgePressable accessibilityRole="button"
                  style={[
                    styles.subscribeButton,
                    (!selectedPlan || purchasing) && styles.subscribeButtonDisabled,
                  ]}
                  onPress={handlePurchase}
                  disabled={!selectedPlan || !!purchasing}
                >
                  <View style={styles.subscribeFace}>
                    {purchasing ? (
                      <View style={styles.subscribeButtonContent}>
                        <ActivityIndicator size="small" color={colors.surf} />
                        <Text style={styles.subscribeButtonText}>Processing…</Text>
                      </View>
                    ) : (
                      <Text style={styles.subscribeButtonText}>Start free trial</Text>
                    )}
                  </View>
                </LedgePressable>

                <TouchableOpacity accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const restored = await Purchases.restorePurchases();
                      await refreshSubscriptionStatus();
                      // Something came back: Pro closes the sheet, as a purchase does.
                      // Nothing did: say so, rather than "restored successfully".
                      if (Object.keys(restored.entitlements.active).length > 0) onClose();
                      else dialog('Nothing to restore', 'No subscription was found for this Apple ID.');
                    } catch (error) {
                      dialog('Error', 'No purchases found to restore.');
                    }
                  }}
                  style={styles.restoreButton}
                >
                  <Text style={styles.restoreButtonText}>Restore purchases</Text>
                </TouchableOpacity>
              </View>

              {/* 法律链接贴底：仅保留 SafeAreaView 的 Home Indicator 间距，不再额外垫高 */}
              <View style={styles.legalLinks}>
                <TouchableOpacity accessibilityRole="button" onPress={() => Linking.openURL(APPLE_EULA_URL)}>
                  <Text style={styles.legalLinkText}>Terms of Use (EULA)</Text>
                </TouchableOpacity>
                <Text style={styles.legalLinkSeparator}>|</Text>
                <TouchableOpacity accessibilityRole="button" onPress={() => { onClose(); router.push('/profile/privacy-policy'); }}>
                  <Text style={styles.legalLinkText}>Privacy Policy</Text>
                </TouchableOpacity>
              </View>
              </View>
            </View>
          ) : (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{loadError || 'No subscription options available.'}</Text>
              <Button size="md" label="Retry" onPress={loadOfferings} />
              <TouchableOpacity accessibilityRole="button" onPress={onClose} style={styles.restoreButton}>
                <Text style={styles.restoreButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </View>
      {/* A dialog raised from in here has to come up from inside this modal. */}
      <DialogHost />
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetBackdrop: { flex: 1, backgroundColor: colors.bg },
  background: { position: 'absolute', top: 0, left: 0, right: 0, height: 874 },
  waveBack: { position: 'absolute', top: 113, left: -19 },
  waveFront: { position: 'absolute', top: 150, left: -19 },
  // Transparent, so the hills behind it are the sheet's own background rather than
  // something glimpsed around a white panel.
  sheet: { flex: 1 },


  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 48 },
  loadingText: {
    ...type.small, fontFamily: 'Geist_500Medium',
    marginTop: space[5],
    color: colors.faint,
    textAlign: 'center',
  },

  contentContainer: { flex: 1, paddingHorizontal: layout.screenInline },
  logoContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space[5] },
  bottomSection: { paddingBottom: space[0] },
  plansContainer: { gap: space[3], marginBottom: space[4] },

  planFace: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planLeft: { flex: 1, gap: space[1] },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' },
  planTitle: { ...type.body, fontFamily: 'Geist_600SemiBold', color: colors.text },
  // The hills' own yellow, which is what this palette shouts with.
  badge: {
    paddingHorizontal: space[2], paddingVertical: space.hair, borderRadius: radius.pill,
    backgroundColor: colors.lime,
  },
  badgeText: { ...type.caption, fontFamily: 'Geist_600SemiBold', color: colors.text },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[1] },
  price: { ...type.page, fontFamily: 'Oswald_600SemiBold', color: colors.sub },
  priceUnit: { ...type.small, fontFamily: 'Geist_500Medium', color: colors.faint },
  tick: { width: 24, height: 24, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.action },
  tickOff: { backgroundColor: colors.line },

  footer: { paddingTop: space.hair },
  footerCopy: { marginBottom: space[4], gap: space[1] },
  footerLead: {
    ...type.body, fontFamily: 'Geist_600SemiBold',
    color: colors.text,
    textAlign: 'center',
  },
  autoRenewText: {
    ...type.caption, fontFamily: 'Geist_400Regular',
    color: colors.faint,
    textAlign: 'center',
  },

  // The one thing the sheet wants pressed, so it carries the deepest lip.
  subscribeButton: {
    height: 59 + ledge.lead, borderRadius: radius.pill,
    backgroundColor: colors.actionShell, paddingBottom: ledge.lead,
  },
  subscribeFace: {
    flex: 1, borderRadius: radius.pill, backgroundColor: colors.action,
    alignItems: 'center', justifyContent: 'center',
  },
  subscribeButtonDisabled: { opacity: 0.45 },
  subscribeButtonContent: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  subscribeButtonText: { ...type.heading, fontFamily: 'Geist_500Medium', color: colors.surf },

  restoreButton: { minHeight: 44, paddingVertical: space[2], alignItems: 'center' },
  restoreButtonText: { ...type.small, fontFamily: 'Geist_500Medium', color: colors.faint },

  legalLinks: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space[2], paddingTop: space[1],
  },
  legalLinkText: {
    ...type.caption, fontFamily: 'Geist_400Regular',
    color: colors.faint,
    textDecorationLine: 'underline',
  },
  legalLinkSeparator: { ...type.caption, fontFamily: 'Geist_400Regular', color: colors.faint },

  errorContainer: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: space[5], paddingVertical: 48, gap: space[5],
  },
  errorText: {
    ...type.small, fontFamily: 'Geist_500Medium',
    color: colors.sub,
    textAlign: 'center',
  },
});
