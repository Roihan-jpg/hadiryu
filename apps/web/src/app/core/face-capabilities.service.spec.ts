import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideAngularQuery, QueryClient } from '@tanstack/angular-query-experimental';
import { vi } from 'vitest';
import { FaceCapabilitiesService } from './face-capabilities.service';

describe('FaceCapabilitiesService', () => {
  let http: HttpTestingController;
  let service: FaceCapabilitiesService;
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(), provideAngularQuery(queryClient),
    ] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(FaceCapabilitiesService);
    TestBed.tick();
  });
  afterEach(() => { http.verify(); queryClient.clear(); });

  it('enables enrollment only after a valid backend response', async () => {
    expect(service.enrollmentEnabled()).toBe(false);
    http.expectOne('/api/face/capabilities').flush({ enrollmentEnabled: true });
    await vi.waitFor(() => { TestBed.tick(); expect(service.enrollmentEnabled()).toBe(true); });
    expect(TestBed.inject(FaceCapabilitiesService)).toBe(service);
    http.expectNone('/api/face/capabilities');
  });

  for (const body of [{ enrollmentEnabled: false }, { enrollmentEnabled: 'true' }, { enrollmentEnabled: true, secret: 'invalid-extra-field' }]) {
    it(`does not enable enrollment for ${JSON.stringify(body)}`, async () => {
      http.expectOne('/api/face/capabilities').flush(body);
      await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
      TestBed.tick(); expect(service.enrollmentEnabled()).toBe(false);
    });
  }

  it('keeps enrollment disabled on a failed capability request', async () => {
    http.expectOne('/api/face/capabilities').flush({}, { status: 503, statusText: 'Unavailable' });
    await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
    TestBed.tick(); expect(service.enrollmentEnabled()).toBe(false);
  });
});
