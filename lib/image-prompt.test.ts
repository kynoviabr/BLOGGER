import { describe, expect, it } from 'vitest';
import { buildFeaturedImagePrompt } from './image-prompt';

const DRAWN_STYLES = /illustration,|watercolor|collage|risograph|clay render|isometric|oil painting|poster art|graphic poster/i;

describe('buildFeaturedImagePrompt', () => {
  it('always asks for a realistic photograph, never a drawn style', () => {
    for (let i = 0; i < 200; i++) {
      const prompt = buildFeaturedImagePrompt({ title: 'Consórcio de imóvel: como funciona a contemplação' });
      expect(prompt).toMatch(/photograph/i);
      expect(prompt).toContain('Photorealistic');
      expect(prompt).toContain('Not an illustration');
      const style = prompt.match(/Style: ([^.]*)\./)?.[1] ?? '';
      expect(style).toMatch(/photograph/i);
      expect(style).not.toMatch(DRAWN_STYLES);
    }
  });

  it('keeps the scene written by the editor', () => {
    const prompt = buildFeaturedImagePrompt({ title: 'Seguro auto', scene: 'motorista conferindo a apólice no carro' });
    expect(prompt).toContain('motorista conferindo a apólice no carro');
  });
});
