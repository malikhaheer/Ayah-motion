import { SceneBeat, SpeechReadScope } from '../types/reflection';

export interface AvailableVoices {
  arabic: SpeechSynthesisVoice[];
  english: SpeechSynthesisVoice[];
  all: SpeechSynthesisVoice[];
}

export function getCategorizedVoices(): AvailableVoices {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { arabic: [], english: [], all: [] };
  }
  const all = window.speechSynthesis.getVoices();
  const arabic = all.filter((v) => v.lang.toLowerCase().startsWith('ar'));
  const english = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  return { arabic, english, all };
}

export function cancelSyntheticSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakSceneContent(opts: {
  scene: SceneBeat;
  scope: SpeechReadScope;
  rate: number;
  arabicVoiceURI: string;
  englishVoiceURI: string;
}): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  const { scene, scope, rate, arabicVoiceURI, englishVoiceURI } = opts;
  const synth = window.speechSynthesis;
  const { arabic, english } = getCategorizedVoices();

  const pickArabicVoice = (): SpeechSynthesisVoice | undefined =>
    arabic.find((v) => v.voiceURI === arabicVoiceURI) ?? arabic[0];

  const pickEnglishVoice = (): SpeechSynthesisVoice | undefined =>
    english.find((v) => v.voiceURI === englishVoiceURI) ?? english[0];

  cancelSyntheticSpeech();

  const safeRate = Math.max(0.65, Math.min(1.3, rate));

  if (scene.kind === 'prologue') {
    if (scope === 'ayah-only') return;
    const text = scene.subtext ? `${scene.subtext}. ${scene.text}` : scene.text;
    const utt = new SpeechSynthesisUtterance(text);
    const enVoice = pickEnglishVoice();
    if (enVoice) utt.voice = enVoice;
    utt.rate = safeRate;
    utt.pitch = 0.96;
    synth.speak(utt);
    return;
  }

  if (scene.kind === 'ayah') {
    const arVoice = pickArabicVoice();
    if (scene.arabic && arVoice) {
      const arUtt = new SpeechSynthesisUtterance(scene.arabic);
      arUtt.voice = arVoice;
      arUtt.lang = arVoice.lang;
      arUtt.rate = Math.max(0.65, safeRate * 0.88);
      arUtt.pitch = 0.95;
      synth.speak(arUtt);
    }

    if (scene.text && scope !== 'reflection-only') {
      const enUtt = new SpeechSynthesisUtterance(scene.text);
      const enVoice = pickEnglishVoice();
      if (enVoice) enUtt.voice = enVoice;
      enUtt.rate = safeRate;
      enUtt.pitch = 0.98;
      synth.speak(enUtt);
    }
    return;
  }

  if (scene.kind === 'reflection') {
    if (scope === 'ayah-only') return;
    const utt = new SpeechSynthesisUtterance(scene.text);
    const enVoice = pickEnglishVoice();
    if (enVoice) utt.voice = enVoice;
    utt.rate = safeRate;
    utt.pitch = 0.98;
    synth.speak(utt);
    return;
  }

  if (scene.kind === 'epilogue') {
    if (scope === 'ayah-only') return;
    const utt = new SpeechSynthesisUtterance(scene.text);
    const enVoice = pickEnglishVoice();
    if (enVoice) utt.voice = enVoice;
    utt.rate = safeRate * 0.95;
    utt.pitch = 0.95;
    synth.speak(utt);
  }
}
