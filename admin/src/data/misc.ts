import type { IconName } from '@/components/ui/icon-glyphs';
import { U } from './eats';

export const CONTACTS = [
  { n: 'Leo Chen', s: 'Brother · +1 (415) 555-0161' },
  { n: 'Sara Kim', s: 'Roommate · +1 (628) 555-0117' },
  { n: 'Mom', s: '+1 (415) 555-0188' },
  { n: 'Jordan Diaz', s: 'Work · +1 (510) 555-0143' },
];

export type InboxItem = { icon: IconName; t: string; s: string; time: string; unread: boolean; /** The server's id of the message (with the taxi server). */ sid?: number };

export const INBOX: InboxItem[] = [
  { icon: 'sell', t: '20% off your next 3 rides', s: 'FALL20 is already applied at checkout. Ends Oct 31.', time: '2h', unread: true },
  { icon: 'workspace_premium', t: 'Try Milliy Pass free for 4 weeks', s: 'Save up to 10% on rides and get priority pickups.', time: 'Yesterday', unread: true },
  { icon: 'receipt_long', t: 'Your Friday trip receipt', s: 'Comfort to Ferry Building · $17.22', time: 'Fri', unread: false },
  { icon: 'verified_user', t: 'New: PIN verification', s: 'Make sure you get in the right car, every time.', time: 'Oct 12', unread: false },
];

export const COMPLIMENTS = ['Smooth driving', 'Clean car', 'Great conversation', 'Expert navigation', 'Above and beyond'];
export const ISSUES = ['Late pickup', 'Unsafe driving', 'Car condition', 'Route problems', 'Rude behaviour'];
export const TIPS = [0, 2, 4, 6];
export const QUICK_REPLIES = ['I’m at the pickup spot', 'Be there in 2 minutes', 'I’m wearing a blue jacket', 'Okay, thanks!'];
export const DRIVER_REPLIES = ['Got it, thanks!', 'Perfect, I’ll pull up by the bus shelter.', 'See you in a moment.'];
export const CANCEL_REASONS = ['Driver is too far', 'Changed my plans', 'Wrong pickup spot', 'Found another ride', 'Other'];

/** Default profile photo of the demo rider. */
export const MAYA_PHOTO = U('1494790108377-be9c29b29330', 300);

/** Colour avatars the rider can pick instead of a photo. */
export const AVATARS = ['#C6F432', '#3DDC97', '#7AA7FF', '#FF9B78', '#E7B6FF', '#FFD25A'];

export const INTERESTS: [string, IconName][] = [
  ['Rides', 'directions_car'],
  ['Eats', 'restaurant'],
  ['Courier', 'package_2'],
  ['Reserve', 'event'],
  ['Moto', 'two_wheeler'],
  ['Business travel', 'work'],
];

export const COURIER_SIZES: [string, string, IconName][] = [
  ['Small', 'Fits in a backpack', 'mail'],
  ['Medium', 'Fits in a car seat', 'inventory_2'],
  ['Large', 'Fits in a trunk', 'package_2'],
];

export const courierPrice = (size: number) => 8.5 + size * 4.25;

export const HELP_TOPICS: [IconName, string][] = [
  ['receipt_long', 'Trip issues and refunds'],
  ['credit_card', 'Account and payment'],
  ['shield', 'Safety and security'],
  ['menu_book', 'A guide to Milliy'],
  ['accessibility_new', 'Accessibility'],
];

export const PASS_PERKS: [IconName, string, string][] = [
  ['savings', 'Up to 10% off rides', 'On Comfort, Green and Milliy Go'],
  ['bolt', 'Priority pickups', 'Get matched before non-members'],
  ['package_2', '$0 Courier fees', 'On deliveries over $15'],
  ['event_available', 'Free Reserve', 'No booking fee when you plan ahead'],
];

export const PASS_PLANS: [string, string, string][] = [
  ['Monthly', '$9.99/mo', 'Cancel anytime'],
  ['Annual', '$96/yr', 'Save 20% · $8/mo'],
];
