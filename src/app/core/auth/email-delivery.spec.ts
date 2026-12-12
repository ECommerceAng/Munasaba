import { EmailOtpService } from './email-otp.service';
import { environment } from '../../../environments/environment';
import { environment as development } from '../../../environments/environment.development';

describe('EmailJS customer email request', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps customer email settings identical in development and production', () => {
    for (const config of [environment.emailjs, development.emailjs]) {
      expect(config.accountServiceId).toBe('service_tcm82hw');
      expect(config.accountTemplateId).toBe('template_dhi1oq2');
      expect(config.accountPublicKey).toBe('SeoeZW8ELn8RaNe74');
      for (const value of [config.accountServiceId, config.accountTemplateId, config.accountPublicKey])
        expect(value).toBe(value.trim());
    }
  });

  it('blocks sending if any account email setting is missing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const key of ['accountServiceId', 'accountTemplateId', 'accountPublicKey'] as const) {
      const previous = environment.emailjs[key];
      try {
        environment.emailjs[key] = '';
        await expect(new EmailOtpService().sendCustomerPassword('customer@example.test', 'Customer', 'test-password'))
          .rejects.toThrow('Configure the EmailJS');
      } finally {
        environment.emailjs[key] = previous;
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the customer service, template and dedicated public key through the actual SDK', async () => {
    const fetchMock = vi.fn(async () => new Response('OK', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await new EmailOtpService().sendCustomerPassword('customer@example.test', 'Customer', 'test-password');
    const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.emailjs.com/api/v1.0/email/send');
    expect(JSON.parse(options.body as string)).toMatchObject({
      service_id: 'service_tcm82hw', template_id: 'template_dhi1oq2', user_id: 'SeoeZW8ELn8RaNe74',
      template_params: {
        to_email: 'customer@example.test', to_name: 'Customer', password: 'test-password',
        login_url: new URL('/account/login', location.origin).href,
      },
    });
    expect(environment.emailjs.publicKey).not.toBe(environment.emailjs.accountPublicKey);
  });

  it('preserves the server status and text for diagnostics', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('The service ID is invalid', { status: 400 })));
    await expect(new EmailOtpService().sendCustomerPassword('customer@example.test', 'Customer', 'test-password'))
      .rejects.toMatchObject({ status: 400, text: 'The service ID is invalid' });
  });
});
