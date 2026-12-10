import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { UsersApiService } from '@core/api/users-api.service';
import { AppUser } from '@core/models/user.model';
import { AdminUsersApiService } from './admin-accounts.service';
import { AdminCustomerRegistrationService, CUSTOMER_WELCOME_TEMPLATE_ID, customerEmailError, generateCustomerPassword } from './admin-customer-registration.service';
import { FirebaseApp, deleteApp, initializeApp } from 'firebase/app';
import { Auth, User, UserCredential, createUserWithEmailAndPassword, deleteUser, initializeAuth, inMemoryPersistence, signOut } from 'firebase/auth';
import emailjs from '@emailjs/browser';
import { of, throwError } from 'rxjs';

vi.mock('firebase/app', () => ({ initializeApp: vi.fn(), deleteApp: vi.fn() }));
vi.mock('firebase/auth', () => ({ initializeAuth: vi.fn(), createUserWithEmailAndPassword: vi.fn(), deleteUser: vi.fn(), signOut: vi.fn(), inMemoryPersistence: {} }));
vi.mock('@emailjs/browser', () => ({ default: { send: vi.fn() } }));

describe('AdminCustomerRegistrationService', () => {
  const app = { name: 'secondary-customer' } as FirebaseApp;
  const secondary = { app } as Auth;
  const customer = { uid: 'generated-uid' } as User;
  const profile = { id: '7', firebaseUid: 'generated-uid', email: 'new@gmail.com', fullName: 'New Customer' } as AppUser;
  const input = { fullName: 'New Customer', email: 'new@gmail.com', phone: '' };
  let users: { create: ReturnType<typeof vi.fn>; getByFirebaseUid: ReturnType<typeof vi.fn> };
  let accounts: { list: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    vi.clearAllMocks();
    users = { create: vi.fn(() => of(profile)), getByFirebaseUid: vi.fn(() => of(null)) };
    accounts = { list: vi.fn(() => of([])) };
    vi.mocked(initializeApp).mockReturnValue(app); vi.mocked(initializeAuth).mockReturnValue(secondary);
    vi.mocked(createUserWithEmailAndPassword).mockResolvedValue({ user: customer } as UserCredential);
    vi.mocked(deleteUser).mockResolvedValue(undefined); vi.mocked(signOut).mockResolvedValue(undefined); vi.mocked(deleteApp).mockResolvedValue(undefined);
    vi.mocked(emailjs.send).mockResolvedValue({ status: 200, text: 'OK' });
    TestBed.configureTestingModule({ providers: [
      { provide: UsersApiService, useValue: users }, { provide: AdminUsersApiService, useValue: accounts },
      { provide: AuthService, useValue: { requireAccount: vi.fn(() => ({ firebaseUid: 'admin-uid' })) } },
      { provide: CUSTOMER_WELCOME_TEMPLATE_ID, useValue: 'template_customer_welcome' },
    ] });
  });

  it('generates strong passwords using browser cryptographic randomness', () => {
    const password = generateCustomerPassword();
    expect(password.length).toBe(20); expect(password).toMatch(/[A-Z]/); expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/); expect(password).toMatch(/[^a-zA-Z0-9]/);
  });

  it('creates an isolated account, saves only profile fields, and emails the generated credentials', async () => {
    const result = await TestBed.inject(AdminCustomerRegistrationService).create(input);
    expect(result).toEqual({ user: profile, emailSent: true });
    expect(initializeApp).toHaveBeenCalledWith(expect.any(Object), expect.stringMatching(/^admin-customer-/));
    expect(initializeAuth).toHaveBeenCalledWith(app, { persistence: inMemoryPersistence });
    const password = vi.mocked(createUserWithEmailAndPassword).mock.calls[0][2];
    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(secondary, input.email, password);
    expect(users.create).toHaveBeenCalledWith(expect.objectContaining({ firebaseUid: customer.uid, role: 'customer', emailVerified: false }));
    expect(users.create.mock.calls[0][0]).not.toHaveProperty('password');
    expect(emailjs.send).toHaveBeenCalledWith('service_tcm82hw', 'template_customer_welcome', expect.objectContaining({ password, to_email: input.email, login_url: expect.stringContaining('/account/login') }), { publicKey: 'SeoeZW8ELn8RaNe74' });
    expect(signOut).toHaveBeenCalledExactlyOnceWith(secondary); expect(deleteApp).toHaveBeenCalledWith(app);
  });

  it('does not create an account before email is configured', async () => {
    TestBed.overrideProvider(CUSTOMER_WELCOME_TEMPLATE_ID, { useValue: '' });
    await expect(TestBed.inject(AdminCustomerRegistrationService).create(input)).rejects.toThrow('Connect the customer welcome email template');
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled(); expect(emailjs.send).not.toHaveBeenCalled();
  });

  it('rejects duplicate emails using fresh account data', async () => {
    accounts.list.mockReturnValue(of([profile]));
    await expect(TestBed.inject(AdminCustomerRegistrationService).create(input)).rejects.toThrow('already registered');
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('rolls back only the newly created login if saving its profile definitively fails', async () => {
    users.create.mockReturnValue(throwError(() => new Error('offline')));
    await expect(TestBed.inject(AdminCustomerRegistrationService).create(input)).rejects.toThrow('newly created login account was removed');
    expect(deleteUser).toHaveBeenCalledExactlyOnceWith(customer); expect(emailjs.send).not.toHaveBeenCalled();
  });

  it('recovers a profile created despite a failed response instead of deleting its account', async () => {
    users.create.mockReturnValue(throwError(() => new Error('lost response')));
    users.getByFirebaseUid.mockReturnValue(of(profile));
    expect((await TestBed.inject(AdminCustomerRegistrationService).create(input)).emailSent).toBe(true);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('retries a failed email with the same password and never recreates the customer', async () => {
    vi.mocked(emailjs.send).mockRejectedValueOnce(new Error('mail unavailable'));
    const service = TestBed.inject(AdminCustomerRegistrationService);
    expect((await service.create(input)).emailSent).toBe(false);
    const password = vi.mocked(emailjs.send).mock.calls[0][2]?.['password'];
    await service.retryEmail();
    expect(vi.mocked(emailjs.send).mock.calls[1][2]?.['password']).toBe(password);
    expect(createUserWithEmailAndPassword).toHaveBeenCalledTimes(1); expect(users.create).toHaveBeenCalledTimes(1);
  });

  it('reports provider errors and redacts generated passwords from diagnostics', () => {
    const error = customerEmailError({ status: 400, text: 'Template not found; submitted generatedSecret' }, 'generatedSecret');
    expect(error).toContain('(400)'); expect(error).toContain('same EmailJS account');
    expect(error).not.toContain('generatedSecret');
  });

  it('returns the real provider failure without removing the created customer', async () => {
    vi.mocked(emailjs.send).mockRejectedValueOnce({ status: 400, text: 'The template ID not found' });
    const result = await TestBed.inject(AdminCustomerRegistrationService).create(input);
    expect(result.emailSent).toBe(false); expect(result.emailError).toContain('template ID not found');
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('never reports a successful retry when the session no longer has the generated password', async () => {
    await expect(TestBed.inject(AdminCustomerRegistrationService).retryEmail()).rejects.toThrow('Forgot password');
    expect(emailjs.send).not.toHaveBeenCalled();
  });
});
