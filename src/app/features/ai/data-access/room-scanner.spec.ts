import { afterImagePrompt, parseRoomScan } from './room-scanner';

describe('parseRoomScan', () => {
  const chair = {
    area: 'chairs',
    name: 'Chair',
    quantity: '60',
    placement: 'rows',
    x: 0.5,
    y: 0.8,
    keywords: ['chair'],
  };

  it('keeps valid suggestions and keeps positions inside the photo', () => {
    const scan = parseRoomScan(
      {
        spaceType: 'Ballroom',
        estimatedAreaM2: '500',
        features: ['chandeliers'],
        suggestions: [
          chair,
          { ...chair, x: 7, y: -1 },
          { ...chair, x: 'left', y: 0.2 },
          { ...chair, area: 'weapons' },
        ],
        afterPrompt: 'ballroom with a stage',
      },
      [],
    );
    expect(scan.suggestions.length).toBe(3);
    expect(scan.suggestions[0].quantity).toBe(60);
    expect(scan.suggestions[1]).toMatchObject({ x: 0.97, y: 0.03 });
    expect(scan.suggestions[2].x).toBe(0.5);
    expect(scan.estimatedAreaM2).toBe(500);
  });

  it('moves pins that land on the same spot', () => {
    const scan = parseRoomScan({ suggestions: [chair, chair, chair] }, []);
    const xs = scan.suggestions.map((s) => s.x);
    expect(xs[0]).toBe(0.5);
    expect(xs[1]).toBeCloseTo(0.55);
    expect(xs[2]).toBeCloseTo(0.6);
  });

  it('rejects an answer without usable suggestions', () => {
    expect(() => parseRoomScan({ suggestions: [] }, [])).toThrow();
    expect(() => parseRoomScan(null, [])).toThrow();
  });

  it('builds a short after-image prompt without the word stage', () => {
    const scan = parseRoomScan(
      {
        suggestions: [{ ...chair, area: 'stage', name: 'Stage platform' }],
        afterPrompt: 'hall with a stage',
      },
      [],
    );
    const prompt = afterImagePrompt(scan, 'wedding');
    expect(prompt).not.toMatch(/\bstage\b/i);
    expect(prompt.length).toBeLessThanOrEqual(380);
  });
});
