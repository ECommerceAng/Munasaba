import { Offering } from './offering.model';

const photo = (id: string, width = 1100) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=82`;

export const MEMBER_FIVE_SEED: Offering[] = [
  {
    id: 'venue-citrus-garden', kind: 'venue', title: 'Citrus Garden Venue', subtitle: 'An open-air setting for memorable evenings',
    description: 'A private garden venue for weddings and family celebrations. The booking includes an initial planning session, a welcome area, and guest parking. Final setup details are confirmed with the provider before the request is accepted.',
    category: 'Gardens & outdoor spaces', companyId: 'company-citrus', companyName: 'Citrus Events', city: 'Amman', area: 'Airport Road',
    priceFrom: 950, priceUnit: 'event', rating: 4.9, reviewCount: 84, capacity: 350, duration: 'Up to 8 hours',
    amenities: ['Outdoor garden', 'Guest parking', 'Preparation room', 'Indoor space option', 'Styling available'],
    images: [photo('photo-1519167758481-83f550bb49b3'), photo('photo-1464366400600-7168b8af9bc3', 900)],
    packages: [{ id: 'garden-evening', name: 'Evening Garden', description: 'Venue booking with an initial planning session', price: 950, priceUnit: 'event', includes: ['Venue for up to 8 hours', 'Preparation room', 'Guest parking'] }], featured: true, active: true,
  },
  {
    id: 'venue-atelier', kind: 'venue', title: 'Atelier Conference Hall', subtitle: 'A bright, modern space for meetings and conferences',
    description: 'A flexible indoor hall with natural light and essential meeting equipment. Pricing is an estimate and depends on booking duration and any added setup requirements.',
    category: 'Conference spaces', companyId: 'company-atelier', companyName: 'Atelier Events', city: 'Amman', area: 'Abdali',
    priceFrom: 480, priceUnit: 'event', rating: 4.7, reviewCount: 52, capacity: 180, duration: 'Half day or full day',
    amenities: ['Presentation screen', 'Wi-Fi', 'Climate control', 'Flexible seating', 'Optional refreshments'],
    images: [photo('photo-1497366754035-f200968a6e72'), photo('photo-1497366216548-37526070297c', 900)],
    packages: [{ id: 'atelier-half-day', name: 'Half-day Meeting', description: 'Hall with essential presentation setup', price: 480, priceUnit: 'event', includes: ['4 hours', 'Presentation screen', 'Water for guests'] }], featured: true, active: true,
  },
  {
    id: 'service-wedding-planning', kind: 'service', title: 'Full Event Planning', subtitle: 'One team to coordinate the details from start to finish',
    description: 'Plan the event schedule, coordinate suppliers, and manage the event day. Final scope and additional hours are confirmed in a quote after your request is reviewed.',
    category: 'Planning & coordination', companyId: 'company-citrus', companyName: 'Citrus Events', city: 'Amman', area: 'Greater Amman',
    priceFrom: 650, priceUnit: 'event', rating: 4.8, reviewCount: 61, duration: 'Event day plus preparation',
    amenities: ['On-site coordinator', 'Event timeline', 'Supplier coordination', 'Pre-event check-ins'],
    images: [photo('photo-1497366754035-f200968a6e72'), photo('photo-1464366400600-7168b8af9bc3', 900)],
    packages: [
      { id: 'planning-essential', name: 'Essential Coordination', description: 'Event schedule and supplier follow-up', price: 650, priceUnit: 'event', includes: ['Planning call', 'Event timeline', 'Event-day coordinator'] },
      { id: 'planning-full', name: 'Full Coordination', description: 'Extended planning support before and during the event', price: 1100, priceUnit: 'event', includes: ['Everything in Essential', 'Two venue visits', 'On-site team'] },
    ], featured: true, active: true,
  },
  {
    id: 'service-photo-story', kind: 'service', title: 'Event Photography', subtitle: 'Natural photography and video coverage',
    description: 'Photography coverage for events, with album and video options. Crew size and coverage hours are confirmed in the selected package.',
    category: 'Photography & media', companyId: 'company-frame', companyName: 'Frame Studio', city: 'Amman', area: 'Amman & Zarqa',
    priceFrom: 390, priceUnit: 'event', rating: 4.9, reviewCount: 103, duration: '4 to 10 hours',
    amenities: ['Online preview gallery', 'Private download link', 'Video options', 'Professional equipment'],
    images: [photo('photo-1497366754035-f200968a6e72'), photo('photo-1497366754035-f200968a6e72', 900)],
    packages: [{ id: 'photo-four-hours', name: 'Essential Coverage', description: 'One photographer with edited highlights', price: 390, priceUnit: 'event', includes: ['4 hours of coverage', 'Edited photos', 'Private download link'] }], featured: false, active: true,
  },
  {
    id: 'catering-zaatar', kind: 'catering', title: 'Zaatar & Zayt Hospitality', subtitle: 'A welcoming local menu, thoughtfully presented',
    description: 'Hospitality menus and buffet options for celebrations and meetings. Price is per guest and varies by menu and staffing. Minimum order: 40 guests.',
    category: 'Buffet & hospitality', companyId: 'company-zaatar', companyName: 'Zaatar & Zayt Hospitality', city: 'Amman', area: 'Greater Amman',
    priceFrom: 14, priceUnit: 'person', rating: 4.8, reviewCount: 76, minimumGuests: 40, duration: 'Service up to 4 hours',
    amenities: ['Vegetarian menu option', 'Children’s menu option', 'Table setup', 'Optional serving staff'],
    images: [photo('photo-1555244162-803834f70033'), photo('photo-1555939594-58d7cb561ad1', 900)],
    packages: [
      { id: 'zaatar-coffee', name: 'Coffee & Welcome', description: 'Hot drinks and light bites', price: 14, priceUnit: 'person', minimumGuests: 40, includes: ['Coffee and tea', 'Water', 'Light bites'] },
      { id: 'zaatar-buffet', name: 'Seasonal Buffet', description: 'A balanced menu for event guests', price: 24, priceUnit: 'person', minimumGuests: 40, includes: ['Starters', 'Main course', 'Seasonal dessert'] },
    ], featured: true, active: true,
  },
  {
    id: 'catering-saffron', kind: 'catering', title: 'Saffron Kitchen', subtitle: 'Modern buffet and meeting menus',
    description: 'Individual meals and buffet service for conferences and events. Allergy information and delivery time are confirmed after the request is reviewed.',
    category: 'Meals & conferences', companyId: 'company-saffron', companyName: 'Saffron Kitchen', city: 'Amman', area: 'Tlaa Al-Ali',
    priceFrom: 9, priceUnit: 'person', rating: 4.6, reviewCount: 43, minimumGuests: 25, duration: 'Based on event duration',
    amenities: ['Individual meals', 'Vegetarian options', 'Ingredient labels', 'Delivery to venue'],
    images: [photo('photo-1547592180-85f173990554'), photo('photo-1543353071-873f17a7a088', 900)],
    packages: [{ id: 'saffron-meeting', name: 'Meeting Lunch', description: 'Individual meal with a drink', price: 9, priceUnit: 'person', minimumGuests: 25, includes: ['Main course', 'Salad', 'Water'] }], featured: false, active: true,
  },
  {
    id: 'catering-citrus', kind: 'catering', title: 'Citrus Table', subtitle: 'A complete menu that complements your event',
    description: 'Hospitality service coordinated with your event plan, with customizable menus and vegetarian options. Final menu and guest count are confirmed after the request is reviewed.',
    category: 'Event catering', companyId: 'company-citrus', companyName: 'Citrus Events', city: 'Amman', area: 'Airport Road',
    priceFrom: 18, priceUnit: 'person', rating: 4.7, reviewCount: 28, minimumGuests: 35, duration: 'Based on event duration',
    amenities: ['Customizable menus', 'Vegetarian options', 'Table setup', 'Serving staff'],
    images: [photo('photo-1555244162-803834f70033'), photo('photo-1547592180-85f173990554', 900)],
    packages: [{ id: 'citrus-dinner', name: 'Evening Table', description: 'Welcome menu and dinner service', price: 18, priceUnit: 'person', minimumGuests: 35, includes: ['Starters', 'Main course', 'Drinks'] }], featured: false, active: true,
  },
];
