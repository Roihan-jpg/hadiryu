import { FaceCapabilitiesSchema } from '@absensi/contracts';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { injectQuery } from '@tanstack/angular-query-experimental';
import { firstValueFrom } from 'rxjs';
import { queryKeys } from './query/query-keys';

@Injectable({ providedIn: 'root' })
export class FaceCapabilitiesService {
  private readonly http = inject(HttpClient);
  private readonly capabilities = injectQuery(() => ({
    queryKey: queryKeys.faceCapabilities,
    queryFn: async () => FaceCapabilitiesSchema.parse(
      await firstValueFrom(this.http.get<unknown>('/api/face/capabilities')),
    ),
  }));

  readonly enrollmentEnabled = computed(() => this.capabilities.data()?.enrollmentEnabled === true);
}
