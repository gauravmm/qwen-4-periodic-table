// RTP reactivity: for each element, which other elements it reacts with at
// room temperature, and how violent the reaction is.
//
// intensity: 0 = no reaction, 1 = slow/subtle, 2 = vigorous, 3 = violent/explosive
// The matrix is symmetric (intensity(a, b) === intensity(b, a)); both directions
// are filled in automatically.
//
// Chemistry basis (qualitative, room temperature):
// - Halogens (F > Cl > Br > I) attack most metals and many nonmetals; F2 is
//   the strongest oxidizer and reacts with nearly everything except the lightest
//   noble gases.
// - Alkali metals (Li < Na < K < Rb < Cs) react violently with water/halogens/
//   acids/oxygen; Cs and Rb are explosive even with cold water.
// - Noble gases are essentially inert (Xe compounds need extreme conditions;
//   Kr/Xe "react" with F2 only under forcing — excluded here).
// - Aqua-regia dissolves Au/Pt; Hg amalgamates most metals; O2 oxidizes most
//   metals slowly or by fire (alkali, Mg, Al powder); acids attack active
//   metals; water attacks alkali metals and (slowly) some halogen/metal pairs.

const NOBLE = new Set(['He', 'Ne', 'Ar', 'Kr', 'Xe', 'Rn']);
const HALOGENS = new Set(['F', 'Cl', 'Br', 'I', 'At']);
const ALKALI = new Set(['Li', 'Na', 'K', 'Rb', 'Cs', 'Fr']);
const ALKALI_EARTH = new Set(['Be', 'Mg', 'Ca', 'Sr', 'Ba', 'Ra']);
const BASE_METALS = new Set(['Al', 'Zn', 'Fe', 'Cr', 'Ni', 'Sn', 'Pb']); // acid-soluble
const ACTIVE_METALS = new Set([
  'Li', 'Na', 'K', 'Rb', 'Cs', 'Fr',           // alkali
  'Mg', 'Ca', 'Sr', 'Ba', 'Ra',                // alkaline earth
  'Al', 'Zn', 'Fe', 'Cr', 'Ni', 'Sn', 'Pb',    // base metals
  'Mn', 'Cd', 'Be',                            // moderately active
  'La', 'Ce', 'Th', 'U',                       // lanthanides/actinides (rough)
]);
const AMPHOTERIC = new Set(['Al', 'Zn', 'Sn', 'Pb']); // dissolve in NaOH too
const OXIDIZABLE = new Set([
  ...ALKALI, ...ALKALI_EARTH, 'Mg', 'Al', 'Ti', 'Zr', 'Hf', 'Nb', 'Ta',
  'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Zn', 'Cd', 'Sn', 'Sb', 'Bi',
  'La', 'Ce', 'Th', 'U', 'Pu', 'Am',
]);

// explicit violent/special pairs (a, b, intensity)
const PAIRS = [
  // --- water: alkali metals are the headline reaction ---
  ['H2O', 'Li', 2], ['H2O', 'Na', 3], ['H2O', 'K', 3], ['H2O', 'Rb', 3],
  ['H2O', 'Cs', 3], ['H2O', 'Fr', 3],
  ['H2O', 'Ca', 2], ['H2O', 'Sr', 2], ['H2O', 'Ba', 2], ['H2O', 'Ra', 2],
  ['H2O', 'Mg', 1], // slow, hot water only
  ['H2O', 'Cl', 1], // chlorine water (slow hydrolysis)
  ['H2O', 'F', 3],  // fluorine + water: explosive
  ['H2O', 'Br', 1], ['H2O', 'I', 1], // slow disproportionation

  // --- acids (HCl / H2SO4): active metals fizz ---
  ['HCl', 'Li', 3], ['HCl', 'Na', 3], ['HCl', 'K', 3], ['HCl', 'Rb', 3],
  ['HCl', 'Cs', 3], ['HCl', 'Fr', 3],
  ['HCl', 'Mg', 2], ['HCl', 'Ca', 2], ['HCl', 'Sr', 2], ['HCl', 'Ba', 2],
  ['HCl', 'Al', 2], ['HCl', 'Zn', 2], ['HCl', 'Fe', 1], ['HCl', 'Cr', 1],
  ['HCl', 'Ni', 1], ['HCl', 'Sn', 1], ['HCl', 'Mn', 2],
  ['H2SO4', 'Li', 3], ['H2SO4', 'Na', 3], ['H2SO4', 'K', 3], ['H2SO4', 'Rb', 3],
  ['H2SO4', 'Cs', 3], ['H2SO4', 'Fr', 3],
  ['H2SO4', 'Mg', 2], ['H2SO4', 'Ca', 2], ['H2SO4', 'Sr', 2], ['H2SO4', 'Ba', 2],
  ['H2SO4', 'Al', 2], ['H2SO4', 'Zn', 2], ['H2SO4', 'Fe', 1], ['H2SO4', 'Cr', 1],
  ['H2SO4', 'Ni', 1], ['H2SO4', 'Sn', 1], ['H2SO4', 'Mn', 2],
  ['HNO3', 'Cu', 2], ['HNO3', 'Ag', 2], ['HNO3', 'Hg', 1], ['HNO3', 'Pb', 1],
  ['HNO3', 'Zn', 2], ['HNO3', 'Mg', 2], ['HNO3', 'Al', 1], ['HNO3', 'Fe', 1],
  ['HNO3', 'Li', 3], ['HNO3', 'Na', 3], ['HNO3', 'K', 3], ['HNO3', 'Rb', 3],
  ['HNO3', 'Cs', 3], ['HNO3', 'Fr', 3],
  // aqua regia: the only common reagent that dissolves gold/platinum
  ['aquaRegia', 'Au', 2], ['aquaRegia', 'Pt', 2],
  // NaOH: amphoteric metals
  ['NaOH', 'Al', 2], ['NaOH', 'Zn', 1], ['NaOH', 'Sn', 1], ['NaOH', 'Pb', 1],

  // --- oxygen (air): combustion/oxidation ---
  ['O2', 'H2', 3],          // explosive (knallgas)
  ['O2', 'Li', 2], ['O2', 'Na', 3], ['O2', 'K', 3], ['O2', 'Rb', 3],
  ['O2', 'Cs', 3], ['O2', 'Fr', 3],
  ['O2', 'Mg', 3],          // dazzling white flare
  ['O2', 'Al', 2], ['O2', 'Ti', 2], ['O2', 'Zr', 2], ['O2', 'Hf', 2],
  ['O2', 'Ca', 2], ['O2', 'Sr', 2], ['O2', 'Ba', 2], ['O2', 'Ra', 2],
  ['O2', 'Fe', 1], ['O2', 'Zn', 1], ['O2', 'Cr', 1],
  ['O2', 'C', 3], ['O2', 'S', 2], ['O2', 'P', 3], // white P ignites in air

  // --- halogens ---
  ['F', 'H2', 3], ['F', 'Cl', 1], ['F', 'Br', 1], ['F', 'I', 2],
  ['Cl', 'H2', 3], ['Br', 'H2', 2], ['I', 'H2', 1],
  ['F', 'C', 2], ['Cl', 'C', 1], ['Br', 'C', 1], ['I', 'C', 1],
  ['F', 'S', 3], ['Cl', 'S', 2], ['Br', 'S', 1], ['I', 'S', 1],
  ['F', 'P', 3], ['Cl', 'P', 3], ['Br', 'P', 2], ['I', 'P', 1],
  ['F', 'Si', 2], ['Cl', 'Si', 1], ['Br', 'Si', 1], ['I', 'Si', 1],
  ['F', 'B', 2], ['Cl', 'B', 1], ['Br', 'B', 1], ['I', 'B', 1],
  ['F', 'N', 1], ['Cl', 'N', 1], ['Br', 'N', 1], ['I', 'N', 1],
  ['F', 'As', 2], ['Cl', 'As', 1], ['Br', 'As', 1], ['I', 'As', 1],
  ['F', 'Se', 2], ['Cl', 'Se', 1], ['Br', 'Se', 1], ['I', 'Se', 1],
  ['F', 'Te', 2], ['Cl', 'Te', 1], ['Br', 'Te', 1], ['I', 'Te', 1],
  // halogens + metals (F2 attacks nearly all; Cl2/Br2/I2 progressively weaker)
  ['F', 'Na', 3], ['F', 'K', 3], ['F', 'Rb', 3], ['F', 'Cs', 3], ['F', 'Fr', 3],
  ['F', 'Li', 3], ['F', 'Mg', 3], ['F', 'Ca', 3], ['F', 'Sr', 3], ['F', 'Ba', 3],
  ['F', 'Al', 3], ['F', 'Fe', 2], ['F', 'Cu', 2], ['F', 'Zn', 3], ['F', 'Ni', 2],
  ['F', 'Pb', 2], ['F', 'Sn', 2], ['F', 'Ag', 2], ['F', 'Au', 2], ['F', 'Pt', 2],
  ['F', 'Hg', 2], ['F', 'Ti', 2], ['F', 'Zr', 2], ['F', 'Hf', 2], ['F', 'Nb', 2],
  ['F', 'Ta', 2], ['F', 'V', 2], ['F', 'Cr', 2], ['F', 'Mn', 2], ['F', 'Co', 2],
  ['F', 'Cd', 2], ['F', 'Be', 2], ['F', 'Sb', 2], ['F', 'Bi', 2],
  ['Cl', 'Na', 3], ['Cl', 'K', 3], ['Cl', 'Rb', 3], ['Cl', 'Cs', 3], ['Cl', 'Fr', 3],
  ['Cl', 'Li', 3], ['Cl', 'Mg', 2], ['Cl', 'Ca', 2], ['Cl', 'Fe', 2],
  ['Cl', 'Cu', 1], ['Cl', 'Zn', 2], ['Cl', 'Al', 2], ['Cl', 'Sn', 1],
  ['Cl', 'Pb', 1], ['Cl', 'Ag', 1], ['Cl', 'Hg', 1],
  ['Br', 'Na', 3], ['Br', 'K', 3], ['Br', 'Rb', 3], ['Br', 'Cs', 3], ['Br', 'Fr', 3],
  ['Br', 'Li', 2], ['Br', 'Mg', 1], ['Br', 'Fe', 1], ['Br', 'Zn', 1],
  ['Br', 'Al', 1], ['Br', 'Cu', 1], ['Br', 'Ag', 1], ['Br', 'Hg', 1],
  ['I', 'Na', 2], ['I', 'K', 2], ['I', 'Rb', 2], ['I', 'Cs', 2], ['I', 'Fr', 2],
  ['I', 'Li', 1], ['I', 'Al', 1], ['I', 'Fe', 1], ['I', 'Zn', 1],
  ['I', 'Hg', 1],

  // --- mercury amalgamation (Hg wets/attacks most metals) ---
  ['Hg', 'Au', 1], ['Hg', 'Ag', 1], ['Hg', 'Zn', 1], ['Hg', 'Cu', 1],
  ['Hg', 'Sn', 1], ['Hg', 'Na', 3], ['Hg', 'K', 3], ['Hg', 'Li', 2],
  ['Hg', 'Rb', 3], ['Hg', 'Cs', 3], ['Hg', 'Fr', 3],

  // --- acids vs halogens / nonmetals (minor) ---
  ['HCl', 'F', 2], // fluorine + HCl -> HF + Cl2 (vigorous)
];

// build symmetric matrix: REACT[a][b] = intensity
export const REACT = new Map();

function key(sym) { return sym; }

function set(a, b, v) {
  if (!REACT.has(a)) REACT.set(a, new Map());
  if (!REACT.has(b)) REACT.set(b, new Map());
  REACT.get(a).set(b, v);
  REACT.get(b).set(a, v);
}

for (const [a, b, v] of PAIRS) set(key(a), key(b), v);

// --- generic rules ---
// halogens attack active/oxidizable metals (F strongest)
for (const h of ['F', 'Cl', 'Br', 'I']) {
  const base = h === 'F' ? 2 : h === 'Cl' ? 1 : 0;
  for (const m of OXIDIZABLE) {
    const cur = REACT.get(h)?.get(m) ?? 0;
    let v = base;
    if (ALKALI.has(m)) v = base + 1; // alkali + halogen: violent
    if (v > cur) set(h, m, Math.min(v, 3));
  }
}
// oxygen + remaining oxidizable metals not covered above
for (const m of OXIDIZABLE) {
  const cur = REACT.get('O2')?.get(m) ?? 0;
  if (cur === 0) {
    let v = 1;
    if (ALKALI.has(m)) v = 3;
    else if (ALKALI_EARTH.has(m)) v = 2;
    set('O2', m, v);
  }
}
// acids vs amphoteric metals (NaOH)
for (const m of AMPHOTERIC) {
  const cur = REACT.get('NaOH')?.get(m) ?? 0;
  if (cur === 0) set('NaOH', m, 1);
}

// pseudo-element list for the matrix: real elements + reagents
export const REAGENTS = [
  ['H2O', 'Water', 'liquid'],
  ['HCl', 'Hydrochloric acid', 'liquid'],
  ['H2SO4', 'Sulfuric acid', 'liquid'],
  ['HNO3', 'Nitric acid', 'liquid'],
  ['aquaRegia', 'Aqua regia', 'liquid'],
  ['NaOH', 'Sodium hydroxide', 'liquid'],
  ['O2', 'Oxygen (air)', 'gas'],
];

export const REAGENT_SET = new Set(REAGENTS.map(r => r[0]));

// intensity label + color for the visual
export function intensityInfo(v) {
  if (v >= 3) return { label: 'violent / explosive', color: '#ff3b30' };
  if (v === 2) return { label: 'vigorous', color: '#ff9500' };
  if (v === 1) return { label: 'slow / mild', color: '#ffd60a' };
  return null;
}