import { ReportSection } from './admin-reports.service';

/** Raster pages retain Unicode text using browser fonts; PDF is downloaded locally. */
export async function createReportPdf(sections: ReportSection[], period: string, generatedAt: string): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas'); canvas.width = 1240; canvas.height = 1754;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('PDF renderer unavailable');
  const pages: Uint8Array[] = []; let y = 0;
  const text = (value: string, top: number, size = 22, color = '#2e1a22') => { ctx.font = `${size}px Arial, sans-serif`; ctx.fillStyle = color; ctx.fillText(value, 70, top); };
  const start = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1240, 1754); text('MUNASABA / REPORT', 70, 28, '#6d1f3b'); text(`Scope: ${period}`, 112, 19); text(`Generated: ${generatedAt}`, 144, 19); y = 205; };
  const finish = () => { text(`Munasaba administration | Page ${pages.length + 1}`, 1700, 18, '#79646d'); pages.push(Uint8Array.from(atob(canvas.toDataURL('image/jpeg', .94).split(',')[1]), char => char.charCodeAt(0))); };
  const line = (value: string, size = 22, color = '#2e1a22') => {
    ctx.font = `${size}px Arial, sans-serif`;
    for (const paragraph of value.split(/\r?\n/)) {
      let current = '';
      const draw = () => { if (y > 1620) { finish(); start(); } text(current, y, size, color); y += size + 12; };
      for (const word of paragraph.match(/\S+|\s+/g) ?? []) {
        if (!current && !word.trim()) continue;
        if (ctx.measureText(current + word).width > 1080 && current) { draw(); current = ''; }
        if (ctx.measureText(word).width > 1080) {
          for (const char of word) { if (ctx.measureText(current + char).width > 1080) { draw(); current = ''; } current += char; }
        } else if (current || word.trim()) current += word;
      }
      draw();
    }
  };
  start();
  for (let index = 0; index < sections.length; index++) {
    if (index) { finish(); start(); }
    const section = sections[index]; line(section.title, 32, '#6d1f3b'); line(section.description, 20);
    for (const note of section.notes) line(note, 18, '#79646d'); y += 20;
    if (!section.rows.length) line('No records available.');
    for (const row of section.rows) { row.forEach((cell, column) => line(`${section.columns[column]}: ${cell}`)); y += 18; }
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  finish();
  const encoder = new TextEncoder(); const chunks: Uint8Array[] = []; const offsets = [0]; let length = 0;
  const append = (value: string | Uint8Array) => { const bytes = typeof value === 'string' ? encoder.encode(value) : value; chunks.push(bytes); length += bytes.length; };
  const object = (id: number, body: string) => { offsets[id] = length; append(`${id} 0 obj\n${body}\nendobj\n`); };
  append('%PDF-1.4\n'); object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach((jpeg, index) => {
    const id = 3 + index * 3;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Image ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    offsets[id + 1] = length;
    append(`${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); append(jpeg); append('\nendstream\nendobj\n');
    const stream = 'q\n595 0 0 842 0 0 cm\n/Image Do\nQ\n'; object(id + 2, `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}endstream`);
  });
  const xref = length; append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  offsets.slice(1).forEach(offset => append(`${String(offset).padStart(10, '0')} 00000 n \n`));
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks.map(chunk => new Uint8Array(chunk).buffer), { type: 'application/pdf' });
}
export async function downloadReportPdf(sections: ReportSection[], period: string, generatedAt: string): Promise<void> {
  const blob = await createReportPdf(sections, period, generatedAt);
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url;
  const title = sections[0]?.title ?? 'Report'; link.download = `Munasaba-${title.replace(/[^\p{L}\p{N}-]+/gu, '-').slice(0, 100)}-${Date.now()}.pdf`;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
