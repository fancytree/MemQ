/**
 * The little tilted sticker that says a lesson is a language lesson.
 *
 * It was written out twice — once in the library list, once on a lesson's own page —
 * and both drew its depth as a two-point box shadow in the line colour, which is a
 * pale grey band under a purple sticker. Depth here is the same colour with the
 * light taken out of it, so the lip is the action's own shell, and it is a real
 * layer rather than a shadow.
 *
 * It goes inside the title's Text, after the last word, so it reads as the end
 * of the title and moves with it when the title wraps. It is joined to that word
 * by a no-break space, so it never wraps onto a line of its own. Set beside the title as
 * a separate box it took width from the title and floated at whatever height the
 * title's lines left it; stuck on the cover's corner it looked added on. The
 * cover's symbol (a globe, a language code) cannot say it alone: the person can
 * change the cover.
 */

import { colors } from '@/theme/colors';
import { componentTokens } from '@/theme';
import { ledge } from '@/theme/ledge';
import { radius } from '@/theme/spacing';
import { Icon } from '@/components/ui/Icon';
import { StyleSheet, View } from 'react-native';

export function LanguageBadge({ labelled = false, size = 22 }: {
  /** In a list the lesson's title already says it; on its own page it does not. */
  labelled?: boolean;
  /** Edge of the sticker: about the cap height of the title it ends. */
  size?: number;
}) {
  return (
    <View style={[styles.shell, { width: size, height: size }]}
      accessible={labelled} accessibilityLabel={labelled ? 'Language learning' : undefined}>
      <View style={styles.face}>
        <Icon name="globe" size={Math.round(size * 0.72)} color={colors.onAction} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: radius.sm,
    backgroundColor: componentTokens.button.primary.shell,
    paddingBottom: ledge.control,
    transform: [{ rotate: '-8deg' }],
  },
  face: {
    flex: 1, borderRadius: radius.sm,
    backgroundColor: colors.action,
    alignItems: 'center', justifyContent: 'center',
  },
});
