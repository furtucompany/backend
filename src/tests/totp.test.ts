import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, codeAt, hashRecoveryCode, newRecoveryCodes, newSecret, otpauthUri, stepAt, verifyCode } from '../lib/totp';

// RFC 6238 appendix B: the SHA-1 secret is the ASCII string "12345678901234567890"
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('base32', () => {
  it('matches the RFC 4648 example and round-trips', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW 6YTB OI').toString()).toBe('foobar');
    const bytes = Buffer.from(Array.from({ length: 20 }, (_, i) => i * 13));
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
  });
  it('rejects characters outside the alphabet', () => {
    expect(() => base32Decode('ABC1')).toThrow();
  });
});

describe('TOTP codes', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('at %i seconds gives %s (RFC 6238 vectors, last 6 digits)', (t, code) => {
    expect(codeAt(RFC_SECRET, stepAt(t * 1000))).toBe(code);
  });

  it('accepts the current code and one step either side, nothing further', () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    expect(verifyCode(RFC_SECRET, codeAt(RFC_SECRET, step), 0, now)).toBe(step);
    expect(verifyCode(RFC_SECRET, codeAt(RFC_SECRET, step - 1), 0, now)).toBe(step - 1);
    expect(verifyCode(RFC_SECRET, codeAt(RFC_SECRET, step + 1), 0, now)).toBe(step + 1);
    expect(verifyCode(RFC_SECRET, codeAt(RFC_SECRET, step - 2), 0, now)).toBeNull();
  });

  it('refuses a code that was already used (replay)', () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    expect(verifyCode(RFC_SECRET, codeAt(RFC_SECRET, step), step, now)).toBeNull();
  });

  it('ignores spaces and refuses malformed input', () => {
    const now = 1_700_000_000_000;
    const c = codeAt(RFC_SECRET, stepAt(now));
    expect(verifyCode(RFC_SECRET, `${c.slice(0, 3)} ${c.slice(3)}`, 0, now)).not.toBeNull();
    expect(verifyCode(RFC_SECRET, '12345', 0, now)).toBeNull();
    expect(verifyCode(RFC_SECRET, 'abcdef', 0, now)).toBeNull();
    // an undecryptable (empty) secret never accepts a code, even the one an empty key would give
    expect(verifyCode('', codeAt('', stepAt(now)), 0, now)).toBeNull();
  });

  it('makes 160-bit secrets and a valid otpauth link', () => {
    const s = newSecret();
    expect(base32Decode(s)).toHaveLength(20);
    expect(otpauthUri(s, 'a@b.co', 'Furtu admin')).toMatch(/^otpauth:\/\/totp\/Furtu%20admin%3Aa%40b\.co\?secret=[A-Z2-7]+&issuer=Furtu%20admin/);
  });
});

describe('recovery codes', () => {
  it('are unique, readable and hashed case-insensitively', () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect(hashRecoveryCode(` ${codes[0].toUpperCase()} `)).toBe(hashRecoveryCode(codes[0]));
  });
});
