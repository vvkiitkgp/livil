import type { GuideStep } from '../artist/Guide';
import { DEMO_ID } from './demo';

const SONG = `/sponsor/songs/${DEMO_ID}`;

export const GUIDE: readonly GuideStep[] = [
  {
    path: '/sponsor/songs',
    targets: ['menu-songs', 'filters'],
    title: 'Find songs here',
    text: 'See the songs you can advertise on, and how many plays each one has.',
  },
  {
    path: SONG,
    targets: ['stats'],
    title: 'Check the numbers',
    text: 'Open a song to listen to it and see its plays, likes, comments and ad prices.',
  },
  {
    path: `${SONG}/book`,
    targets: ['options'],
    title: 'Pick ads and dates',
    text: 'Choose one or more ads, then your dates. Each ad has its own price, set by the artist.',
  },
  {
    path: '/sponsor/wallet',
    targets: ['money'],
    title: 'Your money is here',
    text: 'Your wallet pays for your ads. Adding money is not open yet, so only free ads can be booked for now.',
  },
  {
    path: `${SONG}/book`,
    targets: ['send'],
    title: 'Send your request here',
    text: 'The price is put on hold when you send it. What is not accepted comes back to your wallet.',
  },
  {
    path: `/sponsor/requests/${DEMO_ID}`,
    targets: ['steps'],
    title: 'Follow your request',
    text: 'Livil checks your ad, then the artist answers. Each step is ticked here.',
  },
];
