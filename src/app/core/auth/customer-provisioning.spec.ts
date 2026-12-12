import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { createUserWithEmailAndPassword, deleteUser, initializeAuth, inMemoryPersistence } from 'firebase/auth';
import { deleteApp, initializeApp } from 'firebase/app';

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: 'isolated' })), deleteApp: vi.fn(async () => {}),
}));
vi.mock('firebase/auth', () => ({
  inMemoryPersistence: 'memory',
  getAuth: vi.fn(), onAuthStateChanged: vi.fn(), sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(), signInWithPopup: vi.fn(), signOut: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  initializeAuth: vi.fn(() => ({ name: 'isolated-auth' })),
  createUserWithEmailAndPassword: vi.fn(), deleteUser: vi.fn(async () => {}),
}));

describe('Automatic customer identity provisioning', () => {
  const data = { fullName: 'Customer', email: 'customer@example.test', phone: '' };
  const identity = { uid: 'firebase-generated' };
  let context: any;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createUserWithEmailAndPassword).mockResolvedValue({ user: identity } as any);
    context = {
      requireAccount: vi.fn(() => ({ id: 'admin' })),
      emailOtp: { accountEmailConfigured: true, sendCustomerPassword: vi.fn(async () => {}) },
      usersApi: { create: vi.fn((body) => of({ ...body, id: 'customer-1' })) },
    };
  });
  const run = () => AuthService.prototype.createCustomer.call(context, data);

  it('uses the generated UID and emails the same password without persisting it in the profile', async () => {
    const result = await run();
    expect(result.firebaseUid).toBe(identity.uid);
    expect(initializeApp).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('customer-'));
    expect(initializeAuth).toHaveBeenCalledWith(expect.anything(), { persistence: inMemoryPersistence });
    const password = vi.mocked(createUserWithEmailAndPassword).mock.calls[0][2];
    expect(password.length).toBeGreaterThanOrEqual(20);
    expect(context.emailOtp.sendCustomerPassword).toHaveBeenCalledWith(data.email, data.fullName, password);
    expect(context.usersApi.create.mock.calls[0][0]).not.toHaveProperty('password');
    expect(result.emailVerified).toBe(false);
    expect(deleteApp).toHaveBeenCalledOnce();
  });

  it('does not create an identity without email configuration or administrator access', async () => {
    context.emailOtp.accountEmailConfigured = false;
    await expect(run()).rejects.toThrow('template');
    context.emailOtp.accountEmailConfigured = true;
    context.requireAccount.mockImplementation(() => { throw new Error('Forbidden'); });
    await expect(run()).rejects.toThrow('Forbidden');
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('undoes the identity on a definite profile rejection after email acceptance', async () => {
    context.usersApi.create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    await expect(run()).rejects.toThrow('Refresh accounts');
    expect(deleteUser).toHaveBeenCalledWith(identity);
    expect(context.emailOtp.sendCustomerPassword).toHaveBeenCalledOnce();
    expect(deleteApp).toHaveBeenCalledOnce();
  });

  it('preserves the identity on an ambiguous network failure', async () => {
    context.usersApi.create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await expect(run()).rejects.toThrow('Refresh accounts');
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('creates neither identity nor profile when email sending fails', async () => {
    context.emailOtp.sendCustomerPassword.mockRejectedValue({ status: 400, text: 'The service ID is invalid' });
    await expect(run()).rejects.toThrow('No account was created. EmailJS could not send the password (400): The service ID is invalid');
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(context.usersApi.create).not.toHaveBeenCalled();
    expect(initializeApp).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });
  it('rejects an invalid email before sending or provisioning', async () => {
    await expect(AuthService.prototype.createCustomer.call(context, { ...data, email: 'invalid-email' })).rejects.toThrow('valid customer email');
    expect(context.emailOtp.sendCustomerPassword).not.toHaveBeenCalled();
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });
  it('waits for email acceptance before provisioning Firebase', async () => {
    let accept!: () => void;
    context.emailOtp.sendCustomerPassword.mockImplementation(() => new Promise<void>(resolve => { accept = resolve; }));
    const pending = run();
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
    accept();
    await pending;
    expect(createUserWithEmailAndPassword).toHaveBeenCalledOnce();
  });
});
