import { rand, randNormal } from '../core/rng.js';
import { clamp } from '../core/util.js';

const FIRST = ['Aarav', 'Meera', 'Kabir', 'Anika', 'Rohan', 'Ishita', 'Vikram', 'Leela', 'Arjun', 'Nandini', 'Farhan', 'Zoya', 'Samuel', 'Grace', 'Tenzin', 'Pema', 'Harpreet', 'Simran', 'Dev', 'Kavya', 'Imran', 'Sana', 'Thomas', 'Asha', 'Ravi', 'Usha', 'Kiran', 'Lakshmi', 'Nikhil', 'Tara', 'Omar', 'Divya'];
const LAST = ['Rao', 'Iyer', 'Khan', 'Menon', 'Singh', 'Das', 'Patel', 'Bose', 'Reddy', 'Kaur', 'Fernandes', 'Sharma', 'Nair', 'Mehta', 'Ghosh', 'Joshi', 'Pillai', 'Lama', 'Shah', 'Verma', 'Kulkarni', 'Mathew', 'Ansari', 'Chawla', 'Dutta', 'Gill', 'Hegde', 'Saxena'];

// Ability and integrity by how a person was chosen: [ability mean, sd, integrity mean, sd].
// Modelling assumption, stated openly in docs/GOVERNANCE.md. No route dominates on both.
export const SELECTION = {
  popular_election: [55, 13, 56, 13], legislative_election: [57, 12, 54, 12], merit_appointment: [66, 9, 54, 12], executive_appointment: [58, 12, 49, 14],
  hereditary: [51, 17, 52, 17], council_rotation: [53, 10, 58, 10], sortition: [47, 11, 63, 9],
};
export const SELECTION_IDS = Object.keys(SELECTION);

/**
 * A new office holder. Names come from the town's own stream; ability comes from the shared stream,
 * so two towns using the same method at the same time draw equally able people.
 */
export function appoint(c, selection, salary, label) {
  const { seed, t, day } = c;
  const n = t.gov?.personSeq ?? 0;
  if (t.gov) t.gov.personSeq = n + 1;
  const [am, as, im, is] = SELECTION[selection] ?? SELECTION.executive_appointment;
  const pay = clamp((salary - 1100) / 220, -4, 6);
  const stream = `people:${t.id}`;
  return {
    name: `${FIRST[Math.floor(rand(seed, stream, day, 'first', n) * FIRST.length)]} ${LAST[Math.floor(rand(seed, stream, day, 'last', n) * LAST.length)]}`,
    ability: Math.round(clamp(am + as * randNormal(seed, 'town', day, `ability-${label}`) + pay, 10, 97)),
    integrity: Math.round(clamp(im + is * randNormal(seed, 'town', day, `integrity-${label}`) + pay * 0.6, 8, 97)),
    since: day, selection,
  };
}
