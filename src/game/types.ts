export type ToolId =
  | 'grab'
  | 'punch'
  | 'axe'
  | 'sword'
  | 'chainsaw'
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'sniper'
  | 'minigun'
  | 'laser'
  | 'flamethrower'
  | 'rpg'
  | 'grenade'
  | 'bomb'
  | 'anvil'
  | 'barrel'
  | 'lightning'
  | 'tornado'
  | 'shockwave'
  | 'freeze'
  | 'meteor'
  | 'blackhole'
  | 'gravity';

export type TransformId =
  | 'normal'
  | 'giant'
  | 'titan'
  | 'mini'
  | 'super'
  | 'ninja'
  | 'cyber'
  | 'zombie_form';

export type GoreLevel = 'soft' | 'normal' | 'extreme';

export type CharacterPresetId = 'noob' | 'dummy' | 'knight' | 'zombie' | 'bacon';

export type FaceExpression = 'neutral' | 'hurt' | 'shock' | 'ko';

export type BodyPartId =
  | 'torso'
  | 'head'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

export interface GameStats {
  dolls: number;
  hits: number;
  dismemberments: number;
  koCount: number;
}

export interface CharacterPreset {
  id: CharacterPresetId;
  label: string;
  skin: number;
  torso: number;
  legs: number;
  accent: number;
  bloodColor: number;
  boneColor: number;
  hairType: 'dark_short' | 'brown_wave' | 'blonde_short' | 'black_crop' | 'cap';
}

export const CHARACTER_PRESETS: Record<CharacterPresetId, CharacterPreset> = {
  noob: {
    id: 'noob',
    label: 'Ciudadano',
    skin: 0xf0c7a4,
    torso: 0x244a7a,
    legs: 0x2e4159,
    accent: 0x1b375c,
    bloodColor: 0xb90d17,
    boneColor: 0xefe9dc,
    hairType: 'dark_short',
  },
  dummy: {
    id: 'dummy',
    label: 'Casual',
    skin: 0xdca880,
    torso: 0x4b5563,
    legs: 0x5c5346,
    accent: 0xd1d5db,
    bloodColor: 0xc2111d,
    boneColor: 0xf2eee4,
    hairType: 'cap',
  },
  knight: {
    id: 'knight',
    label: 'Deportista',
    skin: 0xe6bc96,
    torso: 0x8f242b,
    legs: 0x282f3a,
    accent: 0xe2e8f0,
    bloodColor: 0xb90d17,
    boneColor: 0xece6d9,
    hairType: 'blonde_short',
  },
  zombie: {
    id: 'zombie',
    label: 'Viajero',
    skin: 0x8d5b3e,
    torso: 0x435442,
    legs: 0x2c3440,
    accent: 0x2f3b2f,
    bloodColor: 0xb00e18,
    boneColor: 0xe8e1d2,
    hairType: 'black_crop',
  },
  bacon: {
    id: 'bacon',
    label: 'Urbano',
    skin: 0xf2ccb0,
    torso: 0x2d333d,
    legs: 0x285087,
    accent: 0xe2e8f0,
    bloodColor: 0xb90d17,
    boneColor: 0xefe9dc,
    hairType: 'brown_wave',
  },
};

export interface ToolInfo {
  id: ToolId;
  label: string;
  key?: string;
  hint: string;
  group: 'control' | 'melee' | 'firearm' | 'heavy' | 'power';
}

export const TOOLS: ToolInfo[] = [
  {
    id: 'grab',
    label: 'Agarrar',
    key: '1',
    hint: 'Arrastra y lanza muñecos contra el suelo o las trampas',
    group: 'control',
  },
  {
    id: 'punch',
    label: 'Bate',
    key: '2',
    hint: 'Batazo brutal que manda a volar a la persona',
    group: 'melee',
  },
  {
    id: 'axe',
    label: 'Hacha',
    hint: 'Corte pesado que arranca extremidades con gran impacto',
    group: 'melee',
  },
  {
    id: 'sword',
    label: 'Katana',
    key: '3',
    hint: 'Desliza o haz clic para cortar extremidades limpio',
    group: 'melee',
  },
  {
    id: 'chainsaw',
    label: 'Sierra',
    key: '4',
    hint: 'Mantén pulsado para triturar con chispas y cortes',
    group: 'melee',
  },
  {
    id: 'pistol',
    label: 'Pistola',
    key: '5',
    hint: 'Disparos rápidos y precisos de alto impacto',
    group: 'firearm',
  },
  {
    id: 'smg',
    label: 'Subfusil',
    key: '6',
    hint: 'Mantén pulsado para ráfaga rápida y ligera',
    group: 'firearm',
  },
  {
    id: 'rifle',
    label: 'Rifle AK',
    hint: 'Ráfaga automática potente de medio y largo alcance',
    group: 'firearm',
  },
  {
    id: 'shotgun',
    label: 'Escopeta',
    key: '7',
    hint: 'Ráfaga de perdigones con fuerte retroceso',
    group: 'firearm',
  },
  {
    id: 'sniper',
    label: 'Francotirador',
    key: '8',
    hint: 'Tiro de largo alcance con potencia devastadora',
    group: 'firearm',
  },
  {
    id: 'minigun',
    label: 'Minigun',
    key: '9',
    hint: 'Mantén pulsado para fuego continuo y ráfaga de sangre',
    group: 'firearm',
  },
  {
    id: 'laser',
    label: 'Láser',
    hint: 'Rayo de energía cian que desintegra con gran precisión',
    group: 'firearm',
  },
  {
    id: 'flamethrower',
    label: 'Lanzallamas',
    hint: 'Mantén pulsado para proyectar fuego y humo intenso',
    group: 'firearm',
  },
  {
    id: 'rpg',
    label: 'Lanzacohetes',
    key: '0',
    hint: 'Dispara un cohete explosivo guiado hacia la mira',
    group: 'firearm',
  },
  {
    id: 'grenade',
    label: 'Granada',
    hint: 'Lanza una granada rápida de fragmentación',
    group: 'heavy',
  },
  {
    id: 'bomb',
    label: 'Bomba',
    hint: 'Lanza un explosivo con mecha que vuela todo en pedazos',
    group: 'heavy',
  },
  {
    id: 'anvil',
    label: 'Yunque',
    hint: 'Deja caer un yunque de acero desde el cielo',
    group: 'heavy',
  },
  {
    id: 'barrel',
    label: 'Barril',
    hint: 'Coloca un barril explosivo con reacción en cadena',
    group: 'heavy',
  },
  {
    id: 'lightning',
    label: 'Rayo',
    hint: 'Invoca un rayo eléctrico del cielo sobre el punto elegido',
    group: 'power',
  },
  {
    id: 'tornado',
    label: 'Tornado',
    hint: 'Crea un torbellino que levanta y arroja a todos',
    group: 'power',
  },
  {
    id: 'shockwave',
    label: 'Onda',
    hint: 'Empuja violentamente todo alrededor con energía expansiva',
    group: 'power',
  },
  {
    id: 'freeze',
    label: 'Hielo',
    hint: 'Congela a las personas cercanas en escarcha',
    group: 'power',
  },
  {
    id: 'meteor',
    label: 'Meteorito',
    hint: 'Hace caer un meteorito en llamas desde el cielo',
    group: 'power',
  },
  {
    id: 'blackhole',
    label: 'Agujero negro',
    hint: 'Absorbe violentamente a todos hacia un vórtice oscuro',
    group: 'power',
  },
  {
    id: 'gravity',
    label: 'Gravedad cero',
    hint: 'Eleva a las personas flotando lentamente en el aire',
    group: 'power',
  },
];

export interface TransformInfo {
  id: TransformId;
  label: string;
  hint: string;
  accent: string;
}

export const TRANSFORMS: TransformInfo[] = [
  {
    id: 'normal',
    label: 'Normal',
    hint: 'Estatura y fuerza estándar de persona',
    accent: '#94a3b8',
  },
  {
    id: 'giant',
    label: 'Gigante',
    hint: 'Cámara alta con golpes colosales y mayor alcance',
    accent: '#f97316',
  },
  {
    id: 'titan',
    label: 'Titán',
    hint: 'Altura descomunal con impactos sísmicos masivos',
    accent: '#dc2626',
  },
  {
    id: 'mini',
    label: 'Mini',
    hint: 'Tamaño pequeño, ágil y con saltos altos',
    accent: '#38bdf8',
  },
  {
    id: 'super',
    label: 'Superhéroe',
    hint: 'Velocidad extrema, supersalto e impactos dorados',
    accent: '#eab308',
  },
  {
    id: 'ninja',
    label: 'Ninja',
    hint: 'Agilidad veloz, sigilo y saltos acrobáticos',
    accent: '#a855f7',
  },
  {
    id: 'cyber',
    label: 'Cyborg',
    hint: 'Visión eléctrica con disparos de plasma cargados',
    accent: '#06b6d4',
  },
  {
    id: 'zombie_form',
    label: 'Zombi',
    hint: 'Visión verdosa e infecta a los ciudadanos al golpearlos',
    accent: '#22c55e',
  },
];
