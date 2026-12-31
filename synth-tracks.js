/**
 * Built-in curated studio music library (100% offline, instant playback, copyright-free).
 * Each track includes rich musical data (chords, bass, melody, drums, vibe) rendered
 * in real time by synth-engine.js with bespoke generated SVG album covers.
 */

export function makeCoverSvg({ c1, c2, c3, glyph = 'wave', label = '' }) {
  let art = '';
  if (glyph === 'vinyl') {
    art = `
      <circle cx="200" cy="200" r="126" fill="rgba(0,0,0,0.42)" />
      <circle cx="200" cy="200" r="102" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
      <circle cx="200" cy="200" r="78" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
      <circle cx="200" cy="200" r="46" fill="${c3}" opacity="0.9"/>
      <circle cx="200" cy="200" r="12" fill="#0d0d0d"/>`;
  } else if (glyph === 'sun') {
    art = `
      <circle cx="200" cy="178" r="88" fill="${c3}" opacity="0.92"/>
      <g fill="rgba(10,10,18,0.85)">
        <rect x="0" y="218" width="400" height="10"/><rect x="0" y="236" width="400" height="13"/>
        <rect x="0" y="258" width="400" height="17"/><rect x="0" y="286" width="400" height="120"/>
      </g>
      <path d="M0 315 L400 315 M0 345 L400 345 M0 375 L400 375 M200 286 L40 400 M200 286 L360 400 M200 286 L120 400 M200 286 L280 400" stroke="${c2}" stroke-opacity="0.45" stroke-width="2"/>`;
  } else if (glyph === 'rings') {
    art = `
      <circle cx="200" cy="200" r="142" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="22"/>
      <circle cx="200" cy="200" r="96" fill="none" stroke="${c3}" stroke-opacity="0.55" stroke-width="18"/>
      <circle cx="200" cy="200" r="48" fill="rgba(255,255,255,0.82)"/>`;
  } else if (glyph === 'bars') {
    art = `
      <g fill="rgba(255,255,255,0.88)">
        <rect x="78" y="176" width="22" height="118" rx="11" opacity="0.55"/>
        <rect x="116" y="116" width="22" height="178" rx="11" opacity="0.82"/>
        <rect x="154" y="146" width="22" height="148" rx="11"/>
        <rect x="192" y="88" width="22" height="206" rx="11" fill="${c3}"/>
        <rect x="230" y="132" width="22" height="162" rx="11"/>
        <rect x="268" y="160" width="22" height="134" rx="11" opacity="0.72"/>
        <rect x="306" y="192" width="22" height="102" rx="11" opacity="0.48"/>
      </g>`;
  } else if (glyph === 'peaks') {
    art = `
      <path d="M0 300 L95 165 L180 250 L275 130 L400 285 L400 400 L0 400 Z" fill="rgba(0,0,0,0.34)"/>
      <path d="M0 330 L125 205 L235 280 L330 180 L400 265 L400 400 L0 400 Z" fill="rgba(0,0,0,0.52)"/>
      <circle cx="304" cy="96" r="32" fill="${c3}" opacity="0.9"/>`;
  } else {
    art = `
      <path d="M0 245 Q100 155 200 230 T400 210 L400 400 L0 400 Z" fill="rgba(255,255,255,0.16)"/>
      <path d="M0 285 Q120 205 220 270 T400 250 L400 400 L0 400 Z" fill="rgba(0,0,0,0.3)"/>
      <circle cx="122" cy="118" r="56" fill="${c3}" opacity="0.58"/>`;
  }

  const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 14);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#bg)"/>
    ${art}
    ${safeLabel ? `<text x="26" y="370" font-family="system-ui,sans-serif" font-size="22" font-weight="800" fill="rgba(255,255,255,0.88)" letter-spacing="1.5">${safeLabel}</text>` : ''}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Helper: MIDI note to frequency
export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export const SYNTH_TRACKS = [
  {
    id: 'synth-midnight-rain',
    source: 'synth',
    title: 'Midnight Rain',
    artist: 'Velvet Tape',
    album: 'Late Night Sessions',
    genre: 'Lo-Fi',
    mood: 'Chill',
    bpm: 76,
    key: 'F Major',
    duration: 152,
    description: 'Warm Rhodes maj7 chords, dusty vinyl hiss, soft swung drums, and gentle bell motifs built for rainy late-night focus.',
    cover: makeCoverSvg({ c1: '#1e1b4b', c2: '#312e81', c3: '#c4b5fd', glyph: 'vinyl', label: 'LO-FI' }),
    palette: ['#1e1b4b', '#818cf8'],
    synth: {
      voice: 'rhodes',
      padVoice: 'warmPad',
      leadVoice: 'bell',
      crackle: 0.025,
      swing: 0.14,
      filterCutoff: 1950,
      reverbMix: 0.34,
      drumStyle: 'lofi',
      chords: [
        [53, 57, 60, 64, 67], // Fmaj9
        [50, 53, 57, 60, 64], // Dm9
        [55, 58, 62, 65, 69], // Gm9
        [48, 52, 55, 58, 62], // C9
      ],
      bass: [41, 38, 43, 36],
      melody: [72, null, 76, 74, null, 72, 69, null, 67, null, 69, 72, null, 74, 72, null],
    },
  },
  {
    id: 'synth-neon-overdrive',
    source: 'synth',
    title: 'Neon Overdrive',
    artist: 'Kuroshio',
    album: 'Pacific Highway 84',
    genre: 'Synthwave',
    mood: 'Energy',
    bpm: 108,
    key: 'A Minor',
    duration: 160,
    description: 'Retro analog saw pads, driving eighth-note bassline, shimmering arpeggios, and nostalgic dusk-highway energy.',
    cover: makeCoverSvg({ c1: '#4c1d95', c2: '#be185d', c3: '#fbbf24', glyph: 'sun', label: 'SYNTHWAVE' }),
    palette: ['#be185d', '#f59e0b'],
    synth: {
      voice: 'synthBrass',
      padVoice: 'analogPad',
      leadVoice: 'sawLead',
      crackle: 0,
      swing: 0,
      filterCutoff: 2800,
      reverbMix: 0.3,
      drumStyle: 'synthwave',
      chords: [
        [45, 52, 57, 60, 64], // Am
        [41, 48, 53, 57, 60], // F
        [48, 55, 60, 64, 67], // C
        [43, 50, 55, 59, 62], // G
      ],
      bass: [33, 29, 36, 31],
      melody: [69, 72, 76, 72, 74, 72, 69, 67, 64, 67, 72, 74, 76, null, 74, 72],
    },
  },
  {
    id: 'synth-cloud-cathedral',
    source: 'synth',
    title: 'Cloud Cathedral',
    artist: 'Solstice',
    album: 'Open Sky',
    genre: 'Ambient',
    mood: 'Relax',
    bpm: 60,
    key: 'D Major',
    duration: 184,
    description: 'Lush drifting pads, slow harmonic swells, and crystalline chimes designed for calm reading, meditation, or deep rest.',
    cover: makeCoverSvg({ c1: '#0f172a', c2: '#0e7490', c3: '#67e8f9', glyph: 'rings', label: 'AMBIENT' }),
    palette: ['#0e7490', '#67e8f9'],
    synth: {
      voice: 'glass',
      padVoice: 'choirPad',
      leadVoice: 'chime',
      crackle: 0,
      swing: 0,
      filterCutoff: 1650,
      reverbMix: 0.55,
      drumStyle: 'none',
      chords: [
        [50, 57, 61, 66, 69], // Dmaj9
        [47, 54, 59, 62, 66], // Bm7
        [43, 50, 54, 59, 62], // Gmaj7
        [45, 52, 57, 61, 64], // Aadd9
      ],
      bass: [38, 35, 31, 33],
      melody: [78, null, null, 74, null, null, 76, null, 73, null, null, 69, null, null, 71, null],
    },
  },
  {
    id: 'synth-kyoto-espresso',
    source: 'synth',
    title: 'Kyoto Espresso',
    artist: 'Sora Quartet',
    album: 'Morning Drip',
    genre: 'Jazz Hop',
    mood: 'Focus',
    bpm: 84,
    key: 'Bb Major',
    duration: 144,
    description: 'Silky electric piano voicings over a swung jazz-hop groove and delicate vibraphone notes.',
    cover: makeCoverSvg({ c1: '#14532d', c2: '#065f46', c3: '#fde68a', glyph: 'vinyl', label: 'JAZZ HOP' }),
    palette: ['#065f46', '#1db954'],
    synth: {
      voice: 'rhodes',
      padVoice: 'warmPad',
      leadVoice: 'vibe',
      crackle: 0.015,
      swing: 0.2,
      filterCutoff: 2200,
      reverbMix: 0.28,
      drumStyle: 'jazz',
      chords: [
        [46, 53, 57, 60, 62], // Bbmaj9
        [43, 50, 53, 57, 58], // Gm9
        [48, 55, 58, 62, 63], // Cm9
        [41, 48, 51, 55, 57], // F9
      ],
      bass: [34, 31, 36, 29],
      melody: [70, null, 74, 72, 69, null, 70, 67, 65, null, 69, 72, 74, null, 70, null],
    },
  },
  {
    id: 'synth-solar-drift',
    source: 'synth',
    title: 'Solar Drift',
    artist: 'Helios',
    album: 'Deep Work Vol. 2',
    genre: 'Focus',
    mood: 'Focus',
    bpm: 94,
    key: 'C Major',
    duration: 168,
    description: 'Hypnotic marimba plucks and airy evolving chords tuned to keep you locked into flow state without distraction.',
    cover: makeCoverSvg({ c1: '#78350f', c2: '#b45309', c3: '#fef08a', glyph: 'bars', label: 'FOCUS' }),
    palette: ['#b45309', '#f59e0b'],
    synth: {
      voice: 'pluck',
      padVoice: 'warmPad',
      leadVoice: 'marimba',
      crackle: 0,
      swing: 0.04,
      filterCutoff: 2400,
      reverbMix: 0.32,
      drumStyle: 'soft',
      chords: [
        [48, 55, 59, 64, 67], // Cmaj7
        [45, 52, 55, 60, 64], // Am7
        [41, 48, 52, 57, 60], // Fmaj7
        [43, 50, 55, 59, 62], // G
      ],
      bass: [36, 33, 29, 31],
      melody: [72, 76, 79, 76, 74, 71, 76, 72, 69, 72, 76, 72, 71, 74, 79, 74],
    },
  },
  {
    id: 'synth-velvet-horizon',
    source: 'synth',
    title: 'Velvet Horizon',
    artist: 'Mirage',
    album: 'Golden Hour',
    genre: 'Chillout',
    mood: 'Chill',
    bpm: 88,
    key: 'G Minor',
    duration: 156,
    description: 'Dreamy sunset chords, warm sub bass, and echoing top-line sparkles that glide between lo-fi and downtempo.',
    cover: makeCoverSvg({ c1: '#831843', c2: '#4c1d95', c3: '#fbcfe8', glyph: 'wave', label: 'CHILLOUT' }),
    palette: ['#9d174d', '#ec4899'],
    synth: {
      voice: 'rhodes',
      padVoice: 'analogPad',
      leadVoice: 'bell',
      crackle: 0.008,
      swing: 0.08,
      filterCutoff: 2100,
      reverbMix: 0.4,
      drumStyle: 'lofi',
      chords: [
        [43, 50, 53, 58, 62], // Gm9
        [51, 55, 58, 62, 65], // Ebmaj9
        [48, 55, 58, 63, 67], // Cm7
        [50, 54, 57, 60, 64], // D9
      ],
      bass: [31, 39, 36, 38],
      melody: [74, null, 70, 67, null, 70, 74, 77, null, 75, 74, 70, null, 69, 67, null],
    },
  },
  {
    id: 'synth-pinecrest-morning',
    source: 'synth',
    title: 'Pinecrest Morning',
    artist: 'Cedar & Ash',
    album: 'Trailheads',
    genre: 'Acoustic',
    mood: 'Relax',
    bpm: 98,
    key: 'E Minor',
    duration: 138,
    description: 'Gentle plucked arpeggios layered with warm strings-like pads evoking crisp mountain air at sunrise.',
    cover: makeCoverSvg({ c1: '#064e3b', c2: '#134e4a', c3: '#a7f3d0', glyph: 'peaks', label: 'ACOUSTIC' }),
    palette: ['#047857', '#34d399'],
    synth: {
      voice: 'pluck',
      padVoice: 'choirPad',
      leadVoice: 'chime',
      crackle: 0,
      swing: 0.05,
      filterCutoff: 2600,
      reverbMix: 0.36,
      drumStyle: 'soft',
      chords: [
        [52, 55, 59, 64, 67], // Em
        [48, 52, 55, 60, 64], // C
        [43, 47, 50, 55, 59], // G
        [50, 54, 57, 62, 66], // D
      ],
      bass: [40, 36, 31, 38],
      melody: [71, 74, 76, 71, 72, 76, 79, 76, 74, 71, 67, 71, 69, 74, 78, 74],
    },
  },
  {
    id: 'synth-starlight-transit',
    source: 'synth',
    title: 'Starlight Transit',
    artist: 'Astraea',
    album: 'Night Line',
    genre: 'Electronic',
    mood: 'Energy',
    bpm: 120,
    key: 'F# Minor',
    duration: 148,
    description: 'Punchy four-on-the-floor pulse, glossy offbeat chords, and bright nocturnal synth arpeggios.',
    cover: makeCoverSvg({ c1: '#172554', c2: '#3b0764', c3: '#38bdf8', glyph: 'bars', label: 'ELECTRONIC' }),
    palette: ['#2563eb', '#38bdf8'],
    synth: {
      voice: 'synthBrass',
      padVoice: 'analogPad',
      leadVoice: 'sawLead',
      crackle: 0,
      swing: 0,
      filterCutoff: 3200,
      reverbMix: 0.28,
      drumStyle: 'house',
      chords: [
        [42, 49, 54, 57, 61], // F#m
        [50, 57, 61, 66, 69], // D
        [45, 52, 57, 61, 64], // A
        [52, 56, 59, 64, 68], // E
      ],
      bass: [30, 38, 33, 40],
      melody: [73, 76, 78, 76, 73, 71, 69, 73, 76, 80, 78, 76, 73, null, 71, 69],
    },
  },
];

export const CURATED_RADIO_PRESETS = [
  {
    id: 'radio-somafm-groovesalad',
    source: 'radio',
    title: 'Groove Salad',
    artist: 'SomaFM · Ambient / Downtempo',
    album: 'Live Radio',
    genre: 'Ambient',
    mood: 'Chill',
    duration: 0,
    isLive: true,
    streamUrl: 'https://ice2.somafm.com/groovesalad-128-mp3',
    description: 'A nicely chilled plate of ambient/downtempo beats and grooves.',
    cover: makeCoverSvg({ c1: '#052e16', c2: '#15803d', c3: '#86efac', glyph: 'rings', label: 'LIVE RADIO' }),
  },
  {
    id: 'radio-somafm-lush',
    source: 'radio',
    title: 'Lush',
    artist: 'SomaFM · Electronic Chill',
    album: 'Live Radio',
    genre: 'Chillout',
    mood: 'Relax',
    duration: 0,
    isLive: true,
    streamUrl: 'https://ice2.somafm.com/lush-128-mp3',
    description: 'Sensuous and mellow female vocals with an electronic influence.',
    cover: makeCoverSvg({ c1: '#581c87', c2: '#9d174d', c3: '#f9a8d4', glyph: 'wave', label: 'LIVE RADIO' }),
  },
  {
    id: 'radio-somafm-dronezone',
    source: 'radio',
    title: 'Drone Zone',
    artist: 'SomaFM · Space Ambient',
    album: 'Live Radio',
    genre: 'Ambient',
    mood: 'Focus',
    duration: 0,
    isLive: true,
    streamUrl: 'https://ice2.somafm.com/dronezone-128-mp3',
    description: 'Served best chilled, safe with most medications. Atmospheric textures.',
    cover: makeCoverSvg({ c1: '#0c4a6e', c2: '#1e1b4b', c3: '#7dd3fc', glyph: 'peaks', label: 'LIVE RADIO' }),
  },
  {
    id: 'radio-somafm-defcon',
    source: 'radio',
    title: 'DEF CON Radio',
    artist: 'SomaFM · Electronic / Coding',
    album: 'Live Radio',
    genre: 'Electronic',
    mood: 'Focus',
    duration: 0,
    isLive: true,
    streamUrl: 'https://ice2.somafm.com/defcon-128-mp3',
    description: 'Music for hacking, deep coding sessions, and midnight builds.',
    cover: makeCoverSvg({ c1: '#18181b', c2: '#0f766e', c3: '#2dd4bf', glyph: 'bars', label: 'LIVE RADIO' }),
  },
];
