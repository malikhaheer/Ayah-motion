import {
  BackdropMeta,
  QariReciter,
  ReflectionProject,
  ThemePalette,
  UnlimitedVoiceOption,
  VideoSettings,
  VoiceAgentOption,
} from '../types/reflection';

export const BACKDROPS: BackdropMeta[] = [
  {
    id: 'twilight-dunes',
    name: 'Twilight Dunes',
    subtitle: 'Midnight starlight over quiet desert horizons',
    imageUrl: '/src/assets/images/backdrop_twilight_dunes_1797218432497.jpg',
    fallbackGradient: ['#06080f', '#0d1324', '#161b2e'],
  },
  {
    id: 'golden-dawn',
    name: 'First Dawn',
    subtitle: 'Amber horizon mist over still dark waters',
    imageUrl: '/src/assets/images/backdrop_golden_dawn_1797218431850.jpg',
    fallbackGradient: ['#090b10', '#161b24', '#2d2219'],
  },
  {
    id: 'sanctuary-light',
    name: 'Sanctuary Ray',
    subtitle: 'Quiet morning sunbeams entering stone shadow',
    imageUrl: '/src/assets/images/backdrop_sanctuary_light_1797218433849.jpg',
    fallbackGradient: ['#0a0908', '#1c1712', '#2f2419'],
  },
  {
    id: 'obsidian-void',
    name: 'Obsidian Stillness',
    subtitle: 'Pure low-key cosmos with drifting starlight',
    imageUrl: null,
    fallbackGradient: ['#050507', '#0b0c12', '#12131c'],
  },
];

export const THEMES: ThemePalette[] = [
  {
    id: 'nocturne-gold',
    name: 'Nocturne Gold',
    description: 'Deep obsidian veil with muted warm gold accents',
    bgBase: '#070709',
    scrimTop: 'rgba(6, 6, 9, 0.72)',
    scrimMiddle: 'rgba(6, 6, 9, 0.54)',
    scrimBottom: 'rgba(6, 6, 9, 0.86)',
    textPrimary: '#F5F2EB',
    textSecondary: 'rgba(235, 228, 214, 0.76)',
    accent: '#D4AF37',
    accentSoft: 'rgba(212, 175, 55, 0.28)',
    particleColor: 'rgba(229, 198, 114, 0.55)',
    geometryColor: 'rgba(212, 175, 55, 0.22)',
  },
  {
    id: 'silver-mist',
    name: 'Silver Mist',
    description: 'Cool slate atmosphere with crisp alabaster ink',
    bgBase: '#080A0E',
    scrimTop: 'rgba(8, 10, 14, 0.74)',
    scrimMiddle: 'rgba(8, 10, 14, 0.52)',
    scrimBottom: 'rgba(8, 10, 14, 0.86)',
    textPrimary: '#F4F6F9',
    textSecondary: 'rgba(218, 226, 238, 0.74)',
    accent: '#B8C7DC',
    accentSoft: 'rgba(184, 199, 220, 0.26)',
    particleColor: 'rgba(210, 222, 240, 0.48)',
    geometryColor: 'rgba(184, 199, 220, 0.2)',
  },
  {
    id: 'warm-parchment',
    name: 'Amber Umber',
    description: 'Warm sepia shadow with antique ivory calligraphy',
    bgBase: '#0D0A07',
    scrimTop: 'rgba(14, 10, 7, 0.72)',
    scrimMiddle: 'rgba(14, 10, 7, 0.56)',
    scrimBottom: 'rgba(14, 10, 7, 0.88)',
    textPrimary: '#FAF4E8',
    textSecondary: 'rgba(235, 219, 196, 0.78)',
    accent: '#DF9F56',
    accentSoft: 'rgba(223, 159, 86, 0.28)',
    particleColor: 'rgba(236, 185, 118, 0.5)',
    geometryColor: 'rgba(223, 159, 86, 0.22)',
  },
];

export const QARI_RECITERS: QariReciter[] = [
  { id: 'ar.alafasy', name: 'Mishary Rashid Alafasy', style: 'Warm & Melodic' },
  {
    id: 'ar.abdulbasitmurattal',
    name: 'Abdul Basit Abdus-Samad',
    style: 'Classic Murattal',
  },
  { id: 'ar.husary', name: 'Mahmoud Khalil Al-Husary', style: 'Measured & Clear' },
  { id: 'ar.minshawi', name: 'Muhammad Siddiq Al-Minshawi', style: 'Deep & Emotional' },
  { id: 'ar.abdurrahmaansudais', name: 'Abdurrahman As-Sudais', style: 'Haramain Style' },
  { id: 'ar.mahermuaiqly', name: 'Maher Al-Muaiqly', style: 'Serene & Flowing' },
  { id: 'ar.shaatree', name: 'Abu Bakr Ash-Shatri', style: 'Gentle & Contemplative' },
];

export const VOICE_AGENTS: VoiceAgentOption[] = [
  { id: 'Charon', name: 'Charon (Male)', tone: 'Deep, calm, reflective narrator' },
  { id: 'Kore', name: 'Kore (Female)', tone: 'Warm, poised, gentle clarity' },
  { id: 'Zephyr', name: 'Zephyr (Female)', tone: 'Soft, serene, meditative breath' },
  { id: 'Fenrir', name: 'Fenrir (Male)', tone: 'Rich, resonant documentary voice' },
  { id: 'Puck', name: 'Puck (Male)', tone: 'Clear, expressive storyteller' },
];

export const UNLIMITED_ENGLISH_VOICES: UnlimitedVoiceOption[] = [
  { id: 'en-US-AndrewNeural', name: 'Andrew (Male · US)', tone: 'Warm, expressive storyteller' },
  { id: 'en-US-ChristopherNeural', name: 'Christopher (Male · US)', tone: 'Deep, steady documentary narrator' },
  { id: 'en-GB-RyanNeural', name: 'Ryan (Male · UK)', tone: 'Calm, poised British voice' },
  { id: 'en-AU-WilliamMultilingualNeural', name: 'William (Male · AU)', tone: 'Gentle, grounded tone' },
  { id: 'en-US-AvaNeural', name: 'Ava (Female · US)', tone: 'Warm, clear reflective narrator' },
  { id: 'en-US-JennyNeural', name: 'Jenny (Female · US)', tone: 'Gentle, natural storytelling' },
  { id: 'en-GB-SoniaNeural', name: 'Sonia (Female · UK)', tone: 'Soft, serene British clarity' },
];

export const UNLIMITED_URDU_VOICES: UnlimitedVoiceOption[] = [
  { id: 'ur-PK-AsadNeural', name: 'Asad (Male · Pakistan)', tone: 'Deep, eloquent Urdu narrator' },
  { id: 'ur-IN-SalmanNeural', name: 'Salman (Male · Clear)', tone: 'Calm, measured Urdu storyteller' },
  { id: 'ur-PK-UzmaNeural', name: 'Uzma (Female · Pakistan)', tone: 'Warm, gentle Urdu clarity' },
  { id: 'ur-IN-GulNeural', name: 'Gul (Female · Serene)', tone: 'Soft, expressive Urdu narrator' },
];

export const SAMPLE_REFLECTIONS: ReflectionProject[] = [
  {
    id: 'sample-ash-sharh',
    title: 'With Hardship Comes Ease',
    surahRef: 'Surah Ash-Sharh · 94:5–6',
    arabicText: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا',
    translation: 'So truly with hardship comes ease. Truly with hardship comes ease.',
    reflectionText: `Notice the quiet precision of the phrasing: Allah does not promise ease merely after hardship has packed its bags and left. He promises ease alongside it, woven into the very hours you feel most stretched.

In Arabic, the word for hardship appears definite—al-‘usr—naming a specific, bounded weight. Yet ease—yusran—appears indefinite, boundless, arriving in forms you did not know how to ask for.

Two doors of ease surround one single trial. Even while the storm is still speaking, relief has already been placed beside you.`,
    authorName: 'Sample Reflection',
    updatedAt: 1797210000000,
  },
  {
    id: 'sample-ad-duha',
    title: 'Your Lord Has Not Forsaken You',
    surahRef: 'Surah Ad-Duha · 93:3–4',
    arabicText: 'مَا وَدَّعَكَ رَبُّكَ وَمَا قَلَىٰ ۝ وَلَلْآخِرَةُ خَيْرٌ لَّكَ مِنَ الْأُولَىٰ',
    translation:
      'Your Lord has neither forsaken you nor detested you. And the Hereafter is surely better for you than the first.',
    reflectionText: `When revelation paused and silence felt heavy, the response did not begin with a command—it began with reassurance.

Silence from the sky was never abandonment. Just as the stillness of night prepares the earth for morning brightness, quiet seasons are often where roots deepen unseen.

What lies ahead of you is gentler, fuller, and truer than everything you thought you lost behind you.`,
    authorName: 'Sample Reflection',
    updatedAt: 1797210000001,
  },
  {
    id: 'sample-al-baqarah',
    title: 'Measured to Your Capacity',
    surahRef: 'Surah Al-Baqarah · 2:286',
    arabicText: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا',
    translation: 'Allah does not burden a soul beyond what it can bear.',
    reflectionText: `The root word wus‘ speaks of spaciousness—room enough to breathe inside the trial.

You were never meant to carry tomorrow’s weight on today’s shoulders. Every test that reaches your doorstep has already been measured against the exact strength He placed inside your heart.`,
    authorName: 'Sample Reflection',
    updatedAt: 1797210000002,
  },
];

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  aspectRatio: '16:9',
  backdrop: 'twilight-dunes',
  theme: 'nocturne-gold',
  pacing: 'contemplative',
  showGeometry: true,
  showParticles: true,
  backgroundAudioEnabled: true,
  backgroundAudioSource: 'ambient',
  ambientScale: 'warm-fifth',
  backgroundVolume: 0.35,
  readingAudioEnabled: true,
  readingVolume: 0.95,
  arabicRecitationSource: 'qari',
  selectedReciterId: 'ar.alafasy',
  narrationSource: 'ai-agent',
  narrationLanguage: 'en',
  aiVoiceEngine: 'unlimited',
  unlimitedAccent: 'en',
  unlimitedEnglishVoiceId: 'en-US-AndrewNeural',
  unlimitedUrduVoiceId: 'ur-PK-AsadNeural',
  unlimitedSpeed: 0.95,
  narrationVoiceName: 'Charon',
  narrationStyle: '',
  speechScope: 'ayah-and-reflection',
  speechRate: 0.92,
  speechArabicVoiceURI: '',
  speechEnglishVoiceURI: '',
  customBeatDurations: {},
};
