import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { RESTS } from '@/data/eats';
import { AButton, AdminStackScreen, AdminTitle, AToggle, StatusPill } from '@/features/admin/ui';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Restaurants — open/pause kitchens (the server's `is_open`); the demo without a server keeps its switches here. */
export default function AdminRestaurantsScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [restOpen, setRestOpen] = useState<Record<string, boolean>>({});
  const liveRests = useAdmin((s) => s.rests);
  // live mode: the taxi server's real restaurants (their switch is the storefront's `is_open`); otherwise the demo ones
  const rests = adminLive
    ? liveRests.map((r) => ({ id: String(r.id), name: r.name, img: r.img, open: r.open, owner: r.owner, subExpired: r.subExpired, rating: r.rating, reviews: r.reviews, orders: r.orders }))
    : RESTS.map((r) => ({
        id: r.id,
        name: r.name,
        img: r.img,
        open: restOpen[r.id] !== false,
        owner: null as string | null,
        subExpired: false,
        rating: null as number | null,
        reviews: 0,
        orders: 0,
      }));

  const toggle = (id: string, open: boolean) => {
    if (adminLive) return void useAdmin.getState().toggleRestaurant(Number(id), open);
    setRestOpen((cur) => ({ ...cur, [id]: !open }));
  };

  return (
    <AdminStackScreen>
      <AdminTitle title="Restaurants" lede="Pause a kitchen to stop new Eats orders instantly." />
      {rests.map((r) => {
        const open = r.open;
        return (
          <View key={r.id}>
            <Press
              key={r.id}
              // live: the restaurant's whole card (its switch is the toggle on the right); the demo: the row is the switch
              onPress={() => (adminLive ? router.push({ pathname: '/admin/restaurant/[id]', params: { id: r.id } }) : toggle(r.id, open))}
              scale={adminLive ? 0.98 : 1}
              haptic="select"
              accessibilityRole={adminLive ? 'button' : 'switch'}
              accessibilityState={adminLive ? undefined : { checked: open }}
              accessibilityLabel={r.name}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 72,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
              }}
            >
              <Image
                source={{ uri: r.img }}
                contentFit="cover"
                transition={200}
                style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: c.surface2 }}
              />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={15}>
                  {r.name}
                </T>
                <T w="b5" s={12.5} className={r.subExpired ? undefined : 'text-text-3'} color={r.subExpired ? c.err : undefined}>
                  {r.subExpired ? 'Obuna tugagan · mijozlar ko‘rmaydi' : open ? 'Open · accepting orders' : 'Paused'}
                </T>
                {adminLive ? (
                  <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                    {(r.rating != null ? '★ ' + r.rating.toFixed(1) + ' (' + r.reviews + ')' : 'No ratings yet') + ' · ' + r.orders + (r.orders === 1 ? ' order' : ' orders')}
                  </T>
                ) : null}
              </View>
              {adminLive ? (
                <Press onPress={() => toggle(r.id, open)} scale={0.96} haptic="select" accessibilityRole="switch" accessibilityState={{ checked: open }} accessibilityLabel={r.name + ' open'} hitSlop={8}>
                  <AToggle on={open} />
                </Press>
              ) : (
                <AToggle on={open} />
              )}
            </Press>
            {adminLive ? <ReviewLine id={Number(r.id)} /> : null}
            {adminLive ? <OwnerLine id={Number(r.id)} owner={r.owner} /> : null}
          </View>
        );
      })}
    </AdminStackScreen>
  );
}

/** Live mode: who runs the restaurant in Milliy Biznes (his phone); he then accepts its orders and switches its menu there. */
function OwnerLine({ id, owner }: { id: number; owner: string | null }) {
  const { c } = useTheme();
  const [edit, setEdit] = useState(false);
  const [phone, setPhone] = useState(owner ? '+' + owner : '');
  if (!edit)
    return (
      <Press
        onPress={() => setEdit(true)}
        scale={1}
        haptic="select"
        accessibilityRole="button"
        accessibilityLabel="Restaurant owner"
        style={{ paddingVertical: 10 }}
      >
        <T w="b6" s={13} color={owner ? c.text2 : c.accentText}>
          {owner ? 'Owner: +' + owner + ' · change' : 'Link the owner (Milliy Biznes)'}
        </T>
      </Press>
    );
  return (
    <View style={{ gap: 8, paddingVertical: 10 }}>
      <TextInput
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        placeholder="+998 90 123 45 67"
        placeholderTextColor={c.text3}
        selectionColor={c.text1}
        cursorColor={c.text1}
        accessibilityLabel="Owner phone"
        maxFontSizeMultiplier={1.3}
        style={[
          font('b5', 15, 1.3),
          {
            height: 48,
            borderRadius: 14,
            backgroundColor: c.surface2,
            paddingHorizontal: 14,
            color: c.text1,
          },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <AButton
          label="Cancel"
          tone="surface"
          height={42}
          radius={12}
          size={14}
          style={{ flex: 1 }}
          onPress={() => setEdit(false)}
        />
        <AButton
          label="Save"
          height={42}
          radius={12}
          size={14}
          style={{ flex: 1 }}
          onPress={() => {
            useAdmin.getState().setRestaurantOwner(id, phone);
            setEdit(false);
          }}
        />
      </View>
    </View>
  );
}

/** Live mode: a restaurant an owner applied for in Milliy Biznes; approving shows it to customers, returning it tells him why. */
function ReviewLine({ id }: { id: number }) {
  const { c } = useTheme();
  const r = useAdmin((s) => s.rests.find((x) => x.id === id));
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  if (!r || r.review === 'approved') return null;
  const pending = r.review === 'pending';
  return (
    <View style={{ gap: 8, paddingTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <StatusPill label={pending ? 'Application' : 'Returned'} color={pending ? c.warn : c.err} />
        <T w="b5" s={12.5} className="text-text-3" numberOfLines={1} style={{ flex: 1 }}>
          {pending ? r.address : r.note || r.address}
        </T>
      </View>
      {rejecting ? (
        <TextInput
          value={note}
          onChangeText={setNote}
          autoFocus
          placeholder="What to correct (the owner sees it)"
          placeholderTextColor={c.text3}
          selectionColor={c.text1}
          cursorColor={c.text1}
          accessibilityLabel="Why it is returned"
          maxFontSizeMultiplier={1.3}
          style={[
            font('b5', 15, 1.3),
            {
              height: 48,
              borderRadius: 14,
              backgroundColor: c.surface2,
              paddingHorizontal: 14,
              color: c.text1,
            },
          ]}
        />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {rejecting ? (
          <>
            <AButton
              label="Cancel"
              tone="surface"
              height={42}
              radius={12}
              size={14}
              style={{ flex: 1 }}
              onPress={() => setRejecting(false)}
            />
            <AButton
              label="Return"
              tone="danger"
              height={42}
              radius={12}
              size={14}
              style={{ flex: 1 }}
              onPress={() => {
                void useAdmin.getState().reviewRestaurant(id, 'rejected', note.trim());
                setRejecting(false);
              }}
            />
          </>
        ) : (
          <>
            {pending ? (
              <AButton
                label="Return"
                tone="surface"
                height={42}
                radius={12}
                size={14}
                style={{ flex: 1 }}
                onPress={() => setRejecting(true)}
              />
            ) : null}
            <AButton
              label="Approve"
              icon="check_circle"
              height={42}
              radius={12}
              size={14}
              haptic="success"
              style={{ flex: 1.4 }}
              onPress={() => void useAdmin.getState().reviewRestaurant(id, 'approved')}
            />
          </>
        )}
      </View>
    </View>
  );
}
