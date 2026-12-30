// Funny names given to the players who don't type one. 20 characters at most
import { language } from './i18n.js';

export const names = {
  en: [
    'Captain Waffle', 'Sir Zigzag', 'Lady Detour', 'Baron von Fence', 'Disco Turnip', 'Professor Pickle', 'Sneaky Biscuit',
    'Admiral Noodle', 'Turbo Snail', 'Princess Shortcut', 'Doctor Dead End', 'Wobbly Wizard', 'Count Corridor', 'Mighty Muffin',
    'Agent Broccoli', 'Lost Tourist', 'Grumpy Pancake', 'Ninja Potato', 'Madame U-Turn', 'Lord Left Right', 'Funky Hedgehog',
    'Cosmic Sausage', 'Granny Rocket', 'Pirate Meatball', 'Sleepy Compass', 'Duke of Dominoes',
  ],
  fr: [
    'Capitaine Gaufre', 'Mamie Zigzag', 'Baron du Détour', 'Comtesse Couloir', 'Navet Disco', 'Professeur Radis', 'Biscuit Furtif',
    'Amiral Nouille', 'Escargot Turbo', 'Reine du Raccourci', 'Docteur Impasse', 'Agent Brocoli', 'Touriste Perdu', 'Crêpe Grincheuse',
    'Patate Ninja', 'Madame Demi-Tour', 'Hérisson Funky', 'Saucisse Cosmique', 'Papi Fusée', 'Pirate Boulette', 'Boussole Endormie',
    'Duc des Dominos', 'Cornichon Masqué', 'Sire Tourne-en-Rond', 'Fromage Fugitif', 'Général Chaussette',
  ],
};

/** Draw names that are all different */
export function randomNames(count) {
  const list = [...names[language()]];
  return Array.from({ length: count }, () => list.splice(Math.floor(Math.random() * list.length), 1)[0]);
}
