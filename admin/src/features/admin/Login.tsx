import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { font, T } from '@/components/ui/text';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';
import { AButton, AdminStackScreen, AdminTitle } from './ui';

/** Milliy Admin's sign-in: an admin's own login and password (a staff account of the admin role); the session is kept in the phone's
 * secure storage. Without a login the password is the server's ADMIN_PASSWORD, to make the first admin. */
export function AdminLogin({ checking }: { checking: boolean }) {
  const { c } = useTheme();
  const error = useAdmin((s) => s.error);
  const loading = useAdmin((s) => s.loading);
  const [pw, setPw] = useState('');
  const [login, setLogin] = useState('');
  const submit = () => {
    if (pw.trim() && !loading) void useAdmin.getState().signIn(pw, login);
  };
  if (checking) return <AdminStackScreen>{null}</AdminStackScreen>;
  return (
    <AdminStackScreen>
      <AdminTitle title="Milliy Admin" lede="Kirish uchun login va parolingizni yozing." />
      <TextInput
        value={login}
        onChangeText={setLogin}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        placeholder="Login"
        placeholderTextColor={c.text3}
        selectionColor={c.text1}
        cursorColor={c.text1}
        accessibilityLabel="Login"
        maxFontSizeMultiplier={1.3}
        style={[font('b5', 16, 1.3), { height: 52, borderRadius: 14, backgroundColor: c.surface2, paddingHorizontal: 16, color: c.text1 }]}
      />
      <TextInput
        value={pw}
        onChangeText={setPw}
        onSubmitEditing={submit}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        placeholder="Parol"
        placeholderTextColor={c.text3}
        selectionColor={c.text1}
        cursorColor={c.text1}
        accessibilityLabel="Parol"
        maxFontSizeMultiplier={1.3}
        style={[font('b5', 16, 1.3), { height: 52, borderRadius: 14, backgroundColor: c.surface2, paddingHorizontal: 16, color: c.text1 }]}
      />
      {error ? (
        <T w="b5" s={13} color={c.err}>
          {error}
        </T>
      ) : null}
      <AButton label={loading ? 'Checking…' : 'Sign in'} icon="admin_panel_settings" onPress={submit} />
      <View />
    </AdminStackScreen>
  );
}
