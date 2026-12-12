import { TestBed } from '@angular/core/testing';
import { AiService } from '@core/ai/ai.service';
import { vi } from 'vitest';
import { RentalAiService } from './rental-ai.service';

describe('Rental availability recommendations', () => {
  const json = vi.fn();
  const sofaAvailability = {
    requestedQuantity: 101,
    splitQuantity: 101,
    reducedQuantity: 100,
    nextPeriod: null,
  };
  let service: RentalAiService;

  beforeEach(() => {
    json.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: AiService, useValue: { json } }] });
    service = TestBed.inject(RentalAiService);
  });

  it('recommends the full company split without rendering prose from the model', async () => {
    json.mockResolvedValue({ data: { option: 'split', answer: 'Two fabric chairs' } });

    await expect(service.answerAvailability(sofaAvailability)).resolves.toBe('split');
    expect(JSON.parse(json.mock.calls[0][1])).toEqual({ ...sofaAvailability, options: ['split'] });
  });

  it('falls back to a verified option if the model invents a recommendation', async () => {
    json.mockResolvedValue({ data: { option: 'dates' } });

    await expect(service.answerAvailability(sofaAvailability)).resolves.toBe('split');
  });

  it('lets the model choose a verified alternate date when two options cover the full quantity', async () => {
    json.mockResolvedValue({ data: { option: 'dates' } });

    await expect(service.answerAvailability({
      ...sofaAvailability,
      nextPeriod: { startDate: '2026-12-28', endDate: '2027-01-01' },
    })).resolves.toBe('dates');
  });

  it('uses the reduced quantity when there is no matching company or alternative date', async () => {
    json.mockResolvedValue({ data: { option: 'quantity' } });

    await expect(service.answerAvailability({ ...sofaAvailability, splitQuantity: null })).resolves.toBe('quantity');
  });
});
