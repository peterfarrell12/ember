// The client's own screens, walked at every width and theme once the flows have filled them. `go` opens the
// screen from a fresh reload on Today. A new client screen that a coach changes gets a line here.
import { act, settle, tap } from '../../boot.mjs';

const tab = t => async pg => act(pg, 'tab', { tab: t });
const set = sec => async pg => {
  await act(pg, 'tab', { tab: 'settings' });
  await act(pg, 'stGo', { sec });
};
const A = "The client's side";
export const CLIENT_SCREENS = [
  { id: 'today', area: A, name: 'Today with a coach', go: tab('today') },
  { id: 'space', area: A, name: 'The Coach space', go: async pg => act(pg, 'coachSpace') },
  { id: 'chat', area: A, name: 'The conversation with the coach', go: async pg => act(pg, 'chat') },
  { id: 'hub', area: A, name: 'Messages: the coach and group chats', go: async pg => act(pg, 'msgHub') },
  { id: 'train', area: A, name: 'Train', go: tab('train') },
  { id: 'nutrition', area: A, name: 'Nutrition', go: tab('nutrition') },
  { id: 'progress', area: A, name: 'Progress', go: tab('progress') },
  {
    id: 'habits',
    area: A,
    name: 'Progress: Habits',
    go: async pg => (await act(pg, 'tab', { tab: 'progress' }), act(pg, 'progView', { id: 'habits' })),
  },
  { id: 'calendar', area: A, name: 'The calendar', go: async pg => act(pg, 'cal') },
  { id: 'you', area: A, name: 'You', go: async pg => tap(pg, '#chipYou:not(.hide), .tabs [data-tab="you"]') },
  { id: 'set.coach', area: A, name: 'Settings: Your coach', go: set('coach') },
  { id: 'set.rem', area: A, name: 'Settings: Reminders and notifications', go: set('rem') },
  { id: 'set.priv', area: A, name: 'Settings: Privacy and data', go: set('priv') },
  { id: 'sees', area: A, name: 'What the coach can see', go: async pg => act(pg, 'myCoach') },
];
