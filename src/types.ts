export type UserRole = 'admin' | 'staff' | 'driver' | 'client';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  linkedProfileId?: string;
}

export interface AuthStatus {
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
  user: AuthUser | null;
  vaultKeyPersistent: boolean;
}

export interface StaffProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'staff' | 'driver';
  hourlyRate: number;
  overtimeMultiplier: number;
  regularWeeklyCap: number;
  vehiclePlate?: string;
  vehicleModel?: string;
  status: 'active' | 'on_shift' | 'off_duty';
}

export interface ClientSite {
  id: string;
  name: string;
  clientName: string;
  clientEmail: string;
  address: string;
  lat: number;
  lng: number;
  geofenceRadiusM: number;
  serviceTier: string;
}

export type ShiftStatus = 'scheduled' | 'checked_in' | 'completed' | 'missed' | 'alert';

export interface WeeklyShift {
  id: string;
  weekStart: string; // YYYY-MM-DD (Monday)
  date: string;      // YYYY-MM-DD
  dayLabel: string;  // Mon..Sun
  staffId: string;
  staffName: string;
  staffRole: 'staff' | 'driver';
  siteId: string;
  siteName: string;
  siteAddress: string;
  siteLat: number;
  siteLng: number;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  scheduledHours: number;
  actualHours: number;
  status: ShiftStatus;
  notes?: string;
}

export interface CheckInRecord {
  id: string;
  shiftId: string;
  staffId: string;
  staffName: string;
  siteId: string;
  siteName: string;
  action: 'check_in' | 'check_out';
  timestamp: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  verifiedOnSite: boolean;
  geofenceRadiusM: number;
  gpsSource: 'device_gps' | 'site_simulator';
}

export interface RouteBreadcrumb {
  lat: number;
  lng: number;
  timestamp: string;
  speedKmh: number;
  heading: number;
  stopLabel?: string;
}

export interface DriverRoute {
  id: string;
  driverId: string;
  driverName: string;
  vehiclePlate: string;
  vehicleModel: string;
  date: string;
  status: 'active' | 'completed' | 'scheduled';
  totalKm: number;
  stops: {
    siteId: string;
    siteName: string;
    address: string;
    lat: number;
    lng: number;
    eta: string;
    arrivedAt?: string;
    status: 'completed' | 'en_route' | 'pending';
  }[];
  breadcrumbs: RouteBreadcrumb[];
}

export interface VehicleKmLog {
  id: string;
  driverId: string;
  driverName: string;
  vehiclePlate: string;
  date: string;
  startKm: number;
  endKm: number;
  distanceKm: number;
  ratePerKm: number;
  reimbursementAmount: number;
  routeSummary: string;
  status: 'pending' | 'approved' | 'reimbursed';
  createdAt: string;
}

export type LaborLawPreset = 'flsa_weekly' | 'daily_weekly_ca' | 'custom';

export interface LaborLawConfig {
  preset: LaborLawPreset;
  label: string;
  weeklyRegularCap: number;
  dailyOvertimeThreshold: number | null;
  overtimeMultiplier: number;
  dailyDoubleTimeThreshold: number | null;
  doubleTimeMultiplier: number;
}

export interface PayrollRecord {
  id: string;
  periodLabel: string;
  weekStart: string;
  laborLawLabel: string;
  staffId: string;
  staffName: string;
  role: 'staff' | 'driver';
  regularHours: number;
  overtimeHours: number;
  doubleTimeHours: number;
  hourlyRate: number;
  regularPay: number;
  overtimePay: number;
  doubleTimePay: number;
  tipsEarned: number;
  travelReimbursement: number;
  grossPay: number;
  verifiedGpsShifts: number;
  totalShifts: number;
  gpsAlertCount: number;
  status: 'draft' | 'approved' | 'processed';
  generatedAt: string;
}

export interface ServiceHistoryItem {
  id: string;
  siteId: string;
  siteName: string;
  date: string;
  crewNames: string[];
  checkInTime: string;
  checkOutTime: string;
  verifiedGps: boolean;
  tasksCompleted: string[];
  supervisorNote: string;
  feedbackId?: string;
}

export interface ClientFeedback {
  id: string;
  serviceId: string;
  siteId: string;
  siteName: string;
  clientName: string;
  staffId: string;
  staffName: string;
  rating: number;
  comment: string;
  tipAmount: number;
  createdAt: string;
}

export type NotificationCategory = 'schedule_update' | 'location_alert' | 'payroll' | 'client_feedback';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  priority: 'urgent' | 'normal';
  targetRole: UserRole | 'all';
  targetUserId?: string;
  createdAt: string;
  readBy: string[];
}

export type DocumentCategory =
  | 'employee_id'
  | 'driver_license'
  | 'vehicle_insurance'
  | 'payroll_archive'
  | 'site_compliance'
  | 'tax_form';

export interface VaultDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: DocumentCategory;
  ownerName: string;
  ownerId: string;
  year: number;
  quarter: string;
  uploadedBy: string;
  uploadedAt: string;
  encryptionAlgorithm: 'AES-256-GCM';
  sha256Digest: string;
  ivHex: string;
  authTagHex: string;
}

export interface BootstrapPayload {
  user: AuthUser;
  staff: StaffProfile[];
  sites: ClientSite[];
  shifts: WeeklyShift[];
  checkIns: CheckInRecord[];
  routes: DriverRoute[];
  kmLogs: VehicleKmLog[];
  payroll: PayrollRecord[];
  serviceHistory: ServiceHistoryItem[];
  feedback: ClientFeedback[];
  notifications: AppNotification[];
  documents: VaultDocument[];
  reimbursementRatePerKm: number;
  vaultKeyPersistent: boolean;
}
