import { createReportPdf, downloadReportPdf } from './admin-report-pdf';

describe('Direct PDF download', () => {
  let written: string[];
  let parts: ArrayBuffer[];
  let anchor: HTMLAnchorElement;
  beforeEach(() => {
    written = []; parts = [];
    const canvas = { width: 0, height: 0, getContext: () => ({ fillRect: vi.fn(), fillText: (value: string) => written.push(value), measureText: (value: string) => ({ width: value.length * 12 }) }), toDataURL: () => 'data:image/jpeg;base64,/9j/2Q==' };
    anchor = { click: vi.fn(), remove: vi.fn() } as unknown as HTMLAnchorElement;
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => (tag === 'canvas' ? canvas : anchor) as HTMLElement);
    vi.spyOn(document.body, 'appendChild').mockImplementation(node => node);
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } });
    vi.stubGlobal('Blob', class { type = 'application/pdf'; constructor(input: ArrayBuffer[]) { parts = input; } });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:report'), revokeObjectURL: vi.fn() });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const sections = [{ title: 'Rental returned', description: 'Full report', columns: ['Details'], rows: Array.from({ length: 100 }, (_, i) => [`العميل / Record ${i}`]), notes: ['Actual platform data'] }];
  it('paginates all rows and creates a PDF with valid cross-reference offsets', async () => {
    await createReportPdf(sections, 'Finalized record', 'Today');
    const bytes = parts.map(part => new Uint8Array(part)); const all = new Uint8Array(bytes.reduce((sum, part) => sum + part.length, 0));
    let position = 0; for (const part of bytes) { all.set(part, position); position += part.length; }
    const pdf = new TextDecoder().decode(all);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true); expect(Number(pdf.match(/\/Count (\d+)/)![1])).toBeGreaterThan(1);
    expect(written.join(' ')).toContain('Record 99'); expect(written.join(' ')).toContain('العميل');
    const xref = Number(pdf.match(/startxref\n(\d+)/)![1]); expect(pdf.slice(xref, xref + 4)).toBe('xref');
  });
  it('downloads a .pdf using a local blob link without opening a window', async () => {
    const open = vi.spyOn(window, 'open'); const print = vi.spyOn(window, 'print');
    await downloadReportPdf(sections, 'Finalized record', 'Today');
    expect(anchor.click).toHaveBeenCalledOnce(); expect(anchor.download).toMatch(/\.pdf$/);
    expect(anchor.href).toBe('blob:report'); expect(open).not.toHaveBeenCalled(); expect(print).not.toHaveBeenCalled();
  });
});
