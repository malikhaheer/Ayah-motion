import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared Gemini client for text/translation tasks
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta Gemini client for Text-to-Speech (speechMetadata & speechConfig)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_RECITERS = new Set([
  'ar.alafasy',
  'ar.abdulbasitmurattal',
  'ar.husary',
  'ar.minshawi',
  'ar.abdurrahmaansudais',
  'ar.mahermuaiqly',
  'ar.shaatree',
]);

const ALLOWED_VOICES = new Set(['Kore', 'Charon', 'Zephyr', 'Puck', 'Fenrir']);

function isAllowedAudioHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'cdn.islamic.network' ||
      parsed.hostname === 'cdn.alquran.cloud'
    );
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  // 1. Fetch Ayah Arabic, English, Urdu & Famous Reciter MP3 URLs
  app.get('/api/quran/ayah', async (req, res) => {
    try {
      const surah = Number(req.query.surah);
      const ayahFrom = Number(req.query.ayahFrom);
      const ayahTo = Number(req.query.ayahTo ?? ayahFrom);
      const reciterRaw = String(req.query.reciter || 'ar.alafasy');
      const reciter = ALLOWED_RECITERS.has(reciterRaw)
        ? reciterRaw
        : 'ar.alafasy';

      if (
        !Number.isInteger(surah) ||
        surah < 1 ||
        surah > 114 ||
        !Number.isInteger(ayahFrom) ||
        ayahFrom < 1 ||
        !Number.isInteger(ayahTo) ||
        ayahTo < ayahFrom ||
        ayahTo - ayahFrom > 9
      ) {
        res.status(400).json({
          error:
            'Please provide a valid Surah (1–114) and up to 10 consecutive Ayahs.',
        });
        return;
      }

      const arabicParts: string[] = [];
      const englishParts: string[] = [];
      const urduParts: string[] = [];
      const audioUrls: string[] = [];
      let surahEnglishName = '';
      let surahArabicName = '';

      for (let a = ayahFrom; a <= ayahTo; a++) {
        const apiUrl = `https://api.alquran.cloud/v1/ayah/${surah}:${a}/editions/${reciter},quran-uthmani,en.sahih,ur.jalandhry`;
        const resp = await fetch(apiUrl);
        if (!resp.ok) {
          res.status(resp.status).json({
            error: `Unable to fetch Surah ${surah}:${a} from Qur'an archive.`,
          });
          return;
        }
        const json = (await resp.json()) as {
          code: number;
          data?: Array<{
            text?: string;
            audio?: string;
            audioSecondary?: string[];
            surah?: { englishName?: string; name?: string };
          }>;
        };

        const editions = json.data;
        if (!Array.isArray(editions) || editions.length < 4) {
          res.status(502).json({
            error: `Incomplete data returned for Surah ${surah}:${a}.`,
          });
          return;
        }

        const [recEd, arEd, enEd, urEd] = editions;
        if (!surahEnglishName && arEd.surah?.englishName) {
          surahEnglishName = arEd.surah.englishName;
          surahArabicName = arEd.surah.name || '';
        }

        const mp3 = recEd.audioSecondary?.[0] || recEd.audio || '';
        if (mp3) audioUrls.push(mp3);
        if (arEd.text) arabicParts.push(arEd.text.trim());
        if (enEd.text) englishParts.push(enEd.text.trim());
        if (urEd.text) urduParts.push(urEd.text.trim());
      }

      const rangeLabel =
        ayahFrom === ayahTo ? `${surah}:${ayahFrom}` : `${surah}:${ayahFrom}–${ayahTo}`;

      res.json({
        surahRef: `Surah ${surahEnglishName} · ${rangeLabel}`,
        surahEnglishName,
        surahArabicName,
        arabicText: arabicParts.join(' ۝ '),
        englishTranslation: englishParts.join(' '),
        urduTranslation: urduParts.join(' '),
        audioUrls,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to fetch Qur’an recitation.';
      res.status(500).json({ error: msg });
    }
  });

  // 2. Same-origin Audio Proxy for Islamic Network / AlQuran Cloud MP3s (enables Web Audio decode + export)
  app.get('/api/quran/proxy-audio', async (req, res) => {
    try {
      const targetUrl = String(req.query.url || '');
      if (!isAllowedAudioHost(targetUrl)) {
        res.status(400).json({ error: 'Invalid recitation audio host.' });
        return;
      }

      const upstream = await fetch(targetUrl);
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: 'Could not download recitation audio segment.',
        });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Audio proxy request failed.';
      res.status(500).json({ error: msg });
    }
  });

function formatGeminiApiError(err: unknown): {
  status: number;
  message: string;
  retryAfterSec?: number;
} {
  const raw = err instanceof Error ? err.message : String(err || '');
  const retryMatch =
    raw.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i) ||
    raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  const retryAfterSec = retryMatch ? Math.ceil(Number(retryMatch[1])) : undefined;

  if (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('quota exceeded')
  ) {
    const waitHint = retryAfterSec
      ? ` Please wait ~${retryAfterSec}s and try again`
      : ' Please wait about a minute and try again';
    return {
      status: 429,
      retryAfterSec,
      message: `Voice generation rate limit reached on the free tier.${waitHint}, or use Quick TTS / upload audio from your device.`,
    };
  }

  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key is missing or invalid. Please check Settings > Secrets.',
    };
  }

  return {
    status: 500,
    message: 'Voice generation failed. Please try again in a moment.',
  };
}

  const ALLOWED_FREE_TTS_LANGS = new Set(['en', 'en-GB', 'en-AU', 'ur', 'ar']);

  const ALLOWED_NEURAL_VOICES = new Set([
    // Urdu Neural Voices (Male & Female)
    'ur-PK-AsadNeural',
    'ur-IN-SalmanNeural',
    'ur-PK-UzmaNeural',
    'ur-IN-GulNeural',
    // English Neural Voices (Male & Female)
    'en-US-AndrewNeural',
    'en-US-ChristopherNeural',
    'en-GB-RyanNeural',
    'en-US-AvaNeural',
    'en-US-JennyNeural',
    'en-GB-SoniaNeural',
    'en-AU-WilliamMultilingualNeural',
  ]);

  function splitTextIntoTtsChunks(rawText: string, maxLen = 175): string[] {
    const normalized = rawText.replace(/\s+/g, ' ').trim();
    if (!normalized) return [];
    if (normalized.length <= maxLen) return [normalized];

    const chunks: string[] = [];
    // Split at sentence endings first (Latin, Urdu/Arabic punctuation)
    const sentences = normalized.split(/(?<=[.!?؟۔؛;])\s+/);

    let current = '';
    const pushCurrent = () => {
      const trimmed = current.trim();
      if (trimmed) chunks.push(trimmed);
      current = '';
    };

    for (const sentence of sentences) {
      if (!sentence) continue;
      if (sentence.length <= maxLen) {
        const candidate = current ? `${current} ${sentence}` : sentence;
        if (candidate.length <= maxLen) {
          current = candidate;
        } else {
          pushCurrent();
          current = sentence;
        }
        continue;
      }

      // Sentence itself exceeds maxLen: split by commas/clauses, then words
      pushCurrent();
      const clauses = sentence.split(/(?<=[,،:])\s+/);
      for (const clause of clauses) {
        if (clause.length <= maxLen) {
          const candidate = current ? `${current} ${clause}` : clause;
          if (candidate.length <= maxLen) {
            current = candidate;
          } else {
            pushCurrent();
            current = clause;
          }
        } else {
          pushCurrent();
          const words = clause.split(/\s+/);
          for (const word of words) {
            if (word.length > maxLen) {
              pushCurrent();
              for (let i = 0; i < word.length; i += maxLen) {
                chunks.push(word.slice(i, i + maxLen));
              }
            } else {
              const candidate = current ? `${current} ${word}` : word;
              if (candidate.length <= maxLen) {
                current = candidate;
              } else {
                pushCurrent();
                current = word;
              }
            }
          }
        }
      }
    }
    pushCurrent();
    return chunks;
  }

  async function synthesizeNeuralVoiceBuffer(
    text: string,
    voiceId: string,
    rate: number
  ): Promise<Buffer> {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const tts = new MsEdgeTTS();
      try {
        await tts.setMetadata(
          voiceId,
          OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
        );
        const safeSsmlText = text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const { audioStream } = tts.toStream(safeSsmlText, { rate });
        const chunks: Buffer[] = [];
        for await (const chunk of audioStream) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const combined = Buffer.concat(chunks);
        if (combined.length > 0) {
          return combined;
        }
        throw new Error('Neural voice stream returned empty audio.');
      } catch (err) {
        lastErr = err;
      } finally {
        try {
          tts.close();
        } catch {
          // ignore
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Neural TTS failed');
  }

  async function synthesizeFallbackTtsChunks(
    text: string,
    language: string,
    speed: number
  ): Promise<string[]> {
    const chunks = splitTextIntoTtsChunks(text, 175);
    const encodedChunks: string[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
        language
      )}&client=tw-ob&ttsspeed=${speed}&q=${encodeURIComponent(chunk)}`;

      const upstream = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      });

      if (!upstream.ok) {
        throw new Error(
          `Voice synthesis service returned status ${upstream.status}. Please try again.`
        );
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length === 0) {
        throw new Error('Voice synthesis returned empty audio data.');
      }
      encodedChunks.push(buf.toString('base64'));
    }
    return encodedChunks;
  }

  // 3a. Unlimited Zero-Cooldown English / Urdu / Arabic Neural Voiceover Endpoint
  app.post('/api/free-tts', async (req, res) => {
    try {
      const body = req.body as {
        items?: Array<{ id?: string; text?: string }>;
        language?: string;
        voiceId?: string;
        speed?: number;
      };

      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 200) {
        res.status(400).json({
          error: 'Please provide between 1 and 200 scene text items per request.',
        });
        return;
      }

      const language = ALLOWED_FREE_TTS_LANGS.has(String(body.language || 'en'))
        ? String(body.language)
        : 'en';
      const defaultVoice =
        language === 'ur'
          ? 'ur-PK-AsadNeural'
          : language === 'en-GB'
            ? 'en-GB-RyanNeural'
            : language === 'en-AU'
              ? 'en-AU-WilliamMultilingualNeural'
              : 'en-US-AndrewNeural';
      const voiceId = ALLOWED_NEURAL_VOICES.has(String(body.voiceId || ''))
        ? String(body.voiceId)
        : defaultVoice;

      const rawSpeed = Number(body.speed);
      const speed = Number.isFinite(rawSpeed)
        ? Math.max(0.65, Math.min(1.25, rawSpeed))
        : 0.95;

      let totalChars = 0;
      const cleanItems: Array<{ id: string; text: string }> = [];
      for (const item of rawItems) {
        const id = String(item?.id || '').trim();
        const text = String(item?.text || '').trim();
        if (!id || !text) continue;
        totalChars += text.length;
        cleanItems.push({ id, text });
      }

      if (cleanItems.length === 0 || totalChars > 50000) {
        res.status(400).json({
          error: 'Text must be non-empty and under 50,000 characters total.',
        });
        return;
      }

      const clips: Record<string, string[]> = {};

      // Process up to 4 scenes concurrently with Neural TTS + seamless fallback
      const CONCURRENCY = 4;
      for (let i = 0; i < cleanItems.length; i += CONCURRENCY) {
        const slice = cleanItems.slice(i, i + CONCURRENCY);
        const batchResults = await Promise.all(
          slice.map(async (item) => {
            try {
              // Split long single scenes at 1200 chars for fast streaming synthesis
              const neuralChunks = splitTextIntoTtsChunks(item.text, 1200);
              const encodedChunks: string[] = [];
              for (const chunk of neuralChunks) {
                const mp3Buf = await synthesizeNeuralVoiceBuffer(
                  chunk,
                  voiceId,
                  speed
                );
                encodedChunks.push(mp3Buf.toString('base64'));
              }
              return { id: item.id, encodedChunks };
            } catch {
              const fallbackChunks = await synthesizeFallbackTtsChunks(
                item.text,
                language,
                speed
              );
              return { id: item.id, encodedChunks: fallbackChunks };
            }
          })
        );

        for (const entry of batchResults) {
          clips[entry.id] = entry.encodedChunks;
        }
      }

      res.json({
        clips,
        mimeType: 'audio/mpeg',
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unlimited voice generation failed. Please try again.';
      res.status(500).json({ error: msg });
    }
  });

  const VOICE_PERSONA_ANCHORS: Record<string, { seed: number; anchor: string }> = {
    Charon: {
      seed: 104729,
      anchor:
        'Use one consistent, deep, calm, mature MALE narrator voice with steady baritone pitch throughout.',
    },
    Fenrir: {
      seed: 204733,
      anchor:
        'Use one consistent, rich, resonant MALE documentary narrator voice throughout.',
    },
    Puck: {
      seed: 304739,
      anchor:
        'Use one consistent, clear, warm MALE storyteller voice with steady mid-range pitch throughout.',
    },
    Kore: {
      seed: 404741,
      anchor:
        'Use one consistent, warm, poised, gentle FEMALE narrator voice throughout.',
    },
    Zephyr: {
      seed: 504751,
      anchor:
        'Use one consistent, soft, serene, meditative FEMALE narrator voice throughout.',
    },
  };

  // 3b. Natural English & Urdu Speaking Agent TTS via Gemini Studio Voice
  app.post('/api/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(400).json({
          error:
            'GEMINI_API_KEY is not configured. Switch to Unlimited Voice for instant voiceovers without API quotas.',
        });
        return;
      }

      const body = req.body as {
        text?: string;
        language?: 'en' | 'ur';
        voiceName?: string;
        style?: string;
      };

      const text = String(body.text || '').trim();
      if (!text || text.length > 5000) {
        res.status(400).json({
          error: 'Text must be between 1 and 5000 characters.',
        });
        return;
      }

      const language = body.language === 'ur' ? 'ur' : 'en';
      const voiceName = ALLOWED_VOICES.has(String(body.voiceName))
        ? String(body.voiceName)
        : 'Charon';
      const persona =
        VOICE_PERSONA_ANCHORS[voiceName] ?? VOICE_PERSONA_ANCHORS.Charon;

      const defaultStyle =
        language === 'ur'
          ? 'Speak in natural, eloquent, warm, contemplative Urdu with gentle reverence.'
          : 'Speak in a warm, calm, contemplative documentary narrator tone with gentle reverence.';

      const userStyleClean = String(body.style || '')
        .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
        .trim();
      const baseStyle = userStyleClean || defaultStyle;
      const style = `${persona.anchor} ${baseStyle} Never switch speaker gender or voice identity; keep pitch and timbre identical from start to finish.`;

      const invokeGeminiTts = async (model: string, withPinning: boolean) =>
        ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: {
                    style,
                  },
                },
              ],
            },
          ],
          config: {
            ...(withPinning ? { temperature: 0.1, seed: persona.seed } : {}),
            responseModalities: ['AUDIO'],
            speechConfig: {
              ...(withPinning
                ? { languageCode: language === 'ur' ? 'ur' : 'en-US' }
                : {}),
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

      const callGeminiTts = async (model: string) => {
        try {
          return await invokeGeminiTts(model, true);
        } catch (pinErr) {
          const pinMsg =
            pinErr instanceof Error ? pinErr.message : String(pinErr || '');
          if (pinMsg.includes('400') || pinMsg.includes('INVALID_ARGUMENT')) {
            return invokeGeminiTts(model, false);
          }
          throw pinErr;
        }
      };

      let response;
      try {
        response = await callGeminiTts('gemini-3.8-flash-lite-tts');
      } catch (primaryErr) {
        const rawMsg =
          primaryErr instanceof Error
            ? primaryErr.message
            : String(primaryErr || '');
        if (
          rawMsg.includes('429') ||
          rawMsg.includes('RESOURCE_EXHAUSTED') ||
          rawMsg.toLowerCase().includes('quota')
        ) {
          response = await callGeminiTts('gemini-3.8-flash-tts');
        } else {
          throw primaryErr;
        }
      }

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        res.status(502).json({
          error: 'Voice model returned no audio data. Please try again.',
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType,
      });
    } catch (err) {
      const formatted = formatGeminiApiError(err);
      res.status(formatted.status).json({
        error: formatted.message,
        retryAfterSec: formatted.retryAfterSec,
      });
    }
  });

  // 4. Optional Natural Urdu / English Translation Helper for Reflections
  app.post('/api/translate', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(400).json({
          error:
            'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to translate reflections.',
        });
        return;
      }

      const body = req.body as {
        text?: string;
        targetLanguage?: 'ur' | 'en';
      };
      const text = String(body.text || '').trim();
      const targetLanguage = body.targetLanguage === 'en' ? 'en' : 'ur';

      if (!text || text.length > 30000) {
        res.status(400).json({
          error: 'Text to translate must be between 1 and 30,000 characters.',
        });
        return;
      }

      const prompt =
        targetLanguage === 'ur'
          ? `Translate the following reflection into natural, eloquent, literary Urdu (written in Urdu script). Preserve paragraph breaks and spiritual tone. Output only the Urdu translation with no commentary.\n\n${text}`
          : `Translate the following reflection into natural, eloquent, contemplative English. Preserve paragraph breaks and spiritual tone. Output only the English translation with no commentary.\n\n${text}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        translatedText: (response.text || '').trim(),
      });
    } catch (err) {
      const formatted = formatGeminiApiError(err);
      res.status(formatted.status).json({
        error: formatted.message,
        retryAfterSec: formatted.retryAfterSec,
      });
    }
  });

  const httpServer = http.createServer(app);

  // Mount Vite dev middleware or serve static production build
  if (!IS_PROD) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');

    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript');
        res.send(`
export function createHotContext() {
  return {
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    data: {},
  };
}
export function updateStyle(id, content) {
  let el = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (!el) {
    el = document.createElement('style');
    el.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(el);
  }
  el.textContent = content;
}
export function removeStyle(id) {
  const el = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (el) el.remove();
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Ayah Motion server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
