import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { ListGroup } from '@/components/ui/list';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { AButton, AdminStackScreen, AdminTitle, EmptyCard } from '@/features/eats/ui';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { actionsSheet, confirmSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * The menu's sections (Manage → Sections; the same layout as the deals page): the name field with "Add a section" on top, then a card
 * per section with its dish count and arrows to move it; tapping a card renames it, its "..." deletes it. Dishes stay on the Menu tab.
 */
export default function RestSectionsScreen() {
  const { c } = useTheme();
  const t = useT();
  const restId = Number(useLocalSearchParams<{ rid: string }>().rid);
  const menu = useEats((s) => s.menus[restId]);
  const sections = menu?.sections ?? [];
  const [title, setTitle] = useState('');
  const [renaming, setRenaming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void useEats.getState().loadMenu(restId);
    }, [restId]),
  );

  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
  const count = (id: number) => menu?.items.filter((i) => i.section_id === id).length ?? 0;

  const save = async () => {
    const v = title.trim();
    if (v.length < 2 || busy) return;
    setBusy(true);
    try {
      if (renaming) await taxi.eatsSaveSection(renaming, v);
      else await taxi.eatsAddSection(restId, v);
      setTitle('');
      setRenaming(null);
      await useEats.getState().loadMenu(restId);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  /** Swaps a section with its neighbour; only the places that change are sent (10, 20, 30… from the top). */
  const move = async (at: number, dir: -1 | 1) => {
    const to = at + dir;
    if (to < 0 || to >= sections.length) return;
    const order = [...sections];
    [order[at], order[to]] = [order[to], order[at]];
    try {
      await Promise.all(
        order
          .map((x, k) => ({ id: x.id, sort: (k + 1) * 10, was: x.sort }))
          .filter((x) => x.sort !== x.was)
          .map((x) => taxi.eatsSectionSort(x.id, x.sort)),
      );
      await useEats.getState().loadMenu(restId);
    } catch (e) {
      fail(e);
    }
  };
  const rename = (id: number, name: string) => {
    setRenaming(id);
    setTitle(name);
  };
  const more = (id: number, name: string) =>
    actionsSheet({
      icon: 'restaurant_menu',
      title: name,
      sub: t('mDishes', { n: count(id) }),
      rows: [
        { icon: 'edit', label: t('mRename'), onPress: () => rename(id, name) },
        {
          icon: 'delete',
          label: t('mDeleteSection'),
          danger: true,
          onPress: () =>
            confirmSheet({
              icon: 'delete',
              title: t('mDeleteSection') + '?',
              sub: name + '. ' + t('mDeleteSectionSub'),
              ok: t('mDeleteSection'),
              keep: t('keep'),
              danger: true,
              onOk: async () => {
                try {
                  await taxi.eatsDeleteSection(id);
                  if (renaming === id) {
                    setRenaming(null);
                    setTitle('');
                  }
                  await useEats.getState().loadMenu(restId);
                } catch (e) {
                  fail(e);
                }
              },
            }),
        },
      ],
    });

  const arrow = (icon: 'arrow_upward' | 'arrow_downward', on: boolean, onPress: () => void) => (
    <Press
      onPress={onPress}
      disabled={!on}
      scale={0.9}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={icon === 'arrow_upward' ? t('mMoveUp') : t('mMoveDown')}
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: on ? 1 : 0.25,
      }}
    >
      <Icon name={icon} size={19} />
    </Press>
  );

  return (
    <AdminStackScreen>
      <AdminTitle title={t('msTitle')} lede={t('msLede')} />

      <ListGroup>
        <Field
          label={renaming ? t('mRename') : t('mSectionName')}
          value={title}
          onChangeText={setTitle}
          placeholder="Issiq taomlar"
          maxLength={80}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
      </ListGroup>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {renaming ? (
          <View style={{ flex: 1 }}>
            <AButton
              label={t('keep')}
              icon="close"
              tone="surface"
              onPress={() => {
                setRenaming(null);
                setTitle('');
              }}
            />
          </View>
        ) : null}
        <View style={{ flex: 1, opacity: title.trim().length < 2 ? 0.5 : 1 }}>
          <AButton
            label={renaming ? t('save') : t('mAddSection')}
            icon={renaming ? 'check' : 'add'}
            onPress={() => void save()}
          />
        </View>
      </View>

      {menu && sections.length === 0 ? (
        <EmptyCard icon="view_list" title={t('mAddSection')} sub={t('msLede')} />
      ) : null}
      {sections.map((s, i) => {
        const on = renaming === s.id;
        return (
          <FadeUp key={s.id} duration={420} delay={i * 40}>
            <Press
              onPress={() => rename(s.id, s.title)}
              onLongPress={() => more(s.id, s.title)}
              scale={0.98}
              haptic="select"
              accessibilityRole="button"
              accessibilityLabel={s.title}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                paddingRight: 6,
                borderRadius: 16,
                borderWidth: on ? 2 : 1,
                borderColor: on ? c.text1 : c.line,
              }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: c.surface2,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <T w="d8" s={16} tnum>
                  {String(i + 1)}
                </T>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b7" s={14.5} numberOfLines={1}>
                  {s.title}
                </T>
                <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                  {t('mDishes', { n: count(s.id) })}
                </T>
              </View>
              {arrow('arrow_upward', i > 0, () => void move(i, -1))}
              {arrow('arrow_downward', i < sections.length - 1, () => void move(i, 1))}
              <Press
                onPress={() => more(s.id, s.title)}
                scale={0.9}
                accessibilityRole="button"
                accessibilityLabel={s.title}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="more_horiz" size={20} color={c.text3} />
              </Press>
            </Press>
          </FadeUp>
        );
      })}
    </AdminStackScreen>
  );
}
