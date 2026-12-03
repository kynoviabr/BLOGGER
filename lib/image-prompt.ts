// Monta o prompt da imagem de destaque. Cópia idêntica em supabase/functions/_shared/image-prompt.ts
// (o worker roda em Deno e não enxerga lib/); altere as duas juntas.

export interface ImagePromptInput {
  title: string;
  excerpt?: string | null;
  focusKeyword?: string | null;
  /** Cena escrita pela pessoa ao gerar a imagem; substitui a cena sugerida pelo sistema. */
  scene?: string | null;
}

// Só estilos fotográficos: as imagens de destaque devem parecer fotos reais, não desenhos.
const MEDIUMS = [
  "documentary photograph, natural candid moment, 35mm film look",
  "editorial magazine photograph with a clean, uncluttered composition",
  "street photography, real place, real people going about their day",
  "warm lifestyle photograph, authentic and unposed",
  "professional photograph of a real person in a real everyday setting",
  "candid photojournalism photograph with natural expressions",
  "cinematic photograph shot on a full-frame camera with a 50mm lens",
  "macro photograph of a meaningful everyday object",
];

const FRAMINGS = [
  "wide establishing shot",
  "close-up on a telling detail",
  "over-the-shoulder point of view",
  "top-down flat lay",
  "low angle looking up",
  "symmetrical centered composition",
  "rule-of-thirds with generous negative space",
  "shallow depth of field with a soft background",
  "split composition contrasting two situations",
];

const LIGHTS = [
  "golden hour sunlight",
  "soft overcast daylight",
  "blue hour city lights",
  "bright high-key studio light",
  "moody low-key light with deep shadows",
  "warm indoor lamp light",
  "crisp morning light",
];

const PALETTES = [
  "warm earthy tones",
  "fresh greens and blues",
  "natural true-to-life colors",
  "muted pastel palette",
  "high-contrast black and white with one accent color",
  "teal and orange",
  "deep jewel tones",
  "sunny yellows and corals",
];

const MOODS = ["optimistic", "calm and reassuring", "energetic", "curious", "aspirational", "thoughtful", "confident"];

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function clean(text: string | null | undefined, max: number): string {
  return String(text ?? "").replace(/<[^>]+>/g, " ").replace(/[#*_`>\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildFeaturedImagePrompt(input: ImagePromptInput): string {
  const title = clean(input.title, 160);
  const excerpt = clean(input.excerpt, 280);
  const keyword = clean(input.focusKeyword, 80);
  const scene = clean(input.scene, 400);
  const subject = scene
    ? `Featured image for a blog article titled "${title}". Show exactly this scene, as the editor described it: ${scene}.`
    : [
        `Featured image for a blog article titled "${title}".`,
        excerpt ? `The article is about: ${excerpt}.` : "",
        keyword ? `Main topic: ${keyword}.` : "",
        "Show a concrete, specific scene that someone would instantly connect to this topic (real places, objects, people or situations from the subject), not a generic abstract metaphor.",
      ].filter(Boolean).join(" ");
  return [
    subject,
    `Style: ${pick(MEDIUMS)}.`,
    `Composition: ${pick(FRAMINGS)}.`,
    `Lighting: ${pick(LIGHTS)}. Colors: ${pick(PALETTES)}. Mood: ${pick(MOODS)}.`,
    "Photorealistic: it must look like a real photograph taken with a camera, with natural skin texture, real materials and realistic proportions.",
    "Not an illustration, drawing, cartoon, vector art, 3D render, painting or poster.",
    "Landscape format. Avoid written words, captions or watermarks in the image.",
  ].join(" ");
}
