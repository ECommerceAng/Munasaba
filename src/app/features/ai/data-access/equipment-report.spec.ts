import { equipmentReportSections } from './equipment-report';
import { equipmentPdfUrl } from './equipment-ai.models';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { Rental } from '../../rentals/data-access/rental-api.models';

describe('Shareable equipment PDF', () => {
  it('includes inventory and equipment history without exposing customer contact or signatures', () => {
    const product = {id:'p1',companyId:'c1',name:'Table',company:'Mine',category:'Furniture',offerType:'rent',
      quantity:6,totalQuantity:10,soldQuantity:1,rentedQuantity:2,reservedQuantity:1,condition:'good',
      location:'Warehouse',description:'Round table',dailyRentalPrice:3,weeklyRentalPrice:15,imageUrl:'',salePrice:0,rating:0,
      specifications:{material:'wood',_inventoryTracking:{location:'Warehouse B',inspections:[{at:'2026-12-11',condition:'used',quantity:2,note:'Checked'}]}}} as Product;
    const rental = {id:'r1',rentalNumber:'R-1',companyId:'c1',rentalStatus:'approved',startDate:'2026-12-11',endDate:'2026-12-13',
      items:[{productId:'p1',productName:'Table',quantity:2}],contract:{snapshot:{customer:{name:'PRIVATE CUSTOMER',phone:'PRIVATE PHONE'}}}} as Rental;
    const sections = equipmentReportSections(product,[rental,{...rental,id:'foreign',companyId:'other'}],text=>text);
    const data = JSON.stringify(sections);
    expect(data).toContain('Warehouse B'); expect(data).toContain('Table'); expect(data).not.toContain('R-1'); expect(data).toContain('Checked');
    expect(data).not.toContain('PRIVATE CUSTOMER'); expect(data).not.toContain('PRIVATE PHONE'); expect(data).not.toContain('foreign');
    expect(sections.find(section=>section.title==='Stock snapshot')?.rows).toContainEqual(['Available stock','6']);
  });
  it('accepts hosted PDF view links and blocks local or executable links', () => {
    expect(equipmentPdfUrl('https://drive.google.com/file/d/example/view')).toContain('drive.google.com');
    for (const url of ['file:///C:/report.pdf','blob:https://example.com/pdf','javascript:alert(1)','http://localhost:4200/a.pdf','https://localhost/a.pdf','https://user:secret@example.com/a.pdf'])
      expect(()=>equipmentPdfUrl(url)).toThrow();
  });
});
