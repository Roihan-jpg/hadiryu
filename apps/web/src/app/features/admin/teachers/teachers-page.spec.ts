import type { Teacher, TeacherListResponse } from '@absensi/contracts';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, type Observable } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { TeachersPage } from './teachers-page';
import { TeachersService } from './teachers.service';
import { FaceCapabilitiesService } from '../../../core/face-capabilities.service';

const teacher: Teacher = {
  id: 'de3eb0e2-b31e-4ec5-a932-05297d928368',
  nip: '19870001',
  fullName: 'Guru Contoh',
  whatsappNumber: null,
  isActive: true,
  mustChangePassword: false,
  temporaryPasswordExpiresAt: null,
  createdAt: '2026-08-25T01:00:00.000Z',
  updatedAt: '2026-08-25T01:00:00.000Z',
};

const response: TeacherListResponse = {
  data: [teacher],
  pagination: {
    page: 1,
    pageSize: 20,
    totalItems: 1,
    totalPages: 1,
  },
};

describe('TeachersPage', () => {
  let fixture: ComponentFixture<TeachersPage>;
  const enrollmentEnabled = signal(false);
  const list = vi.fn(async () => response);
  const create = vi.fn(async () => teacher);
  const update = vi.fn(async () => teacher);
  const setActive = vi.fn(async () => ({ ...teacher, isActive: false }));
  const resetPassword = vi.fn(async () => ({
    teacher,
    newPassword: 'Baru1234',
  }));
  const grantFaceReenrollment=vi.fn(async()=>{});
  const open = vi.fn(() => ({
    afterClosed: (): Observable<unknown> => of(undefined),
  }));

  beforeEach(async () => {
    enrollmentEnabled.set(false);
    list.mockClear();
    create.mockClear();
    update.mockClear();
    setActive.mockClear();
    resetPassword.mockClear();
    grantFaceReenrollment.mockClear();
    open.mockClear();
    await TestBed.configureTestingModule({
      imports: [TeachersPage],
      providers: [
        { provide: FaceCapabilitiesService, useValue: { enrollmentEnabled } },
        provideRouter([]),
        {
          provide: TeachersService,
          useValue: { list, create, update, setActive, resetPassword, grantFaceReenrollment },
        },
        {
          provide: AuthService,
          useValue: {
            user: signal({
              id: '6ebefbc7-8bda-4202-8d9e-95441f0acb03',
              nip: 'admin-001',
              fullName: 'Admin Sekolah',
              role: 'SUPER_ADMIN' as const,
              isActive: true,
              mustChangePassword: false,
            }).asReadonly(),
          },
        },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: { open } });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(TeachersPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('shows reenrollment actions using backend capabilities for active Guru only', async () => {
    await fixture.whenStable();
    fixture.componentInstance.teachers.set([{ ...teacher, role: 'USER' }]);
    enrollmentEnabled.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Izinkan daftar wajah ulang');
    for (const account of [{ ...teacher, role: 'SECURITY_GUARD' as const }, { ...teacher, role: 'USER' as const, isActive: false }]) {
      fixture.componentInstance.teachers.set([account]);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('Izinkan daftar wajah ulang');
    }
    enrollmentEnabled.set(false);
    fixture.componentInstance.teachers.set([{ ...teacher, role: 'USER' }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Izinkan daftar wajah ulang');
  });

  it('loads and renders the paginated teacher table', () => {
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
    expect(fixture.nativeElement.textContent).toContain('Guru Contoh');
    expect(fixture.nativeElement.textContent).toContain('19870001');
    expect(fixture.nativeElement.querySelector('mat-paginator')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.table-frame')?.tabIndex).toBe(0);
  });
  it('requires identity review before granting Guru recovery and excludes Satpam',async()=>{
    const guru={...teacher,role:'USER' as const};
    fixture.componentInstance.confirmFaceReenrollment(guru);
    expect(grantFaceReenrollment).not.toHaveBeenCalled();
    open.mockReturnValueOnce({afterClosed:()=>of(true)});
    fixture.componentInstance.confirmFaceReenrollment(guru);
    await Promise.resolve();
    expect(grantFaceReenrollment).toHaveBeenCalledOnce();
    fixture.componentInstance.confirmFaceReenrollment({...guru,role:'SECURITY_GUARD'});
    expect(grantFaceReenrollment).toHaveBeenCalledOnce();
  });
  it('explains that a Guru without a template can enroll directly instead of requesting recovery',async()=>{
    grantFaceReenrollment.mockRejectedValueOnce(new HttpErrorResponse({status:409,error:{error:{
      code:'REENROLLMENT_NOT_NEEDED',message:'Enrollment tidak dapat dilanjutkan. Periksa sesi atau hubungi admin.',
    }}}));
    open.mockReturnValueOnce({afterClosed:()=>of(true)});
    fixture.componentInstance.confirmFaceReenrollment({...teacher,role:'USER'});
    await fixture.whenStable();
    expect(fixture.componentInstance.errorMessage()).toBe('Guru belum memiliki template wajah. Pendaftaran pertama dapat dilakukan langsung dari Profil Saya tanpa izin daftar ulang.');
    expect(fixture.componentInstance.successMessage()).toBe('');
  });

  it('renders a complete mobile account card without relying on horizontal scrolling', () => {
    const mobileList = fixture.nativeElement.querySelector('.mobile-account-list');
    const mobileCard = mobileList?.querySelector('.mobile-account-card');

    expect(mobileList).toBeTruthy();
    expect(mobileCard?.textContent).toContain('Guru Contoh');
    expect(mobileCard?.textContent).toContain('19870001');
    expect(mobileCard?.textContent).toContain('Belum diisi');
    expect(mobileCard?.textContent).toContain('Aktif');
    expect(mobileCard?.querySelectorAll('.mobile-account-actions button')).toHaveLength(3);
  });

  it('restarts at page one when applying a trimmed search', async () => {
    fixture.componentInstance.searchControl.setValue('  Siti  ');
    await fixture.componentInstance.applySearch();

    expect(list).toHaveBeenLastCalledWith({
      search: 'Siti',
      page: 1,
      pageSize: 20,
    });
  });

  it('prevents duplicate status actions while a request is in progress', async () => {
    let finish!: (value: Teacher) => void;
    setActive.mockImplementationOnce(
      () => new Promise<Teacher>((resolve) => (finish = resolve)),
    );

    const first = fixture.componentInstance.changeActiveStatus(teacher);
    const second = fixture.componentInstance.changeActiveStatus(teacher);
    expect(setActive).toHaveBeenCalledTimes(1);
    finish({ ...teacher, isActive: false });
    await Promise.all([first, second]);
  });

  it('connects create and edit dialogs to their profile operations', async () => {
    open.mockReturnValueOnce({
      afterClosed: () =>
        of({
          nip: '19870002',
          fullName: 'Guru Baru',
          initialPassword: 'Sementara-123',
          whatsappNumber: null,
          gender: 'FEMALE',
        }),
    });
    fixture.componentInstance.openCreateDialog();
    await vi.waitFor(() => expect(create).toHaveBeenCalledWith({
      nip: '19870002',
      fullName: 'Guru Baru',
      initialPassword: 'Sementara-123',
      whatsappNumber: null,
      gender: 'FEMALE',
    }));
    await vi.waitFor(() => expect(fixture.componentInstance.actionInProgress()).toBeNull());

    open.mockReturnValueOnce({
      afterClosed: () => of({ nip: '19870003', fullName: 'Nama Baru', whatsappNumber: null, gender: 'FEMALE' }),
    });
    fixture.componentInstance.openEditDialog(teacher);
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith(teacher.id, {
      nip: '19870003',
      fullName: 'Nama Baru',
      whatsappNumber: null,
      gender: 'FEMALE',
    }));
  });

  it('connects confirmation and reset dialogs to sensitive operations', async () => {
    open.mockReturnValueOnce({ afterClosed: () => of(true) });
    fixture.componentInstance.confirmActiveStatus(teacher);
    await vi.waitFor(() => expect(setActive).toHaveBeenCalledWith(teacher.id, false));
    await vi.waitFor(() => expect(fixture.componentInstance.actionInProgress()).toBeNull());

    open.mockReturnValueOnce({
      afterClosed: () => of(true),
    });
    fixture.componentInstance.openResetPasswordDialog(teacher);
    await vi.waitFor(() => expect(resetPassword).toHaveBeenCalledWith(teacher.id));
  });

  it('shows a clear empty state', async () => {
    list.mockResolvedValueOnce({
      data: [],
      pagination: { ...response.pagination, totalItems: 0, totalPages: 0 },
    });
    await fixture.componentInstance.loadTeachers();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Akun tidak ditemukan');
  });
});
