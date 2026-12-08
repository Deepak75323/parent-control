export type DeviceCommandSnapshot = {
  id: string;
  status: string;
  errorMessage?: string | null;
};

type Getter = (commandId: string) => Promise<DeviceCommandSnapshot>;

const TERMINAL = new Set(['COMPLETED', 'FAILED']);

/**
 * Poll until the child acks the command or the timeout elapses.
 */
export async function waitForDeviceCommand(
  getCommand: Getter,
  commandId: string,
  options?: {timeoutMs?: number; intervalMs?: number},
): Promise<DeviceCommandSnapshot> {
  const timeoutMs = options?.timeoutMs ?? 25_000;
  const intervalMs = options?.intervalMs ?? 1_000;
  const deadline = Date.now() + timeoutMs;
  let last: DeviceCommandSnapshot | null = null;

  while (Date.now() < deadline) {
    last = await getCommand(commandId);
    const status = (last.status ?? '').toUpperCase();
    if (TERMINAL.has(status)) {
      return last;
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }

  return (
    last ?? {
      id: commandId,
      status: 'PENDING',
      errorMessage: 'Timed out waiting for the child device to respond.',
    }
  );
}

export function showTimeCommandUserMessage(cmd: DeviceCommandSnapshot): string {
  const status = (cmd.status ?? '').toUpperCase();
  if (status === 'COMPLETED') {
    return 'Time notification shown on the child phone.';
  }
  if (status === 'FAILED') {
    return (
      cmd.errorMessage?.trim() ||
      'Notification permission is not given on the child device.'
    );
  }
  return (
    cmd.errorMessage?.trim() ||
    'Sent, but the child has not confirmed yet. Keep the child app online and try again.'
  );
}

/** Matches child [DeviceRingPolicy.DURATION_MS]. */
export const DEVICE_RING_DURATION_MS = 30_000;

export function ringCommandUserMessage(
  cmd: DeviceCommandSnapshot,
  action: 'RING' | 'STOP_RING',
): string {
  const status = (cmd.status ?? '').toUpperCase();
  if (status === 'COMPLETED') {
    // Success copy is intentionally empty — parent UI uses a progress bar instead.
    return '';
  }
  if (status === 'FAILED') {
    return (
      cmd.errorMessage?.trim() ||
      (action === 'STOP_RING'
        ? 'Could not stop the ring on the child device.'
        : 'Could not ring the child device.')
    );
  }
  return (
    cmd.errorMessage?.trim() ||
    'Sent, but the child has not confirmed yet. Keep the child app online and try again.'
  );
}
