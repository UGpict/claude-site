// ポートフォリオ（public/portfolio/）用の画像を1枚生成する。文字は入れない。
// 出力: public/portfolio/img/<name>.webp（1600×900）
// 認証は genThumbBg.mjs と同じ（Vertex AI の ADC か、GEMINI_API_KEY）。
//
// 使い方:
//   GOOGLE_GENAI_USE_VERTEXAI=true GOOGLE_CLOUD_PROJECT=ai-bridging \
//     node scripts/genPortfolioImg.mjs <name> "英語のプロンプト（何を描くか）" [--out <dir>]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT_DIR = outIdx >= 0 ? args[outIdx + 1] : join(import.meta.dirname, '..', 'public', 'portfolio', 'img');
const rest = args.filter((_, i) => outIdx < 0 || (i !== outIdx && i !== outIdx + 1));
const [name, ...words] = rest;
const subject = words.join(' ');
if (!name || !subject) {
	console.error('使い方: node scripts/genPortfolioImg.mjs <name> "<prompt>" [--out <dir>]');
	process.exit(1);
}

const MODEL = process.env.IMAGE_MODEL || 'gemini-2.5-flash-image';
const USE_VERTEX =
	/^(1|true)$/i.test(process.env.GOOGLE_GENAI_USE_VERTEXAI || '') || (!process.env.GEMINI_API_KEY && !!process.env.GOOGLE_CLOUD_PROJECT);

const prompt = [
	'A high-quality editorial photograph for a professional portfolio website.',
	`Subject: ${subject}.`,
	'Real materials, natural texture, soft warm light, shallow depth of field, calm and premium mood.',
	'Palette: neutral whites and greys with a warm orange accent.',
	'CRITICAL: absolutely NO text, letters, numbers, labels, logos, brand marks, watermarks, or screens with readable writing.',
	'Wide 16:9 composition with one clear subject.',
].join(' ');

const { GoogleGenAI } = await import('@google/genai');
const ai = USE_VERTEX
	? new GoogleGenAI({ vertexai: true, project: process.env.GOOGLE_CLOUD_PROJECT, location: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1' })
	: new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

let buf;
for (const wait of [0, 15000, 30000, 60000]) {
	if (wait) await new Promise((r) => setTimeout(r, wait));
	try {
		const resp = await ai.models.generateContent({ model: MODEL, contents: prompt });
		const part = (resp?.candidates?.[0]?.content?.parts ?? []).find((p) => p?.inlineData?.data);
		if (!part) throw new Error('画像データが返りませんでした');
		buf = Buffer.from(part.inlineData.data, 'base64');
		break;
	} catch (e) {
		if (!/429|RESOURCE_EXHAUSTED|exhausted/i.test(e.message || '') || wait === 60000) throw e;
		console.log('  レート制限。待って再試行');
	}
}

mkdirSync(OUT_DIR, { recursive: true });
const out = join(OUT_DIR, `${name}.webp`);
writeFileSync(out, await sharp(buf).resize(1600, 900, { fit: 'cover' }).webp({ quality: 80 }).toBuffer());
console.log(`生成: ${out}`);
