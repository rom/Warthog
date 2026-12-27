// Everything that can be destroyed, with its toughness, value and weapons.
// arm: how much of the gun's punch the armour takes away. pts: score.
export const UNITS = {
  t72: { hp: 100, arm: 0.42, pts: 150, v: 9, gun: { r: 1800, cad: 7, dmg: 42 }, mg: 900 }, t55: { hp: 85, arm: 0.32, pts: 120, v: 9, gun: { r: 1600, cad: 8, dmg: 34 }, mg: 900 }, m1: { hp: 150, arm: 0.5, pts: -400, v: 10, gun: { r: 2000, cad: 7, dmg: 40 } },
  bmp: { hp: 60, arm: 0.15, pts: 90, v: 11, gun: { r: 1500, cad: 3.4, dmg: 13 }, mg: 1300 }, bmd: { hp: 48, arm: 0.1, pts: 90, v: 12, gun: { r: 1400, cad: 3.4, dmg: 11 }, mg: 1300 }, btr: { hp: 45, arm: 0.1, pts: 80, v: 13, gun: { r: 1300, cad: 2.6, dmg: 8 }, mg: 1400 }, bradley: { hp: 80, arm: 0.2, pts: -350, v: 11, gun: { r: 1700, cad: 3, dmg: 14 } },
  zsu: { hp: 50, arm: 0.1, pts: 200, v: 9, aaa: { r: 2600, rate: 26, burst: 1.5, pause: 2.2 }, rwr: 'A' }, sam: { hp: 50, arm: 0.1, pts: 300, v: 8, sam: { r: 7200, min: 45, lock: 4.5, reload: 13 }, rwr: '8' }, radar: { hp: 30, arm: 0, pts: 250, v: 0, rwr: 'S' },
  truck: { hp: 24, arm: 0, pts: 40, v: 13, load: 1 }, tanker: { hp: 20, arm: 0, pts: 70, v: 12, boom: 'fuel' }, grad: { hp: 26, arm: 0, pts: 120, v: 12, art: { cad: 26 }, boom: 'ammo' }, command: { hp: 28, arm: 0, pts: 200, v: 12 }, jeep: { hp: 16, arm: 0, pts: 40, v: 15, mg: 900 }, scud: { hp: 45, arm: 0, pts: 500, v: 7, boom: 'fuel' }, howitzer: { hp: 30, arm: 0, pts: 100, v: 0, art: { cad: 15 } },
  mi8: { hp: 42, arm: 0, pts: 200, v: 48, air: 1 }, ka52: { hp: 60, arm: 0.1, pts: 300, v: 55, air: 1, mg: 1500, gun: { r: 2200, cad: 5, dmg: 26 } }, il76: { hp: 160, arm: 0, pts: 800, v: 70, air: 1, boom: 'fuel' }, fighter: { hp: 34, arm: 0, pts: 300, v: 0, boom: 'fuel' },
  soldier: { hp: 7, arm: 0, pts: 15, v: 3.4, foot: 1, mg: 700 }, manpad: { hp: 7, arm: 0, pts: 80, v: 0, foot: 1, ir: { r: 3600, lock: 3.2, reload: 17 } },
  // fixed targets
  tent: { hp: 18, arm: 0, pts: 30, fix: 1 }, bunker: { hp: 170, arm: 0.6, pts: 150, fix: 1, mg: 1000 }, ammo: { hp: 24, arm: 0, pts: 150, fix: 1, boom: 'ammo' }, fuel: { hp: 60, arm: 0, pts: 250, fix: 1, boom: 'fuel' }, hangar: { hp: 200, arm: 0.2, pts: 200, fix: 1 }, depot: { hp: 140, arm: 0.1, pts: 150, fix: 1 }, mast: { hp: 40, arm: 0.1, pts: 150, fix: 1 }, tower: { hp: 150, arm: 0.2, pts: 250, fix: 1 }, block: { hp: 260, arm: 0.3, pts: 0, fix: 1 }, house: { hp: 80, arm: 0, pts: 40, fix: 1, mg: 700 }, flat: { hp: 90, arm: 0, pts: 40, fix: 1, mg: 700 }, bridge: { hp: 420, arm: 0.8, pts: 500, fix: 1 },
};
// Six grades. hurt: damage taken, aim: enemy accuracy, lock: how fast missiles
// come, splash: help radius for your weapons, ammo and score multipliers.
export const DIFFS = {
  supereasy: { hurt: 0.16, aim: 0.3, lock: 0.35, splash: 2.3, ammo: 2, score: 0.5, assist: 2, flare: 0.75, foe: 0.45 }, easy: { hurt: 0.38, aim: 0.5, lock: 0.6, splash: 1.7, ammo: 1.4, score: 0.75, assist: 1, flare: 0.55, foe: 0.7 }, normal: { hurt: 0.6, aim: 0.75, lock: 0.9, splash: 1.3, ammo: 1, score: 1, assist: 0, flare: 0.4, foe: 1 },
  hard: { hurt: 1, aim: 1, lock: 1.2, splash: 1.1, ammo: 0.9, score: 1.4, assist: 0, flare: 0.3, foe: 1.2 }, superhard: { hurt: 1.35, aim: 1.25, lock: 1.5, splash: 1, ammo: 0.8, score: 1.8, assist: 0, flare: 0.23, foe: 1.4 }, insane: { hurt: 1.8, aim: 1.6, lock: 2, splash: 0.9, ammo: 0.7, score: 2.5, assist: 0, flare: 0.16, foe: 1.7 },
};
// What each nation's aircraft carries.
export const NATIONS = {
  us: { gun: 1350, flares: 90, agm: 4, rkt: 38, mk82: 6, cbu: 4, aim9: 2 }, ukraine: { gun: 1150, flares: 180, agm: 4, rkt: 57, mk82: 6, cbu: 2, aim9: 2 }, nato: { gun: 1150, flares: 120, agm: 6, rkt: 38, mk82: 6, cbu: 3, aim9: 2 },
};
export const WEAPONS = ['agm', 'rkt', 'mk82', 'cbu', 'aim9'];
