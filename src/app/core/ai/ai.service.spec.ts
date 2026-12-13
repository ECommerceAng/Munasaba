import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { AiService, LocalAiResponseError, parseJsonObject } from './ai.service';

describe('Local equipment inference transport', () => {
  let http: HttpTestingController;
  let ai: AiService;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    ai = TestBed.inject(AiService);
  });
  afterEach(() => http.verify());
  it('requests structured text output from the configured text model', async () => {
    const result = ai.localJson('Equipment only', 'Need chairs');
    const request = http.expectOne(environment.equipmentAi.url + '/chat');
    expect(request.request.body).toMatchObject({
      model: environment.equipmentAi.model,
      format: 'json',
      stream: false,
      think: false,
    });
    expect(request.request.body.messages[1]).not.toHaveProperty('images');
    request.flush({ message: { content: '{"summary":"Chairs"}' } });
    expect((await result).data).toEqual({ summary: 'Chairs' });
  });
  it('uses the vision model and transmits only the image base64 payload', async () => {
    const result = ai.localJson('Visible equipment only', 'Notes', 'data:image/jpeg;base64,AAAA');
    const request = http.expectOne(environment.equipmentAi.url + '/chat');
    expect(request.request.body.model).toBe(environment.equipmentAi.visionModel);
    expect(request.request.body.messages[1].images).toEqual(['AAAA']);
    request.flush({ message: { content: '{"condition":"unknown"}' } });
    await result;
  });
  it('accepts a complete fenced JSON answer without repeating inference', async () => {
    const pending = ai.localJson('Explain the price', 'Reference');
    http.expectOne(environment.equipmentAi.url + '/chat').flush({
      message: { content: '```json\n{"summary":"Published prices"}\n```' },
    });
    expect((await pending).data).toEqual({ summary: 'Published prices' });
  });
  it('marks truncated output as unusable without treating it as a valid partial answer', async () => {
    const pending = ai.localJson('Explain', 'Price');
    const rejected = expect(pending).rejects.toBeInstanceOf(LocalAiResponseError);
    http.expectOne(environment.equipmentAi.url + '/chat').flush({
      done_reason: 'length', message: { content: '{"summary":"The price' },
    });
    await rejected;
  });
  it('sends the comparison JSON schema without changing other model options', async () => {
    const schema = { type: 'object', required: ['ranking'], properties: { ranking: { type: 'array' } } };
    const pending = ai.localJson('Compare', 'Selected offers', undefined, schema);
    const request = http.expectOne(environment.equipmentAi.url + '/chat');
    expect(request.request.body.format).toEqual(schema);
    expect(request.request.body.model).toBe(environment.equipmentAi.model);
    request.flush({ message: { content: '{"ranking":[]}' } });
    await pending;
  });
  it.each(['not json', '[]', 'null', '5'])(
    'rejects malformed or non-object output %s',
    async (content) => {
      const result = ai.localJson('Equipment', 'Request');
      const denied = expect(result).rejects.toThrow('invalid answer');
      http.expectOne(environment.equipmentAi.url + '/chat').flush({ message: { content } });
      await denied;
    },
  );
  it('rejects remote image links before any inference request', async () => {
    await expect(
      ai.localJson('Equipment', 'Request', 'https://example.test/photo.jpg'),
    ).rejects.toThrow('PNG');
    http.expectNone(environment.equipmentAi.url + '/chat');
  });
});

describe('Hosted AI JSON answers', () => {
  it('accepts a vision response that takes longer than the text timeout', async () => {
    vi.useFakeTimers();
    try {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      const http = TestBed.inject(HttpTestingController);
      const result = TestBed.inject(AiService).json('Inspect the room', 'Visible facts', 'data:image/jpeg;base64,AAAA');
      const request = http.expectOne(environment.ai.url + '/chat/completions');
      await vi.advanceTimersByTimeAsync(104000);
      expect(request.cancelled).toBe(false);
      request.flush({ choices: [{ message: { content: '{"summary":"Room analysis ready"}' } }] });
      expect((await result).data).toEqual({ summary: 'Room analysis ready' });
      http.verify();
    } finally { vi.useRealTimers(); }
  });

  it('keeps a bounded timeout for text requests', async () => {
    vi.useFakeTimers();
    try {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      const http = TestBed.inject(HttpTestingController);
      const result = TestBed.inject(AiService).json('Plan an event', 'A meeting');
      const rejected = expect(result).rejects.toThrow();
      const request = http.expectOne(environment.ai.url + '/chat/completions');
      await vi.advanceTimersByTimeAsync(45001);
      await rejected;
      expect(request.cancelled).toBe(true);
      http.verify();
    } finally { vi.useRealTimers(); }
  });

  it.each([
    ['{"a":1}', { a: 1 }],
    ['```json\n{"a":1}\n```', { a: 1 }],
    ['Here it is: {"a":{"b":2}} done', { a: { b: 2 } }],
    ['', undefined],
    ['[1,2]', undefined],
    ['{"a":', undefined],
  ])('reads %j', (content, expected) => {
    expect(parseJsonObject(content)).toEqual(expected);
  });

  it('retries once when the model returns an unusable answer', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const result = TestBed.inject(AiService).json('System', 'User');
    const url = environment.ai.url + '/chat/completions';
    http.expectOne(url).flush({ choices: [{ message: { content: null } }] });
    await new Promise((r) => setTimeout(r));
    http.expectOne(url).flush({ choices: [{ message: { content: '{"ok":true}' } }] });
    expect((await result).data).toEqual({ ok: true });
    http.verify();
  });
});
