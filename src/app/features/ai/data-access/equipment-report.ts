import { recordName } from '@core/models/display-name';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { Rental } from '../../rentals/data-access/rental-api.models';
import { inventoryCounts } from '../../seller/data-access/inventory.models';
import { publicSpecifications } from '../../marketplace/data-access/marketplace.models';
import { trackingFor } from './equipment-ai.models';

export interface EquipmentReportSection {
  title: string;
  rows: [string, string][];
}
export function equipmentReportSections(
  product: Product,
  rentals: readonly Rental[],
  t: (text: string) => string,
): EquipmentReportSection[] {
  const counts = inventoryCounts(product),
    tracking = trackingFor(product);
  const sections: EquipmentReportSection[] = [
    {
      title: t('Equipment details'),
      rows: [
        [t('Product name'), product.name],
        [t('Company'), product.company],
        [t('Category'), product.category],
        [t('Offer type'), t(product.offerType === 'rent' ? 'For rent' : 'For sale')],
        [t('Listing condition'), t(product.condition)],
        [t('Recorded location'), tracking.location || t('Not recorded')],
        [t('Description'), product.description],
        [
          t(product.offerType === 'rent' ? 'Daily rental price (JOD)' : 'Sale price (JOD)'),
          String(product.offerType === 'rent' ? product.dailyRentalPrice : product.salePrice),
        ],
        ...(product.offerType === 'rent'
          ? [
              [t('Weekly rental price (JOD)'), String(product.weeklyRentalPrice || 0)] as [
                string,
                string,
              ],
            ]
          : []),
      ],
    },
    {
      title: t('Stock snapshot'),
      rows: [
        [t('Total units'), String(counts.total)],
        [t('Available stock'), String(counts.available)],
        [t('Currently rented'), String(counts.rented)],
        [t('Committed sales'), String(counts.reserved)],
        [t('Sold'), String(counts.sold)],
        ...(product.offerType === 'rent' ? [[t('Available from'), product.availabilityStart || '-'],
          [t('Available until'), product.availabilityEnd || '-']] as [string,string][] : []),
      ],
    },
  ];
  const specs = publicSpecifications(product.specifications);
  if (specs && Object.keys(specs).length)
    sections.push({
      title: t('Specifications'),
      rows:
        typeof specs === 'string'
          ? [['', specs]]
          : Object.entries(specs).map(([key, value]) => [
              key,
              typeof value === 'string' ? value : JSON.stringify(value),
            ]),
    });
  // No customer names, addresses, signatures or payment details are copied to a shareable PDF.
  sections.push({
    title: t('Rental status for this equipment'),
    rows: rentals
      .filter(
        (r) => r.companyId === product.companyId && r.items.some((i) => i.productId === product.id),
      )
      .map((r) => [
        recordName(r, t('Rental request')),
        `${r.startDate} / ${r.endDate} | ${t(r.rentalStatus)} | ${t('Quantity')}: ${r.items.filter((i) => i.productId === product.id).reduce((sum, i) => sum + i.quantity, 0)}`,
      ]),
  });
  sections.push({
    title: t('Inspection history'),
    rows: tracking.inspections.map((entry) => [
      new Date(entry.at).toLocaleString('en-GB', {timeZone:'Asia/Amman'}),
      `${entry.location} | ${t(entry.condition)} | ${t('Quantity')}: ${entry.quantity}${entry.note ? ' | ' + entry.note : ''}`,
    ]),
  });
  return sections;
}

export async function createEquipmentPdf(
  product: Product,
  rentals: readonly Rental[],
  options: {
    language: 'ar' | 'en';
    translate: (text: string) => string;
    font: ArrayBuffer;
    photo?: string;
  },
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ compress: true, putOnlyUsedFonts: true });
  const t = options.translate;
  let binary = '';
  for (const byte of new Uint8Array(options.font)) binary += String.fromCharCode(byte);
  pdf.addFileToVFS('Amiri-Regular.ttf', btoa(binary));
  pdf.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
  pdf.setFont('Amiri');
  pdf.setProperties({ title: `${product.name} - Equipment report`, author: 'Munasaba' });
  const rtl = options.language === 'ar',
    left = 18,
    right = 192,
    width = right - left;
  let y = 20;
  const write = (text: string, size = 11, color = '#302129', columnWidth = width, x = rtl ? right : left) => {
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    const lines: string[] = pdf.splitTextToSize(
      String(text).replace(/[\u0000-\u0008\u000b-\u001f]/g, ''),
      columnWidth,
    );
    for (const line of lines) {
      if (y > 274) {
        pdf.addPage();
        y = 20;
      }
      // jsPDF already shapes Arabic. setR2L(true) would reverse those shaped glyphs twice.
      pdf.setR2L(false);
      pdf.text(line, x, y, { align: rtl ? 'right' : 'left' });
      pdf.setR2L(false);
      y += size > 15 ? 9 : 6;
    }
  };
  write(t('Equipment PDF report'), 22, '#701c3b');
  write(product.name, 17);
  const generatedAt = new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Amman',
  });
  write(t('Generated at'), 10, '#776570');
  write(generatedAt + ' (Amman)', 10, '#776570');
  write(t('This downloaded PDF is a dated snapshot. Scan the same equipment QR again for updates.'), 10, '#776570');
  y += 4;
  if (options.photo) {
    const properties = pdf.getImageProperties(options.photo);
    const scale = Math.min(70 / properties.width, 55 / properties.height);
    const w = properties.width * scale,
      h = properties.height * scale;
    pdf.addImage(options.photo, 'PNG', rtl ? right - w : left, y, w, h, undefined, 'FAST');
    y += h + 8;
  }
  for (const section of equipmentReportSections(product, rentals, t)) {
    if (y > 250) {
      pdf.addPage();
      y = 20;
    }
    y += 4;
    pdf.setDrawColor('#ead3dc');
    pdf.line(left, y, right, y);
    y += 8;
    write(section.title, 15, '#701c3b');
    if (!section.rows.length) write(t('No records yet.'), 10, '#776570');
    for (const [label, value] of section.rows) {
      if (!label) { write(value); continue; }
      pdf.setFontSize(11);
      const height = Math.max(pdf.splitTextToSize(label,45).length,pdf.splitTextToSize(value,119).length)*6+2;
      if (y+height > 274) { pdf.addPage(); y = 20; write(section.title,15,'#701c3b'); }
      const start = y;
      write(label,11,'#701c3b',45,rtl ? right : left);
      const labelEnd = y;
      y = start;
      write(value,11,'#302129',119,rtl ? right-55 : left+55);
      y = Math.max(y,labelEnd)+2;
    }
  }
  for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
    pdf.setPage(page);
    pdf.setFontSize(9);
    pdf.setTextColor('#776570');
    pdf.text(`Munasaba | ${page} / ${pdf.getNumberOfPages()}`, 105, 287, { align: 'center' });
  }
  return pdf.output('datauristring');
}
