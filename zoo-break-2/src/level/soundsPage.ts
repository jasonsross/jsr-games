import { Sounds, type Surface } from './Sounds';

const s = new Sounds();
s.setSettings(0.9);
void s.load();
const steps = (on: Surface) => () => [0, 1, 2, 3, 4, 5].forEach((i) => setTimeout(() => s.step(on), i * 190));
/** Everything a level can play, by name. */
export const LIST: Record<string, Record<string, () => void>> = {
  Animals: {
    'Monkey A (in the game)': () => s.call('monkey', {}, 0), 'Monkey B': () => s.call('monkey', {}, 1), 'Monkey C': () => s.call('monkey', {}, 2), 'Penguin 1': () => s.call('penguin', {}, 0), 'Penguin 2': () => s.call('penguin', {}, 1),
    'Penguin 3': () => s.call('penguin', {}, 2), 'Otter 1': () => s.call('otter', {}, 0), 'Otter 2': () => s.call('otter', {}, 1), 'Otter 3': () => s.call('otter', {}, 2),
  },
  You: {
    'Steps on sand': steps('sand'), 'Steps on grass': steps('grass'), 'Steps on snow': steps('snow'), 'Steps on wood': steps('wood'), 'Steps on stone': steps('stone'),
    Splash: () => s.splash(), Swimming: () => [0, 1, 2].forEach((i) => setTimeout(() => s.paddle(), i * 480)), 'Belly slide': () => s.slide(),
    'Change to the monkey': () => s.swap('monkey'), 'Change to the penguin': () => s.swap('penguin'), 'Drop a peel': () => s.peel(),
  },
  Keepers: {
    'Huh? (man)': () => s.hm('man'), 'Huh? (woman)': () => s.hm('woman'), 'Hey! (man)': () => s.hey('man'), 'Hey! (woman)': () => s.hey('woman'),
    'Net swish': () => s.net(), 'Slips on a peel (man)': () => s.whoops('man'), 'Slips on a peel (woman)': () => s.whoops('woman'),
  },
  Moments: {
    'Key 1': () => s.key(1), 'Key 2': () => s.key(2), 'Key 3': () => s.key(3), 'Key 4': () => s.key(4),
    Lever: () => s.lever(), Gate: () => s.creak(), Caught: () => s.caught(),
    Wriggling: () => [1, 2, 3, 4, 5].forEach((i) => setTimeout(() => s.wriggle(i / 5), i * 160)), 'Free again': () => s.escape(), 'You won!': () => s.win(),
  },
};

for (const [title, sounds] of Object.entries(LIST)) {
  const h = document.createElement('h2');
  h.textContent = title;
  const row = document.createElement('div');
  for (const [name, play] of Object.entries(sounds)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => (s.unlock(), play());
    row.append(b);
  }
  document.querySelector('main')!.append(h, row);
}
