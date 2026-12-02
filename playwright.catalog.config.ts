import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: ['catalog.spec.ts', 'equipment.spec.ts', 'booking.spec.ts', 'renter-bookings.spec.ts', 'owner-requests.spec.ts', 'owner-equipment.spec.ts', 'booking-cancellation.spec.ts', 'booking-dispute.spec.ts'],
  use: { baseURL: 'http://127.0.0.1:5185' },
  globalSetup: './tests/catalogPreview.ts',
});
