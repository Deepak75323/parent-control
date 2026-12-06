import {describe, expect, it, vi} from 'vitest';
import {showTimeCommandUserMessage, waitForDeviceCommand} from './waitForDeviceCommand';

describe('waitForDeviceCommand', () => {
  it('returns when command reaches FAILED', async () => {
    const getCommand = vi
      .fn()
      .mockResolvedValueOnce({id: 'c1', status: 'PENDING'})
      .mockResolvedValueOnce({
        id: 'c1',
        status: 'FAILED',
        errorMessage: 'Notification permission is not given on the child device.',
      });

    const result = await waitForDeviceCommand(getCommand, 'c1', {
      timeoutMs: 5_000,
      intervalMs: 1,
    });

    expect(result.status).toBe('FAILED');
    expect(result.errorMessage).toContain('Notification permission');
    expect(getCommand).toHaveBeenCalledTimes(2);
  });
});

describe('showTimeCommandUserMessage', () => {
  it('maps completed and failed statuses', () => {
    expect(showTimeCommandUserMessage({id: '1', status: 'COMPLETED'})).toContain('shown');
    expect(
      showTimeCommandUserMessage({
        id: '1',
        status: 'FAILED',
        errorMessage: 'Notification permission is not given on the child device.',
      }),
    ).toContain('permission');
  });
});
