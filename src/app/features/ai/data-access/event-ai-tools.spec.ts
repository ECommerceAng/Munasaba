import {
  LayoutInput,
  ScheduleInput,
  parseFeasibility,
  parseLayout,
  buildLayout,
  parseRisks,
  parseSchedule,
  parseSustainability,
  scheduleProblem,
  usedPercent,
  overlaps,
} from './event-ai-tools';

describe('parseSchedule', () => {
  const input: ScheduleInput = {
    startTime: '09:00',
    endTime: '13:00',
    sessions: 2,
    speakers: 'Dr Lina, Omar',
    breaks: 1,
    notes: '',
  };

  it('fills the day exactly with the requested sessions and breaks, and only known speakers', () => {
    const r = parseSchedule(
      {
        opening: 'Welcome',
        sessions: [
          { title: 'Talk 1', speaker: 'Hacker' },
          { title: 'Talk 2', speaker: 'Omar' },
          { title: 'Extra', speaker: '' },
        ],
        breaks: ['Coffee'],
        closing: 'Thanks',
      },
      input,
    );
    expect(r.slots.map((s) => `${s.startTime}-${s.endTime} ${s.title}`)).toEqual([
      '09:00-09:15 Welcome',
      '09:15-10:50 Talk 1',
      '10:50-11:05 Coffee',
      '11:05-12:45 Talk 2',
      '12:45-13:00 Thanks',
    ]);
    expect(r.slots[1].speaker).toBe('');
    expect(r.slots[3].speaker).toBe('Omar');
  });

  it('fills missing titles, uses a 30-minute middle break on long days, and ends on time', () => {
    const day = { ...input, startTime: '09:00', endTime: '17:00', sessions: 4, breaks: 3 };
    const r = parseSchedule({}, day);
    expect(r.slots.filter((s) => s.type === 'session').length).toBe(4);
    expect(r.slots.filter((s) => s.type === 'break').length).toBe(3);
    expect(r.slots[0].startTime).toBe('09:00');
    expect(r.slots[r.slots.length - 1].endTime).toBe('17:00');
    const breaks = r.slots.filter((s) => s.type === 'break');
    expect(breaks[1].endTime > breaks[1].startTime).toBe(true);
    for (let n = 1; n < r.slots.length; n++)
      expect(r.slots[n].startTime).toBe(r.slots[n - 1].endTime);
  });

  it('rejects too many sessions for the time and reports bad edited rows', () => {
    expect(() => parseSchedule({}, { ...input, endTime: '09:40', sessions: 3 })).toThrow();
    expect(
      scheduleProblem([
        { title: 'A', startTime: '10:00', endTime: '09:00', type: 'session', speaker: '' },
      ]),
    ).toContain('Row 1');
  });
});

describe('parseLayout', () => {
  const room: LayoutInput = {
    lengthM: 20,
    widthM: 10,
    guests: 100,
    seating: 'theater',
    needs: [],
    accessible: true,
  };

  it('builds a plan inside the room with no overlapping furniture, for every need', () => {
    for (const [L, W] of [
      [24, 16],
      [16, 14],
      [40, 25],
    ]) {
      const i = {
        ...room,
        lengthM: L,
        widthM: W,
        needs: ['stage', 'screen', 'buffet', 'dance floor', 'reception', 'photo corner'],
      };
      const r = parseLayout({ summary: 'ok', tips: ['Use LED'] }, i);
      expect(r.overlaps).toEqual([]);
      for (const p of r.items) {
        expect(p.x >= 0 && p.y >= 0).toBe(true);
        expect(p.x + p.w).toBeLessThanOrEqual(L + 0.05);
        expect(p.y + p.h).toBeLessThanOrEqual(W + 0.05);
      }
      expect(r.items.some((p) => p.kind === 'stage')).toBe(true);
      expect(r.summary).toBe('ok');
    }
  });

  it('seats fewer guests when the room is small and rejects a room too small for its zones', () => {
    expect(buildLayout({ ...room, guests: 1000 }).seatsPlaced).toBeLessThan(1000);
    expect(buildLayout(room).seatsPlaced).toBe(100);
    expect(() =>
      buildLayout({ ...room, lengthM: 6, widthM: 5, needs: ['stage', 'dance floor'] }),
    ).toThrow();
    expect(usedPercent([], 0)).toBe(0);
  });
});

describe('parseRisks, parseFeasibility, parseSustainability', () => {
  it('sorts risks by likelihood x impact and normalises unknown levels', () => {
    const r = parseRisks({
      risks: [
        { title: 'Rain', category: 'weather', likelihood: 'low', impact: 'low' },
        { title: 'Late chairs', category: 'delivery', likelihood: 'high', impact: 'high' },
        { title: 'Odd', category: 'alien', likelihood: 'extreme' },
      ],
    });
    expect(r.risks.map((x) => x.title)).toEqual(['Late chairs', 'Odd', 'Rain']);
    expect(r.risks[1]).toMatchObject({ category: 'other', likelihood: 'medium' });
  });

  it('bounds the feasibility score and requires one', () => {
    expect(parseFeasibility({ score: 140, verdict: 'great' })).toMatchObject({
      score: 100,
      verdict: 'risky',
    });
    expect(() => parseFeasibility({ score: 'n/a' })).toThrow();
  });

  it('keeps only actions with text', () => {
    const r = parseSustainability({
      actions: [{ area: 'energy', action: 'LED lights', cost: 'saves' }, { action: '' }],
    });
    expect(r.actions).toEqual([
      { area: 'energy', action: 'LED lights', impact: 'medium', cost: 'saves' },
    ]);
    expect(() => parseSustainability({ actions: [] })).toThrow();
  });
});

describe('layout overlaps', () => {
  it('counts overlapping floor once and names the overlapping zones', () => {
    const items = [
      { kind: 'seating' as const, label: 'Seats', x: 0, y: 0, w: 10, h: 10 },
      { kind: 'dance' as const, label: 'Dance', x: 5, y: 5, w: 10, h: 5 },
      { kind: 'decor' as const, label: 'Flowers', x: 0, y: 0, w: 2, h: 2 },
    ];
    expect(usedPercent(items, 200)).toBe(Math.round(((100 + 25) / 200) * 100));
    expect(overlaps(items)).toEqual(['Seats / Dance']);
  });
});
