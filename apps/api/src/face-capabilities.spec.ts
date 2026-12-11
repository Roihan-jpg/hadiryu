import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { FaceCapabilitiesSchema } from '@absensi/contracts';
import { createApp } from './app.js';
import type { SimpleFaceService } from './simple-face.js';

const unused = async () => { throw new Error('unused'); };
const simpleFaceService: SimpleFaceService = {
  status: unused, session: unused, grant: unused, issueEnrollment: unused,
  enroll: unused, issueAttendance: unused, submitAttendance: unused,
};

describe('deployment face capabilities', () => {
  it('does not advertise enrollment on deployments without a face service', async () => {
    const result = await request(createApp()).get('/api/face/capabilities');
    expect(result.status).toBe(200);
    expect(FaceCapabilitiesSchema.parse(result.body)).toEqual({ enrollmentEnabled: false });
  });

  it('advertises configured enrollment on public hosts without disclosing private configuration', async () => {
    const readiness = vi.fn(async () => { throw new Error('model temporarily unavailable'); });
    const result = await request(createApp({ simpleFaceService, readiness }))
      .get('/api/face/capabilities').set('Host', '178.83.188.117');
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ enrollmentEnabled: true });
    expect(result.headers['cache-control']).toContain('no-store');
    expect(readiness).not.toHaveBeenCalled();
  });
});
