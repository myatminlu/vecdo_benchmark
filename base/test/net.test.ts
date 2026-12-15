import { describe, expect, it } from 'vitest';
import { isPrivateAddress } from '../src/lib/net.ts';
import { validateWebhookUrl } from '../src/webhooks/outgoing.ts';

describe('isPrivateAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1'])('%s is private', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '172.32.0.1', '93.184.216.34', '2606:4700::1111'])('%s is public', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('validateWebhookUrl', () => {
  it('requires https and a public host', async () => {
    await expect(validateWebhookUrl('http://8.8.8.8/hook')).rejects.toThrow(/https/);
    await expect(validateWebhookUrl('https://127.0.0.1/hook')).rejects.toThrow(/non-public/);
    await expect(validateWebhookUrl('https://169.254.169.254/latest')).rejects.toThrow(/non-public/);
    await expect(validateWebhookUrl('https://8.8.8.8/hook')).resolves.toBeInstanceOf(URL);
  });
});
