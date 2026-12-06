import { describe, expect, it } from 'vitest';
import { fillPaymentLink } from '../payments';
import { safeUrl } from '../utils';
import { passwordProblems } from '../../pages/Auth';

describe('links typed by users or team members cannot run code', () => {
  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(document.cookie)',
    'java\tscript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    'data:image/svg+xml,<svg onload=alert(1)>',
    '//evil.example/x',
    'file:///etc/passwd',
  ])('blocks %s', (u) => {
    expect(safeUrl(u)).toBeUndefined();
  });
  it.each(['https://paypal.me/me/10', 'http://example.com', 'mailto:a@b.co', 'tel:+15551234', 'data:image/png;base64,AAAA', 'data:application/pdf;base64,AAAA'])('allows %s', (u) => {
    expect(safeUrl(u)).toBeTruthy();
  });
  it('payment links must be web links', () => {
    expect(fillPaymentLink('javascript:alert(1)//{amount}', 10)).toBeUndefined();
    expect(fillPaymentLink('https://pay.example/{amount}?ref={invoice}', 12.5, 'INV 1&x')).toBe('https://pay.example/12.50?ref=INV%201%26x');
  });
});

describe('password rules', () => {
  it('match the server rules', () => {
    expect(passwordProblems('short')).not.toEqual([]);
    expect(passwordProblems('alllowercase123')).toContain('an upper-case letter');
    expect(passwordProblems('NoDigitsHereAtAll')).toContain('a number');
    expect(passwordProblems('Pilot2026Books')).toEqual([]);
  });
});
