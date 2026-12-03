import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => ({}) }));

const { isAllowedImageUrl } = await import('./featured-image');

describe('isAllowedImageUrl', () => {
  it('accepts Canva media and the project Storage over https', () => {
    expect(isAllowedImageUrl('https://media.canva.com/v2/image-resize/format:PNG/x.png?csig=1')).toBe(true);
    expect(isAllowedImageUrl('https://export-download.canva.com/abc/image.jpg')).toBe(true);
    expect(isAllowedImageUrl('https://pnhxvhjudtrzvwduuigj.supabase.co/storage/v1/object/public/blog-assets/a.jpg')).toBe(true);
  });

  it('rejects other hosts, plain http and look-alike domains', () => {
    expect(isAllowedImageUrl('http://media.canva.com/x.png')).toBe(false);
    expect(isAllowedImageUrl('https://example.com/x.png')).toBe(false);
    expect(isAllowedImageUrl('https://media.canva.com.evil.com/x.png')).toBe(false);
    expect(isAllowedImageUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedImageUrl('not a url')).toBe(false);
  });
});
