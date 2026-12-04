import { fonts } from '@/theme/typography';
import { space, radius, type, colors } from '@/theme';
import { Icon, type IconName } from '@/components/ui/Icon';
import React from 'react';
import { Toggle } from '@/components/ui/Toggle';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface MenuItemProps {
  icon: IconName;
  iconColor: string;
  iconBgColor: string;
  title: string;
  subtitle?: string;
  value?: string;
  /** `info` is a setting that is shown but cannot be changed here: no switch,
   *  no arrow, and nothing happens on a tap. */
  type?: 'navigation' | 'toggle' | 'info';
  toggleValue?: boolean;
  onToggle?: (value: boolean) => void;
  onPress?: () => void;
  showDivider?: boolean;
  /** For a row that opens its choices in place under it rather than going to a
   *  page. The arrow points down while it is closed and up while it is open, and
   *  an open row has no rule under it: the choices are its own, not the next row. */
  expanded?: boolean;
}

export default function MenuItem({
  icon,
  iconColor,
  iconBgColor,
  title,
  subtitle,
  value,
  type = 'navigation',
  toggleValue = false,
  onToggle,
  onPress,
  showDivider = true,
  expanded,
}: MenuItemProps) {
  const opens = expanded !== undefined;
  return (
    <>
      <TouchableOpacity
        accessibilityRole={type === 'navigation' ? 'button' : undefined}
        accessibilityState={opens ? { expanded } : undefined}
        style={styles.container}
        onPress={onPress}
        activeOpacity={type === 'navigation' ? 0.7 : 1}
        disabled={type !== 'navigation'}
      >
        {/* 左侧图标和文字 */}
        <View style={styles.leftSection}>
          <View style={styles.iconContainer}>
            <Icon name={icon} color={colors.sub} />
          </View>
          <View style={styles.textContainer}>
            <Text style={styles.title}>{title}</Text>
            {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            {value && <Text style={styles.value}>{value}</Text>}
          </View>
        </View>

        {/* 右侧操作 */}
        <View style={styles.rightSection}>
          {type === 'toggle' ? (
            <Toggle label={title} value={!!toggleValue} onValueChange={onToggle ?? (() => {})} />
          ) : type === 'info' ? null : (
            <View style={opens && (expanded ? styles.up : styles.down)}>
              <Icon name="chevronRight" size={20} color={colors.sub} />
            </View>
          )}
        </View>
      </TouchableOpacity>
      {showDivider && !expanded && <View style={styles.divider} />}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    backgroundColor: colors.surf,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.panel,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[3],
  },
  textContainer: {
    flex: 1,
  },
  title: {
    ...type.small, fontFamily: fonts.medium,
    color: colors.text,
    marginBottom: space.hair,
  },
  subtitle: {
    ...type.caption, fontFamily: fonts.regular,
    letterSpacing: -0.1,
    color: colors.sub,
    marginTop: space.hair,
  },
  value: {
    ...type.caption, fontFamily: fonts.regular,
    letterSpacing: -0.1,
    color: colors.text,
    marginTop: space.hair,
  },
  rightSection: {
    marginLeft: space[3],
  },
  down: { transform: [{ rotate: '90deg' }] },
  up: { transform: [{ rotate: '-90deg' }] },
  divider: {
    height: 1,
    backgroundColor: colors.line,
    marginLeft: 68, // 对齐文字部分
  },
});

