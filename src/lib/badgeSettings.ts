import User from '@/models/User';

const USUAL = {
  thresholds: {critical: 3, urgent: 7, upcoming: 14, planned: 21},
  colors: {
    critical: 'bg-red-500',
    urgent: 'bg-red-500',
    upcoming: 'bg-orange-500',
    planned: 'bg-purple-500',
    longTerm: 'bg-green-500',
  },
  animations: {critical: '1s', urgent: '3s'},
};

/** Which colour a due date gets, and from how many days on. Null when there is no such account. */
export async function readBadgeSettings(email: string) {
  const user = await User.findOne({email}).select('badgeSettings');
  return user && (user.badgeSettings || USUAL);
}
