/**
 * Authentication seam. Onboarding talks to this interface only (EXPO_PUBLIC_AUTH_PROVIDER).
 *
 * - `mock`     — offline demo, as in the prototype: any 10-digit US number, any 4-digit code (4821 is suggested).
 */
import { setToken, taxi, TaxiError, taxiOn } from './taxi';

export type AuthUser = {
  id: string;
  first: string;
  last: string;
  email: string | null;
  phone: string | null;
};
export type Session = { accessToken: string; user: AuthUser; isNew: boolean };

export interface AuthProvider {
  /** Digits in the SMS code. */
  readonly codeLength: number;
  /** "Call me with a code instead" is available. */
  readonly voiceCodes: boolean;
  /** "Continue with Apple / Google" is available. */
  readonly social: boolean;
  /** Show the prototype's "From Messages" suggestion with this code (demo only). */
  readonly demoCode: string | null;
  startVerification(phoneDigits: string, channel?: 'sms' | 'call'): Promise<{ expiresInSec: number }>;
  checkVerification(phoneDigits: string, code: string, register?: boolean): Promise<Session>;
  socialSignIn(provider: 'apple' | 'google', idToken?: string): Promise<Session>;
  /** Re-create the Milliy session from a sign-in the provider kept on the device. */
  restore(): Promise<Session | null>;
  signOut(): Promise<void>;
}

/** A failure with copy that is safe to show on the onboarding screens. */
export class AuthError extends Error {
  /** The taxi server's code for the failure, when it gave one ("not_a_driver": the number can register). */
  code?: string;
}

export const DEMO_OTP = '4821';

const demo = (phone: string | null): AuthUser => ({
  id: 'u_demo',
  first: 'Maya',
  last: 'Chen',
  email: '', // blurred in the video
  phone,
});

const mock: AuthProvider = {
  codeLength: 4,
  voiceCodes: true,
  social: true,
  demoCode: DEMO_OTP,
  async startVerification(phone) {
    if (!/^\d{10}$/.test(phone)) throw new AuthError('US numbers only in this prototype');
    return { expiresInSec: 600 };
  },
  async checkVerification(phone, code) {
    if (!/^\d{4}$/.test(code)) throw new AuthError('Enter the 4-digit code');
    return { accessToken: 'mock-token', user: demo(phone), isNew: true };
  },
  async socialSignIn() {
    return { accessToken: 'mock-token', user: demo(null), isNew: true };
  },
  restore: async () => null,
  signOut: async () => {},
};

/** The taxi server: a real SMS code (the server echoes it on a development instance, shown as the "From Messages" chip). */
let devCode: string | null = null;
const asAuthError = (e: unknown) => {
  const err = e instanceof TaxiError ? new AuthError(e.message) : new AuthError('Please try again.');
  if (e instanceof TaxiError) err.code = e.code;
  return err;
};
const server: AuthProvider = {
  codeLength: 4,
  voiceCodes: false,
  social: false,
  get demoCode() {
    return devCode;
  },
  async startVerification(phone) {
    try {
      const r = await taxi.otpStart('998' + phone);
      devCode = r.dev_code ?? null;
      return { expiresInSec: 300 };
    } catch (e) {
      throw asAuthError(e);
    }
  },
  async checkVerification(phone, code, register) {
    try {
      const r = await taxi.otpVerify('998' + phone, code, register);
      await setToken(r.token);
      const [first = '', ...rest] = r.user.name.split(' ');
      return { accessToken: r.token, user: { id: String(r.user.id), first, last: rest.join(' '), email: null, phone: r.user.phone }, isNew: r.is_new };
    } catch (e) {
      throw asAuthError(e);
    }
  },
  async socialSignIn() {
    throw new AuthError('Telefon raqami orqali kiring');
  },
  async restore() {
    return null;
  },
  async signOut() {
    await setToken(null);
  },
};

export const auth = (): AuthProvider => (taxiOn ? server : mock);
