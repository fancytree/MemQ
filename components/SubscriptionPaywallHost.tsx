import PaywallModal from '@/components/PaywallModal';
import { ProWelcome } from '@/components/ProWelcome';
import { useSubscription } from '@/context/SubscriptionContext';
import React, { useEffect, useRef, useState } from 'react';

/** How long the paywall sheet takes to slide away. iOS will not present the
 *  welcome while the sheet is still going. */
const SHEET_GONE_MS = 650;

/**
 * 在 Provider 内挂载 PaywallModal，避免 SubscriptionContext ↔ PaywallModal 循环依赖
 *
 * A purchase closes the sheet and then, once it has gone, puts up the welcome
 * (components/ProWelcome).
 */
export function SubscriptionPaywallHost() {
  const { showPaywallModal, setShowPaywallModal } = useSubscription();
  const [welcome, setWelcome] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <>
      <PaywallModal visible={showPaywallModal} onClose={() => setShowPaywallModal(false)}
        onPurchased={() => {
          setShowPaywallModal(false);
          timer.current = setTimeout(() => setWelcome(true), SHEET_GONE_MS);
        }} />
      <ProWelcome visible={welcome} onDone={() => setWelcome(false)} />
    </>
  );
}
